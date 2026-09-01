from __future__ import annotations

import logging
import os
import re
from typing import Any

from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)


def _env_int(name: str, default: int, minimum: int, maximum: int) -> int:
    try:
        return max(minimum, min(maximum, int(os.getenv(name, str(default)))))
    except (TypeError, ValueError):
        return default


def _env_float(name: str, default: float, minimum: float, maximum: float) -> float:
    try:
        return max(minimum, min(maximum, float(os.getenv(name, str(default)))))
    except (TypeError, ValueError):
        return default


MEM0_SEARCH_TOP_K = _env_int("MEM0_SEARCH_TOP_K", 4, 1, 10)
MEM0_SEARCH_THRESHOLD = _env_float("MEM0_SEARCH_THRESHOLD", 0.55, 0.0, 1.0)
MEM0_CONTEXT_MAX_CHARS = _env_int("MEM0_CONTEXT_MAX_CHARS", 2400, 600, 8000)
MEM0_INPUT_MAX_CHARS = _env_int("MEM0_INPUT_MAX_CHARS", 6000, 1000, 12000)

_MEMORY_SIGNALS = (
    "benim", "ben ", "adım", "ismim", "seviyorum", "sevmiyorum",
    "tercih", "çalışıyorum", "mesleğim", "yaşım", "yaşıyorum", "oturuyorum",
    "kullanıyorum", "kullanmıyorum", "başladım", "aldım", "doğum", "boyum", "kilom",
    "evliyim", "bekarım", "öğrenciyim", "mezun", "planım", "hedefim", "projem",
    "ailem", "eşim", "çocuğum", "köpeğim",
    "kedim", "alerji", "hastalığım", "unutma", "hatırla", "bundan sonra",
    "her zaman", "asla", "tercih ederim", "i am ", "i'm ", "my name",
    "i like", "i love", "i prefer", "i work", "i live", "my goal", "my plan",
    "my project", "my family", "my dog", "my cat", "remember that", "always",
    "never",
)
_OBVIOUS_NON_MEMORY = (
    "merhaba", "selam", "nasılsın", "teşekkür", "sağ ol", "iyi geceler",
    "iyi akşamlar", "hello", "hi", "thanks", "thank you", "how are you",
    "bana yardım", "bana anlat", "bana açıkla", "yardım eder misin",
)


class Mem0Manager:
    _instance = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(self):
        self._memory_instances: dict[str, Any] = {}
        try:
            import mem0  # noqa: F401
        except ImportError:
            logger.error("mem0ai kütüphanesi bulunamadı! 'pip install mem0ai' çalıştırın.")

    @staticmethod
    def _normalise_text(value: Any) -> str:
        return re.sub(r"\s+", " ", str(value or "")).strip()

    @classmethod
    def should_store_interaction(cls, user_message: str, assistant_message: str) -> bool:
        """Reject obvious non-memory turns before Mem0's extraction LLM is called."""
        user_text = cls._normalise_text(user_message)
        assistant_text = cls._normalise_text(assistant_message)
        if len(user_text) < 12 or not assistant_text:
            return False
        lowered = user_text.lower()
        if len(user_text) < 80 and any(lowered == phrase or lowered.startswith(phrase + " ") for phrase in _OBVIOUS_NON_MEMORY):
            return False
        if "```" in user_text and not any(signal in lowered for signal in _MEMORY_SIGNALS):
            return False
        if lowered.endswith("?") and not any(signal in lowered for signal in _MEMORY_SIGNALS):
            return False
        return any(signal in lowered for signal in _MEMORY_SIGNALS)

    @classmethod
    def _bounded_text(cls, value: Any, limit: int) -> str:
        return cls._normalise_text(value)[:limit]

    def _get_memory_instance(self, api_key: str):
        if api_key not in self._memory_instances:
            from mem0 import Memory
            self._memory_instances[api_key] = Memory.from_config(self._get_memory_config(api_key))
        return self._memory_instances[api_key]

    def _get_memory_config(self, api_key: str) -> dict:
        qdrant_url = os.environ.get("QDRANT_URL", "").strip()
        qdrant_api_key = os.environ.get("QDRANT_API_KEY", "").strip()
        if not qdrant_url or not qdrant_api_key:
            logger.warning("Mem0: QDRANT_URL/QDRANT_API_KEY yapılandırılmadı; merkezi hafıza kullanılamayacak.")

        return {
            "version": "v1.1",
            "vector_store": {
                "provider": "qdrant",
                "config": {
                    "url": qdrant_url,
                    "api_key": qdrant_api_key,
                    "collection_name": "lumina_cloud_mem0",
                    "embedding_model_dims": 768,
                },
            },
            "llm": {
                "provider": "gemini",
                "config": {
                    "api_key": api_key,
                    "model": "gemini-2.0-flash",
                    "temperature": 0.1,
                },
            },
            "embedder": {
                "provider": "gemini",
                "config": {
                    "api_key": api_key,
                    "model": "models/gemini-embedding-2",
                    "embedding_dims": 768,
                },
            },
            "custom_instructions": (
                "Yalnızca kullanıcının uzun vadede işine yarayacak kalıcı tercihlerini, kimlik bilgilerini, "
                "hedeflerini, önemli olaylarını ve açıkça hatırlamamı istediği bilgileri çıkar. "
                "Selamlaşma, geçici soru-cevap, kod, web arama metni ve anlamsız sohbetleri hafızaya ekleme. "
                "Hafıza metnini tek ve kısa bir cümle olarak yaz."
            ),
        }

    def add_interaction(
        self,
        user_message: str,
        assistant_message: str,
        user_id: str = "default_user",
        router=None,
        eval_model=None,
    ):
        del router, eval_model
        qdrant_url = os.environ.get("QDRANT_URL", "").strip()
        qdrant_api_key = os.environ.get("QDRANT_API_KEY", "").strip()
        if not qdrant_url or not qdrant_api_key:
            return

        if not self.should_store_interaction(user_message, assistant_message):
            logger.debug("Mem0: kalıcı bilgi sinyali yok; yazma atlandı.")
            return

        manager = ApiKeyManager.get_instance()
        max_attempts = max(1, len(manager.pools.get("gemini", [])))
        from mem0 import Memory  # noqa: F401

        bounded_user = self._bounded_text(user_message, MEM0_INPUT_MAX_CHARS)
        bounded_assistant = self._bounded_text(assistant_message, MEM0_INPUT_MAX_CHARS)
        for _attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    logger.error("Mem0: Uygun Gemini API anahtarı bulunamadı.")
                    return
                try:
                    memory = self._get_memory_instance(key)
                    memory.add(
                        [
                            {"role": "user", "content": bounded_user},
                            {"role": "assistant", "content": bounded_assistant},
                        ],
                        user_id=user_id,
                    )
                    logger.info("Mem0: seçilmiş kalıcı etkileşim belleğe eklendi.")
                    return
                except Exception as exc:
                    err_msg = str(exc).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg:
                        logger.warning("Mem0 yazma rate limitine takıldı; sonraki anahtara geçiliyor.")
                        manager.set_key_cooldown("gemini", key, 60)
                        continue
                    logger.error("Mem0 anı ekleme hatası: %s", exc)
                    return

    @staticmethod
    def _memory_fields(memory: Any) -> tuple[str, float]:
        if isinstance(memory, dict):
            text = memory.get("memory") or memory.get("text") or memory.get("data") or ""
            score = memory.get("score", 1.0)
        else:
            text = getattr(memory, "memory", getattr(memory, "text", getattr(memory, "data", "")))
            score = getattr(memory, "score", 1.0)
        try:
            score = float(score)
        except (TypeError, ValueError):
            score = 1.0
        return Mem0Manager._normalise_text(text), score

    def get_context(self, query: str, user_id: str = "default_user") -> str:
        qdrant_url = os.environ.get("QDRANT_URL", "").strip()
        qdrant_api_key = os.environ.get("QDRANT_API_KEY", "").strip()
        if not qdrant_url or not qdrant_api_key:
            return ""

        query = self._bounded_text(query, 1200)
        if len(query) < 3:
            return ""

        manager = ApiKeyManager.get_instance()
        max_attempts = max(1, len(manager.pools.get("gemini", [])))
        from mem0 import Memory  # noqa: F401

        for _attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    return ""
                try:
                    memory = self._get_memory_instance(key)
                    memories = memory.search(
                        query,
                        filters={"user_id": user_id},
                        top_k=MEM0_SEARCH_TOP_K,
                        threshold=MEM0_SEARCH_THRESHOLD,
                        rerank=False,
                    )
                    if isinstance(memories, dict):
                        memories_list = memories.get("results") or memories.get("memories") or memories.get("data") or []
                    else:
                        memories_list = memories or []

                    selected: list[str] = []
                    seen: set[str] = set()
                    total_chars = 0
                    for item in memories_list:
                        text, score = self._memory_fields(item)
                        if not text or score < MEM0_SEARCH_THRESHOLD:
                            continue
                        dedupe_key = text.casefold()
                        if dedupe_key in seen:
                            continue
                        remaining = MEM0_CONTEXT_MAX_CHARS - total_chars
                        if remaining <= 40:
                            break
                        line = f"- {text[:max(1, remaining - 2)]}"
                        selected.append(line)
                        seen.add(dedupe_key)
                        total_chars += len(line) + 1

                    if not selected:
                        return ""
                    return "İlgili kalıcı kullanıcı anıları:\n" + "\n".join(selected)
                except Exception as exc:
                    err_msg = str(exc).lower()
                    if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg:
                        logger.warning("Mem0 arama rate limitine takıldı; sonraki anahtara geçiliyor.")
                        manager.set_key_cooldown("gemini", key, 60)
                        continue
                    logger.error("Mem0 arama hatası: %s", exc)
                    return ""
        return ""
