import logging
import random
from openai import OpenAI, AsyncOpenAI
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.config import Config

from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)

class OpenRouterEngine(BaseEngine):
    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.openrouter_model_id = model_name.replace("openrouter/", "")

    def load_model(self) -> None:
        logger.info(f"OpenRouterEngine: Bağlantı kuruluyor -> {self.openrouter_model_id}")
        # Stateless olduğu için yüklemeye gerek yok

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        logger.info(f"OpenRouterEngine: Üretim başlatılıyor (max_tokens={max_new_tokens})...")
        
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("openrouter", [])))
        last_error = None
        
        formatted_messages = [{"role": msg["role"], "content": msg["content"]} for msg in messages]
        
        create_kwargs = {
            "model": self.openrouter_model_id,
            "messages": formatted_messages,
            "max_tokens": max_new_tokens,
            "temperature": kwargs.get("temperature", 0.7),
            "extra_headers": {
                "HTTP-Referer": "https://github.com/google-deepmind/antigravity",
                "X-Title": "Antigravity IDE",
            }
        }
        if "response_format" in kwargs:
            create_kwargs["response_format"] = kwargs["response_format"]

        for attempt in range(max_attempts):
            with manager.checkout_key("openrouter") as key:
                if not key:
                    raise RuntimeError("OpenRouter API anahtarı bulunamadı.")
                try:
                    client = OpenAI(
                        base_url="https://openrouter.ai/api/v1",
                        api_key=key
                    )
                    completion = client.chat.completions.create(**create_kwargs)
                    return completion.choices[0].message.content
                except Exception as e:
                    last_error = e
                    error_str = str(e).lower()
                    if "429" in error_str or "quota" in error_str or "insufficient" in error_str or "exhausted" in error_str or "401" in error_str or "unauthorized" in error_str or "402" in error_str or "credits" in error_str:
                        logger.warning(f"OpenRouter Kota doldu veya geçersiz. Başka key'e geçiliyor... Hata: {e}")
                        manager.set_key_cooldown("openrouter", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"OpenRouter motoru ile üretim başarısız: {e}")
                        
        raise RuntimeError(f"Tüm OpenRouter API anahtarları tükendi. Son hata: {last_error}")

    async def stream_generate(self, messages: list, max_new_tokens: int = 256, **kwargs):
        logger.info(f"OpenRouterEngine: Stream başlatılıyor (max_tokens={max_new_tokens})...")
        
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("openrouter", [])))
        last_error = None
        
        formatted_messages = [{"role": msg["role"], "content": msg["content"]} for msg in messages]
        
        create_kwargs = {
            "model": self.openrouter_model_id,
            "messages": formatted_messages,
            "max_tokens": max_new_tokens,
            "temperature": kwargs.get("temperature", 0.7),
            "stream": True,
            "extra_headers": {
                "HTTP-Referer": "https://github.com/google-deepmind/antigravity",
                "X-Title": "Antigravity IDE",
            }
        }
        
        for attempt in range(max_attempts):
            with manager.checkout_key("openrouter") as key:
                if not key:
                    raise RuntimeError("OpenRouter API anahtarı bulunamadı.")
                try:
                    client = AsyncOpenAI(
                        base_url="https://openrouter.ai/api/v1",
                        api_key=key
                    )
                    stream = await client.chat.completions.create(**create_kwargs)
                    async for chunk in stream:
                        if chunk.choices and chunk.choices[0].delta.content:
                            yield chunk.choices[0].delta.content
                    return
                except Exception as e:
                    last_error = e
                    error_str = str(e).lower()
                    if "429" in error_str or "quota" in error_str or "insufficient" in error_str or "exhausted" in error_str or "401" in error_str or "unauthorized" in error_str or "402" in error_str or "credits" in error_str:
                        logger.warning(f"OpenRouter Stream Kota doldu veya geçersiz. Başka key'e geçiliyor... Hata: {e}")
                        manager.set_key_cooldown("openrouter", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"OpenRouter motoru ile stream üretimi başarısız: {e}")
                        
        raise RuntimeError(f"Tüm OpenRouter API anahtarları tükendi. Son hata: {last_error}")

    def unload(self) -> None:
        logger.info(f"OpenRouterEngine: Kapatılıyor -> {self.openrouter_model_id}")
