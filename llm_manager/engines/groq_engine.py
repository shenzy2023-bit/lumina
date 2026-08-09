import logging
from groq import Groq
from llm_manager.engines.base_engine import BaseEngine
from llm_manager.config import Config

from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)

class GroqEngine(BaseEngine):
    def __init__(self, model_name: str, model_path: str):
        super().__init__(model_path)
        self.groq_model_id = model_name.replace("groq/", "")

    def load_model(self) -> None:
        logger.info(f"GroqEngine: Bağlantı kuruluyor -> {self.groq_model_id}")
        # Groq API stateless olduğu için yükleme yapmaya gerek yok

    def generate(self, messages: list, max_new_tokens: int = 256, **kwargs) -> str:
        logger.info(f"GroqEngine: Üretim başlatılıyor (max_new_tokens={max_new_tokens})...")
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("groq", [])))
        last_error = None
        
        def _flatten_content(content):
            if isinstance(content, list):
                return " ".join(c.get("text", "") for c in content if c.get("type") == "text")
            return content

        formatted_messages = [{"role": msg["role"], "content": _flatten_content(msg["content"])} for msg in messages]

        for attempt in range(max_attempts):
            with manager.checkout_key("groq") as key:
                if not key:
                    raise RuntimeError("Groq API anahtarı bulunamadı.")
                try:
                    client = Groq(api_key=key)
                    chat_completion = client.chat.completions.create(
                        messages=formatted_messages,
                        model=self.groq_model_id,
                        max_tokens=max_new_tokens,
                        temperature=kwargs.get("temperature", 0.7),
                    )
                    return chat_completion.choices[0].message.content
                except Exception as e:
                    last_error = e
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg:
                        logger.warning(f"Groq Rate Limit yedi, diger anahtara geciliyor: {e}")
                        manager.set_key_cooldown("groq", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"Groq motoru ile üretim başarısız: {e}")
                        
        raise RuntimeError(f"Tüm Groq API anahtarları tükendi. Son hata: {last_error}")

    def unload(self) -> None:
        logger.info(f"GroqEngine: Kapatılıyor -> {self.groq_model_id}")
        
    async def stream_generate(self, messages: list, max_new_tokens: int = 256, **kwargs):
        logger.info(f"GroqEngine: Streaming başlatılıyor...")
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("groq", [])))
        last_error = None
        
        def _flatten_content(content):
            if isinstance(content, list):
                return " ".join(c.get("text", "") for c in content if c.get("type") == "text")
            return content

        formatted_messages = [{"role": msg["role"], "content": _flatten_content(msg["content"])} for msg in messages]

        for attempt in range(max_attempts):
            with manager.checkout_key("groq") as key:
                if not key:
                    raise RuntimeError("Groq API anahtarı bulunamadı.")
                try:
                    import asyncio
                    loop = asyncio.get_running_loop()
                    client = Groq(api_key=key)
                    
                    def _sync_stream():
                        return client.chat.completions.create(
                            messages=formatted_messages,
                            model=self.groq_model_id,
                            max_tokens=max_new_tokens,
                            temperature=kwargs.get("temperature", 0.7),
                            stream=True
                        )
                        
                    stream = await loop.run_in_executor(None, _sync_stream)
                    for chunk in stream:
                        if chunk.choices[0].delta.content:
                            yield chunk.choices[0].delta.content
                    return
                except Exception as e:
                    last_error = e
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg:
                        logger.warning(f"Groq Rate Limit yedi, diger anahtara geciliyor: {e}")
                        manager.set_key_cooldown("groq", key, 60)
                        continue
                    else:
                        raise RuntimeError(f"Groq motoru ile streaming başarısız: {e}")
                        
        raise RuntimeError(f"Tüm Groq API anahtarları tükendi. Son hata: {last_error}")
