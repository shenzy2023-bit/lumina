import logging
import random
from openai import OpenAI
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.config import Config

logger = logging.getLogger(__name__)

class OpenRouterEngine(BaseEngine):
    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.openrouter_model_id = model_name.replace("openrouter/", "")
        
        self.api_keys = [k.strip() for k in Config.OPENROUTER_API_KEY.split(",") if k.strip()]
        if not self.api_keys:
            raise ValueError("OpenRouter API anahtarı bulunamadı!")
            
        self.current_key_idx = random.randint(0, len(self.api_keys) - 1)
        selected_key = self.api_keys[self.current_key_idx]
        logger.info(f"OpenRouterEngine: {len(self.api_keys)} anahtar yüklendi.")
        
        self.client = OpenAI(
            base_url="https://openrouter.ai/api/v1",
            api_key=selected_key
        )

    def load_model(self) -> None:
        logger.info(f"OpenRouterEngine: Bağlantı kuruluyor -> {self.openrouter_model_id}")
        # Stateless olduğu için yüklemeye gerek yok

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        logger.info(f"OpenRouterEngine: Üretim başlatılıyor (max_tokens={max_new_tokens})...")
        
        attempts = 0
        max_attempts = len(self.api_keys)
        last_error = None
        
        formatted_messages = [{"role": msg["role"], "content": msg["content"]} for msg in messages]
        
        while attempts < max_attempts:
            try:
                # Update client if we switched keys
                if attempts > 0:
                    self.client = OpenAI(
                        base_url="https://openrouter.ai/api/v1",
                        api_key=self.api_keys[self.current_key_idx]
                    )
                    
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

                completion = self.client.chat.completions.create(**create_kwargs)
                return completion.choices[0].message.content
                
            except Exception as e:
                error_str = str(e).lower()
                if "429" in error_str or "quota" in error_str or "insufficient" in error_str or "exhausted" in error_str or "401" in error_str or "unauthorized" in error_str or "402" in error_str or "credits" in error_str:
                    logger.warning(f"OpenRouterEngine: Kota doldu veya geçersiz (401/402/429). Başka key'e geçiliyor... Hata: {e}")
                    attempts += 1
                    self.current_key_idx = (self.current_key_idx + 1) % len(self.api_keys)
                    last_error = e
                    continue
                else:
                    logger.error(f"OpenRouterEngine API Hatası: {e}")
                    raise RuntimeError(f"OpenRouter motoru ile üretim başarısız: {e}")
                    
        logger.error("OpenRouterEngine: Tüm API anahtarları denendi ve başarısız oldu.")
        raise RuntimeError(f"OpenRouter motoru ile üretim tüm anahtarlarda başarısız: {last_error}")

    def unload(self) -> None:
        logger.info(f"OpenRouterEngine: Kapatılıyor -> {self.openrouter_model_id}")
