import base64
import logging
from typing import Any

from google import genai
from google.genai import types

from llm_manager.config import Config
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)


class GeminiEngine(BaseEngine):
    """Gemini adapter using the supported google-genai SDK."""

    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.raw_model_name = model_name
        self.gemini_model_id = model_name.removeprefix("gemini/")

    def _get_api_model(self) -> str:
        # gemini-3.8-flash is the UI default / next-gen alias; resolve to current flash production target
        if self.gemini_model_id in ("gemini-3.8-flash", "3.8-flash"):
            return "gemini-2.5-flash"
        return self.gemini_model_id

    def load_model(self) -> None:
        logger.info("Gemini selected: %s", self.gemini_model_id)

    @staticmethod
    def _contents(messages: list) -> tuple[list[types.Content], str | None]:
        contents: list[types.Content] = []
        system_instruction: str | None = None
        for message in messages:
            role = message["role"]
            content = message["content"]
            if role == "system":
                system_instruction = f"{system_instruction or ''}\n{content}".strip()
                continue
            parts = []
            if isinstance(content, str):
                parts.append(types.Part.from_text(text=content))
            elif isinstance(content, list):
                for item in content:
                    if item.get("type") == "text":
                        parts.append(types.Part.from_text(text=item.get("text", "")))
                    elif item.get("type") == "image_url":
                        url = item.get("image_url", {}).get("url", "")
                        if url.startswith("data:") and ";base64," in url:
                            mime_type = url.split(";", 1)[0].removeprefix("data:")
                            parts.append(types.Part.from_bytes(data=base64.b64decode(url.split(";base64,", 1)[1]), mime_type=mime_type))
            contents.append(types.Content(role="model" if role == "assistant" else "user", parts=parts))
        return contents, system_instruction

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs: Any) -> str:
        contents, system_instruction = self._contents(messages)
        
        manager = ApiKeyManager.get_instance()
        last_error = None
        
        # Deneme hakkımız en fazla anahtar sayısı kadardır (veya min 3)
        max_attempts = max(3, len(manager.pools.get("gemini", [])))
        
        for attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    raise RuntimeError("Gemini için uygun API Anahtarı bulunamadı.")
                
                try:
                    client = genai.Client(api_key=key)
                    config = types.GenerateContentConfig(
                        max_output_tokens=max_new_tokens,
                        temperature=kwargs.get("temperature", 0.7),
                        system_instruction=system_instruction,
                        response_mime_type="application/json" if kwargs.get("response_format", {}).get("type") == "json_object" else None,
                    )
                    response = client.models.generate_content(
                        model=self._get_api_model(),
                        contents=contents,
                        config=config,
                    )
                    return response.text or ""
                except Exception as exc:
                    last_error = exc
                    err_msg = str(exc).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg or "503" in err_msg or "unavailable" in err_msg:
                        logger.warning(f"Gemini Key Rate Limit / 503 yedi ({err_msg[:60]}), sonraki anahtara geçiliyor...")
                        manager.set_key_cooldown("gemini", key, cooldown_seconds=60)
                        continue # Try again with next key
                    else:
                        raise # Not a recoverable rate limit error, raise immediately

        raise RuntimeError(f"Gemini yanıt veremedi ({last_error}). Lütfen başka bir model seçerek tekrar deneyin.") from last_error

    async def stream_generate(self, messages: list, max_new_tokens: int = 256, **kwargs: Any):
        contents, system_instruction = self._contents(messages)
        manager = ApiKeyManager.get_instance()
        last_error = None
        max_attempts = max(3, len(manager.pools.get("gemini", [])))
        
        for attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    raise RuntimeError("Gemini için uygun API Anahtarı bulunamadı.")
                try:
                    client = genai.Client(api_key=key)
                    config = types.GenerateContentConfig(
                        max_output_tokens=max_new_tokens,
                        temperature=kwargs.get("temperature", 0.7),
                        system_instruction=system_instruction,
                    )
                    
                    stream = await client.aio.models.generate_content_stream(
                        model=self._get_api_model(),
                        contents=contents,
                        config=config,
                    )
                    
                    async for chunk in stream:
                        if chunk.text:
                            yield chunk.text
                    return # Successfully finished stream
                    
                except Exception as exc:
                    last_error = exc
                    err_msg = str(exc).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg or "503" in err_msg or "unavailable" in err_msg:
                        logger.warning(f"Gemini Key Rate Limit / 503 yedi ({err_msg[:60]}), sonraki anahtara geçiliyor...")
                        manager.set_key_cooldown("gemini", key, cooldown_seconds=60)
                        continue
                    else:
                        raise
                        
        raise RuntimeError(f"Gemini modeli şu anda yoğun/kullanılamıyor ({last_error}). Lütfen başka bir model seçin.") from last_error

    def unload(self) -> None:
        pass
