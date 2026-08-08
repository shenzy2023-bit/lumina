import os
import logging
from llm_manager.config import Config

logger = logging.getLogger(__name__)

class Mem0Manager:
    _instance = None
    
    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(self):
        try:
            from mem0 import Memory
        except ImportError:
            logger.error("mem0ai kütüphanesi bulunamadı! 'pip install mem0ai' çalıştırın.")
            self.memory = None
            return

        QDRANT_URL = os.environ.get("QDRANT_URL", "https://e59dabd1-6fe7-4842-9b38-5a3903879fb8.eu-central-1-0.aws.cloud.qdrant.io")
        QDRANT_API_KEY = os.environ.get("QDRANT_API_KEY", "REDACTED_QDRANT_API_KEY")

        config = {
            "version": "v1.1",
            "vector_store": {
                "provider": "qdrant",
                "config": {
                    "url": QDRANT_URL,
                    "api_key": QDRANT_API_KEY,
                    "collection_name": "lumina_cloud_mem0",
                    "embedding_model_dims": 768
                }
            }
        }
        if Config.GEMINI_API_KEY:
            keys = [k.strip() for k in Config.GEMINI_API_KEY.split(",") if k.strip()]
            valid_key = keys[0] if keys else ""
            os.environ["GEMINI_API_KEY"] = valid_key
            config["llm"] = {
                "provider": "gemini",
                "config": {
                    "model": "gemini-2.0-flash",
                    "temperature": 0.1,
                }
            }
            config["embedder"] = {
                "provider": "gemini",
                "config": {
                    "model": "models/gemini-embedding-2",
                    "embedding_dims": 768
                }
            }
            config["custom_prompt"] = "Lütfen sadece kullanıcı hakkında uzun vadeli kalıcı öneme sahip kişisel bilgileri, temel tercihleri, önemli olayları ve hayati detayları hafızaya çıkar. 'Merhaba', 'Nasılsın', gündelik muhabbetler veya geçici, önemsiz detayları KESİNLİKLE hafızaya ekleme."
            logger.info("Mem0: LLM ve Embedder Gemini olarak seçildi. Özel kısıtlayıcı prompt aktif.")
        else:
            logger.error("Mem0: GEMINI_API_KEY bulunamadı! Bulut hafızası çalışmayacaktır.")
            self.memory = None
            return
        try:
            self.memory = Memory.from_config(config)
            logger.info("Mem0 Manager başarıyla başlatıldı.")
        except Exception as e:
            logger.error(f"Mem0 Manager başlatılamadı: {e}")
            self.memory = None

    def add_interaction(self, user_message: str, assistant_message: str, user_id: str = "default_user", router=None, eval_model=None):
        if not self.memory:
            return
            
        if router and eval_model:
            prompt = f"""Kullanıcının aşağıdaki mesajı, uzun vadeli hafızada saklanmaya değer kişisel, hayati veya önemli bir bilgi içeriyor mu? (Örn: isim, meslek, yaş, adres, tercihler, kronik hastalık, önemli hayat olayları). Sadece 'Merhaba', 'Nasılsın', 'Bana yardım et' veya geçici günlük muhabbetler ise "HAYIR" dön. Gerçekten kalıcı bir bilgi varsa "EVET" dön.

Kullanıcı Mesajı: {user_message}

SADECE "EVET" VEYA "HAYIR" YAZ."""
            try:
                res = router.generate([{"role": "user", "content": prompt}], model_name=eval_model, max_new_tokens=5, temperature=0.0)
                if res is None:
                    logger.warning("Mem0 ön filtreleme: LLM yanıt vermedi.")
                    return
                if "HAYIR" in res.upper() or "NO" in res.upper():
                    logger.info("Mem0: Mesaj kalıcı hafızaya değer bulunmadı (Atlandı).")
                    return
            except Exception as e:
                logger.warning(f"Mem0 ön filtreleme hatası: {e}")
                # Hata olursa güvenlik amaçlı kaydetmiyoruz (gereksiz veriyi engellemek için)
                return

        try:
            messages = [
                {"role": "user", "content": user_message},
                {"role": "assistant", "content": assistant_message}
            ]
            self.memory.add(messages, user_id=user_id)
            logger.info("Mem0: Sohbet etkileşimi belleğe başarıyla analiz edilip eklendi.")
        except Exception as e:
            logger.error(f"Mem0 anı ekleme hatası: {e}")

    def get_context(self, query: str, user_id: str = "default_user") -> str:
        if not self.memory:
            return ""
            
        try:
            memories = self.memory.search(query, filters={"user_id": user_id})
            if memories:
                if isinstance(memories, dict):
                    memories_list = memories.get("results") or memories.get("memories") or memories.get("data") or []
                else:
                    memories_list = memories
                
                if not memories_list:
                    return ""
                    
                context_str = "Kullanıcıyla ilgili daha önceki sohbetlerden hatırladığın geçmiş kişisel anılar ve bağlam bilgileri şunlardır:\n"
                valid_memories = 0
                for m in memories_list:
                    # Filter out low relevance memories to prevent dumping unrelated facts on simple greetings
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
            logger.error(f"Mem0 arama hatası: {e}")
            return ""
