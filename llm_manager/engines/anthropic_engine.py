import logging
import random
from anthropic import Anthropic
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.config import Config

from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)

class AnthropicEngine(BaseEngine):
    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.anthropic_model_id = model_name.replace("anthropic/", "")

    def load_model(self) -> None:
        logger.info(f"AnthropicEngine: Bağlantı kuruluyor -> {self.anthropic_model_id}")
        # Anthropic API stateless olduğu için yükleme yapmaya gerek yok

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        logger.info(f"AnthropicEngine: Üretim başlatılıyor (max_tokens={max_new_tokens})...")
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("anthropic", [])))
        last_error = None
        
        # Anthropic 'system' rolünü messages listesinde kabul etmiyor, ayrı bir parametre olarak istiyor
        system_prompt = ""
        anthropic_messages = []
        
        for msg in messages:
            if msg["role"] == "system":
                if isinstance(msg["content"], list):
                    system_prompt += "".join([c.get("text", "") for c in msg["content"] if c.get("type") == "text"]) + "\n"
                else:
                    system_prompt += msg["content"] + "\n"
            else:
                if isinstance(msg["content"], list):
                    formatted_content = []
                    for c in msg["content"]:
                        if c.get("type") == "text":
                            formatted_content.append({"type": "text", "text": c.get("text", "")})
                        elif c.get("type") == "image_url":
                            url = c.get("image_url", {}).get("url", "")
                            if url.startswith("data:") and ";base64," in url:
                                mime, b64 = url.split(";base64,")
                                mime = mime.replace("data:", "")
                                formatted_content.append({
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": mime,
                                        "data": b64
                                    }
                                })
                    anthropic_messages.append({"role": msg["role"], "content": formatted_content})
                else:
                    anthropic_messages.append({"role": msg["role"], "content": msg["content"]})
        
        params = {
            "model": self.anthropic_model_id,
            "max_tokens": max_new_tokens,
            "messages": anthropic_messages,
            "temperature": kwargs.get("temperature", 0.7)
        }
        if system_prompt:
            params["system"] = system_prompt.strip()
            
        for attempt in range(max_attempts):
            with manager.checkout_key("anthropic") as key:
                if not key:
                    raise RuntimeError("Anthropic API anahtarı bulunamadı.")
                try:
                    client = Anthropic(api_key=key)
                    response = client.messages.create(**params)
                    return response.content[0].text
                except Exception as e:
                    last_error = e
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg or "overloaded" in err_msg:
                        logger.warning(f"Anthropic Rate Limit yedi, diger anahtara geciliyor: {e}")
                        manager.set_key_cooldown("anthropic", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"Anthropic motoru ile üretim başarısız: {e}")
                        
        raise RuntimeError(f"Tüm Anthropic API anahtarları tükendi. Son hata: {last_error}")

    async def stream_generate(self, messages: list, max_new_tokens: int = 256, **kwargs):
        """BUG-01 FIX: Native Anthropic streaming via anthropic.Anthropic().messages.stream()"""
        import asyncio
        manager = ApiKeyManager.get_instance()
        last_error = None
        max_attempts = max(3, len(manager.pools.get("anthropic", [])))

        # Extract system prompt and format messages (same logic as generate)
        system_prompt = ""
        anthropic_messages = []
        for msg in messages:
            if msg["role"] == "system":
                if isinstance(msg["content"], list):
                    system_prompt += "".join([c.get("text", "") for c in msg["content"] if c.get("type") == "text"]) + "\n"
                else:
                    system_prompt += msg["content"] + "\n"
            else:
                if isinstance(msg["content"], list):
                    formatted_content = []
                    for c in msg["content"]:
                        if c.get("type") == "text":
                            formatted_content.append({"type": "text", "text": c.get("text", "")})
                        elif c.get("type") == "image_url":
                            url = c.get("image_url", {}).get("url", "")
                            if url.startswith("data:") and ";base64," in url:
                                mime, b64 = url.split(";base64,")
                                mime = mime.replace("data:", "")
                                formatted_content.append({
                                    "type": "image",
                                    "source": {"type": "base64", "media_type": mime, "data": b64}
                                })
                    anthropic_messages.append({"role": msg["role"], "content": formatted_content})
                else:
                    anthropic_messages.append({"role": msg["role"], "content": msg["content"]})

        params = {
            "model": self.anthropic_model_id,
            "max_tokens": max_new_tokens,
            "messages": anthropic_messages,
            "temperature": kwargs.get("temperature", 0.7)
        }
        if system_prompt:
            params["system"] = system_prompt.strip()

        for attempt in range(max_attempts):
            with manager.checkout_key("anthropic") as key:
                if not key:
                    raise RuntimeError("Anthropic API anahtarı bulunamadı.")
                try:
                    client = Anthropic(api_key=key)
                    loop = asyncio.get_running_loop()
                    
                    # Anthropic streaming is sync, run in threadpool
                    def _sync_stream():
                        chunks = []
                        with client.messages.stream(**params) as stream:
                            for text in stream.text_stream:
                                chunks.append(text)
                        return chunks
                    
                    chunks = await loop.run_in_executor(None, _sync_stream)
                    for chunk in chunks:
                        yield chunk
                    return
                except Exception as e:
                    last_error = e
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg or "overloaded" in err_msg:
                        logger.warning(f"Anthropic Stream Rate Limit yedi, diğer anahtara geçiliyor: {e}")
                        manager.set_key_cooldown("anthropic", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"Anthropic stream başarısız: {e}")

        raise RuntimeError(f"Tüm Anthropic API anahtarları tükendi. Son hata: {last_error}")

    def unload(self) -> None:
        logger.info(f"AnthropicEngine: Kapatılıyor -> {self.anthropic_model_id}")
