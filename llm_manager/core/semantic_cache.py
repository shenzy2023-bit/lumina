import os
import json
import logging
import httpx
import asyncio
import uuid
from typing import Optional
from qdrant_client import QdrantClient
from qdrant_client.models import PointStruct, VectorParams, Distance

from llm_manager.config import Config
from llm_manager.core.api_key_manager import ApiKeyManager

logger = logging.getLogger(__name__)

class SemanticCacheManager:
    _instance = None
    COLLECTION_NAME = "lumina_semantic_cache"
    SIMILARITY_THRESHOLD = 0.95  # 95% similarity required

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(self):
        try:
            QDRANT_URL = os.environ.get("QDRANT_URL", "").strip()
            QDRANT_API_KEY = os.environ.get("QDRANT_API_KEY", "").strip()
            if not QDRANT_URL or not QDRANT_API_KEY:
                self.enabled = False
                self.qclient = None
                logger.warning("Semantic Cache devre dışı: QDRANT_URL/QDRANT_API_KEY ayarlı değil.")
                return

            
            self.qclient = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
            
            # Check if collection exists, if not create it
            collections = self.qclient.get_collections().collections
            if not any(c.name == self.COLLECTION_NAME for c in collections):
                self.qclient.create_collection(
                    collection_name=self.COLLECTION_NAME,
                    vectors_config=VectorParams(size=768, distance=Distance.COSINE)
                )
                logger.info("Semantic Cache Qdrant koleksiyonu oluşturuldu.")
            self.enabled = True
        except Exception as e:
            logger.error(f"Semantic Cache Qdrant bağlantı hatası: {e}")
            self.enabled = False

    async def _get_embedding(self, text: str) -> Optional[list]:
        manager = ApiKeyManager.get_instance()
        max_attempts = max(3, len(manager.pools.get("gemini", [])))
        
        for attempt in range(max_attempts):
            with manager.checkout_key("gemini") as key:
                if not key:
                    return None
                try:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key={key}"
                    payload = {
                        "model": "models/text-embedding-004",
                        "content": {
                            "parts": [{"text": text}]
                        }
                    }
                    async with httpx.AsyncClient() as client:
                        res = await client.post(url, json=payload, timeout=10.0)
                        res.raise_for_status()
                        data = res.json()
                        
                        if "error" in data:
                            err_msg = str(data["error"]).lower()
                            if "429" in err_msg or "quota" in err_msg or "exhausted" in err_msg:
                                logger.warning("Semantic Cache Embedding sırasında Rate Limit yedi, diğer anahtara geçiliyor...")
                                manager.set_key_cooldown("gemini", key, 60)
                                continue
                            logger.error(f"Embedding API Error: {data['error']}")
                            return None
                            
                        return data["embedding"]["values"]
                except Exception as e:
                    logger.error(f"Embedding oluşturma hatası: {e}")
                    return None
        return None

    async def check_cache(
        self,
        user_message: str,
        model_name: str,
        user_id: Optional[str] = None,
    ) -> Optional[str]:
        if not self.enabled:
            return None

        # SECURITY: cache kayıtları kullanıcıya göre ayrıştırılır. Aksi halde
        # benzer soruyu soran başka bir kullanıcı, ilk kullanıcının cevabını
        # (ve bağlamını) alırdı.
        cache_owner = user_id or "anon"
        vector = await self._get_embedding(user_message)
        if not vector:
            return None

        try:
            from qdrant_client.models import Filter, FieldCondition, MatchValue
            search_filter = Filter(must=[
                FieldCondition(key="model_name", match=MatchValue(value=model_name)),
                FieldCondition(key="user_id", match=MatchValue(value=cache_owner)),
            ])
            
            loop = asyncio.get_running_loop()
            results = await loop.run_in_executor(None, lambda: self.qclient.search(
                collection_name=self.COLLECTION_NAME,
                query_vector=vector,
                limit=1,
                query_filter=search_filter
            ))
            
            if results and len(results) > 0:
                best_match = results[0]
                if best_match.score >= self.SIMILARITY_THRESHOLD:
                    logger.info(f"Semantic Cache İSABETLİ! Skor: {best_match.score:.3f}")
                    return best_match.payload.get("assistant_response")
            return None
        except Exception as e:
            logger.error(f"Semantic Cache arama hatası: {e}")
            return None

    async def add_to_cache(
        self,
        user_message: str,
        assistant_response: str,
        model_name: str,
        user_id: Optional[str] = None,
    ):
        if not self.enabled:
            return

        cache_owner = user_id or "anon"
        vector = await self._get_embedding(user_message)
        if not vector:
            return
            
        try:
            point_id = str(uuid.uuid4())
            loop = asyncio.get_running_loop()
            await loop.run_in_executor(None, lambda: self.qclient.upsert(
                collection_name=self.COLLECTION_NAME,
                points=[
                    PointStruct(
                        id=point_id,
                        vector=vector,
                        payload={
                            "user_message": user_message,
                            "assistant_response": assistant_response,
                            "model_name": model_name,
                            "user_id": cache_owner,
                        }
                    )
                ]
            ))
            logger.info("Semantic Cache'e yeni cevap eklendi.")
        except Exception as e:
            logger.error(f"Semantic Cache ekleme hatası: {e}")
