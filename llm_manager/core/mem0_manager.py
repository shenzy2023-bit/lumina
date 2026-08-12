import os
import logging
from llm_manager.config import Config
from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)

class Mem0Manager:
    _instance = None
    
    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(self):
        self._memory_instances = {}
        try:
            import mem0
        except ImportError:
            logger.error("mem0ai kütüphanesi bulunamadı! 'pip install mem0ai' çalıştırın.")
            
    def _get_memory_instance(self, api_key: str):
        if api_key not in self._memory_instances:
            from mem0 import Memory
            self._memory_instances[api_key] = Memory.from_config(self._get_memory_config(api_key))
        return self._memory_instances[api_key]

    def _get_memory_config(self, api_key: str) -> dict:
        QDRANT_URL = os.environ.get("QDRANT_URL", "https://e59dabd1-6fe7-4842-9b38-5a3903879fb8.eu-central-1-0.aws.cloud.qdrant.io")
        QDRANT_API_KEY = os.environ.get("QDRANT_API_KEY", "REDACTED_QDRANT_API_KEY")

        return {
            "version": "v1.1",
            "vector_store": {
                "provider": "qdrant",
                "config": {
                    "url": QDRANT_URL,
                    "api_key": QDRANT_API_KEY,
                    "collection_name": "lumina_cloud_mem0",
                    "embedding_model_dims": 768
                }
            },
            "llm": {
                "provider": "gemini",
                "config": {
                    "api_key": api_key,
                    "model": "gemini-2.0-flash",
                    "temperature": 0.1,
                }
            },
            "embedder": {
                "provider": "gemini",
                "config": {
                    "api_key": api_key,
                    "model": "models/gemini-embedding-2",
                    "embedding_dims": 768
                }
            },
            "custom_prompt": "Lütfen sadece kullanıcı hakkında uzun vadeli kalıcı öneme sahip kişisel bilgileri, temel tercihleri, önemli olayları ve hayati detayları hafızaya çıkar. 'Merhaba', 'Nasılsın', gündelik muhabbetler veya geçici, önemsiz detayları KESİNLİKLE hafızaya ekleme."
        }

    def add_interaction(self, user_message: str, assistant_message: str, user_id: str = "default_user", router=None, eval_model=None):
        if router and eval_model:
            prompt = f"""Kullanıcının aşağıdaki mesajı, uzun vadeli hafızada saklanmaya değer kişisel, hayati veya önemli bir bilgi içeriyor mu? (Örn: isim, meslek, yaş, adres, tercihler, kronik hastalık, önemli hayat olayları). Sadece 'Merhaba', 'Nasılsın', 'Bana yardım et' veya geçici günlük muhabbetler ise "HAYIR" dön. Gerçekten kalıcı bir bilgi varsa "EVET" dön.

Kullanıcı Mesajı: {user_message}

SADECE "EVET" VEYA "HAYIR" YAZ."""
            try:
                res = router.generate([{"role": "user", "content": prompt}], model_name=eval_model, max_new_tokens=5, temperature=0.0)
                if res is None:
                    return
                if "HAYIR" in res.upper() or "NO" in res.upper():
                    return
            except Exception:
                return

        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("gemini", [])))
        from mem0 import Memory
        
        for attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    logger.error("Mem0: Uygun Gemini API anahtarı bulunamadı.")
                    return
                try:
                    memory = self._get_memory_instance(key)
                    messages = [
                        {"role": "user", "content": user_message},
                        {"role": "assistant", "content": assistant_message}
                    ]
                    memory.add(messages, user_id=user_id)
                    logger.info("Mem0: Sohbet etkileşimi belleğe başarıyla eklendi.")
                    return # Başarılı!
                except Exception as e:
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg:
                        logger.warning("Mem0 anı ekleme sırasında Rate Limit yedi, diğer anahtara geçiliyor...")
                        manager.set_key_cooldown("gemini", key, 60)
                        continue
                    else:
                        logger.error(f"Mem0 anı ekleme hatası: {e}")
                        return

    def get_context(self, query: str, user_id: str = "default_user") -> str:
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("gemini", [])))
        from mem0 import Memory

        for attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    return ""
                try:
                    memory = self._get_memory_instance(key)
                    memories = memory.search(query, filters={"user_id": user_id})
                    if not memories:
                        return ""
                        
                    if isinstance(memories, dict):
                        memories_list = memories.get("results") or memories.get("memories") or memories.get("data") or []
                    else:
                        memories_list = memories
                    
                    if not memories_list:
                        return ""
                        
                    context_str = "Kullanıcıyla ilgili daha önceki sohbetlerden hatırladığın geçmiş kişisel anılar ve bağlam bilgileri şunlardır:\n"
                    valid_memories = 0
                    for m in memories_list:
                        score = m.get("score", 1.0) if isinstance(m, dict) else getattr(m, "score", 1.0)
                        if score < 0.35:
                            continue
                        if isinstance(m, dict):
                            memory_text = m.get("memory") or m.get("text") or m.get("data") or str(m)
                        else:
                            memory_text = getattr(m, "memory", getattr(m, "text", getattr(m, "data", str(m))))
                        context_str += f"- {memory_text}\n"
                        valid_memories += 1
                    
                    if valid_memories > 0:
                        return context_str
                    return ""
                except Exception as e:
                    err_msg = str(e).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg:
                        logger.warning("Mem0 arama sırasında Rate Limit yedi, diğer anahtara geçiliyor...")
                        manager.set_key_cooldown("gemini", key, 60)
                        continue
                    else:
                        logger.error(f"Mem0 arama hatası: {e}")
                        return ""
        return ""
