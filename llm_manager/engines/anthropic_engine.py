import logging
import random
from anthropic import Anthropic
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.config import Config

logger = logging.getLogger(__name__)

class AnthropicEngine(BaseEngine):
    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.anthropic_model_id = model_name.replace("anthropic/", "")
        
        # Desteklenen virgülle ayrılmış birden fazla API anahtarı kullanımı
        api_keys = [k.strip() for k in Config.ANTHROPIC_API_KEY.split(",") if k.strip()]
        if not api_keys:
            raise ValueError("Anthropic API anahtarı bulunamadı!")
            
        selected_key = random.choice(api_keys)
        logger.info(f"AnthropicEngine: {len(api_keys)} anahtar arasından rastgele biri seçildi.")
        self.client = Anthropic(api_key=selected_key)

    def load_model(self) -> None:
        logger.info(f"AnthropicEngine: Bağlantı kuruluyor -> {self.anthropic_model_id}")
        # Anthropic API stateless olduğu için yükleme yapmaya gerek yok

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        logger.info(f"AnthropicEngine: Üretim başlatılıyor (max_tokens={max_new_tokens})...")
        try:
            # Anthropic 'system' rolünü messages listesinde kabul etmiyor, ayrı bir parametre olarak istiyor
            system_prompt = ""
            anthropic_messages = []
            
            for msg in messages:
                if msg["role"] == "system":
                    system_prompt += msg["content"] + "\n"
                else:
                    anthropic_messages.append({"role": msg["role"], "content": msg["content"]})
            
            # Parametreleri hazırla
            params = {
                "model": self.anthropic_model_id,
                "max_tokens": max_new_tokens,
                "messages": anthropic_messages,
                "temperature": kwargs.get("temperature", 0.7)
            }
            if system_prompt:
                params["system"] = system_prompt.strip()

            response = self.client.messages.create(**params)
            return response.content[0].text
        except Exception as e:
            logger.error(f"AnthropicEngine API Hatası: {e}")
            raise RuntimeError(f"Anthropic motoru ile üretim başarısız: {e}")

    def unload(self) -> None:
        logger.info(f"AnthropicEngine: Kapatılıyor -> {self.anthropic_model_id}")
