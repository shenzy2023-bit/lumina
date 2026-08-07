import base64
import logging
from typing import Any

from google import genai
from google.genai import types

from llm_manager.config import Config
from llm_manager.engines.base_engine import BaseEngine

logger = logging.getLogger(__name__)


class GeminiEngine(BaseEngine):
    """Gemini adapter using the supported google-genai SDK."""

    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.gemini_model_id = model_name.removeprefix("gemini/")
        self.api_keys = [key.strip() for key in Config.GEMINI_API_KEY.split(",") if key.strip()]
        self.current_key_idx = 0
        self.client: genai.Client | None = None

    def _client(self) -> genai.Client:
        if not self.api_keys:
            raise RuntimeError("Gemini API key bulunamadi.")
        if self.client is None:
            self.client = genai.Client(api_key=self.api_keys[self.current_key_idx])
        return self.client

    def load_model(self) -> None:
        self._client()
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
        last_error: Exception | None = None
        for attempt in range(len(self.api_keys)):
            try:
                config = types.GenerateContentConfig(
                    max_output_tokens=max_new_tokens,
                    temperature=kwargs.get("temperature", 0.7),
                    system_instruction=system_instruction,
                    response_mime_type="application/json" if kwargs.get("response_format", {}).get("type") == "json_object" else None,
                )
                response = self._client().models.generate_content(
                    model=self.gemini_model_id,
                    contents=contents,
                    config=config,
                )
                return response.text or ""
            except Exception as exc:
                last_error = exc
                if attempt + 1 >= len(self.api_keys):
                    break
                self.current_key_idx = (self.current_key_idx + 1) % len(self.api_keys)
                self.client = genai.Client(api_key=self.api_keys[self.current_key_idx])
        raise RuntimeError(f"Gemini motoru ile üretim başarısız: {last_error}") from last_error

    def unload(self) -> None:
        self.client = None
