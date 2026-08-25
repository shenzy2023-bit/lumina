"""
RAG (Retrieval-Augmented Generation) Pipeline
=============================================
Supports PDF, TXT, MD, code files.
Uses local sentence-transformers for embeddings + in-process Qdrant.
"""
import os
import io
import uuid
import logging
import hashlib
import json
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)


class RAGManager:
    """Local RAG pipeline: ingest documents → chunk → embed → store → retrieve."""

    _instance = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(
        self,
        storage_path: str = "rag_vectorstore",
        collection_name: str = "lumina_rag_hybrid_v1", # Changed name for hybrid schema
        chunk_size: int = 500,
        chunk_overlap: int = 50,
        top_k: int = 5,
    ):
        self.storage_path = storage_path
        self.collection_name = collection_name
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.top_k = top_k

        self._model = None   # Lazy-loaded dense embedder
        self._sparse_model = None # Lazy-loaded sparse embedder (BM25)
        self._client = None  # Lazy-loaded Qdrant
        self._doc_meta: Dict[str, Dict] = {}  # doc_id → {name, hash, chunk_count}
        self._metadata_path = os.path.join(storage_path, "documents_hybrid.json")

        os.makedirs(storage_path, exist_ok=True)
        self._load_metadata()
        logger.info("RAGManager (Hybrid) başlatıldı.")

    def _load_metadata(self) -> None:
        try:
            with open(self._metadata_path, "r", encoding="utf-8") as metadata_file:
                data = json.load(metadata_file)
            if isinstance(data, dict):
                self._doc_meta = data
        except FileNotFoundError:
            return
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("RAG metadata okunamadı: %s", exc)

    def _save_metadata(self) -> None:
        temp_path = f"{self._metadata_path}.tmp"
        with open(temp_path, "w", encoding="utf-8") as metadata_file:
            json.dump(self._doc_meta, metadata_file, ensure_ascii=False, indent=2)
        os.replace(temp_path, self._metadata_path)

    # ── Lazy initialization ────────────────────────────────────────────────

    def _get_embedder(self):
        # We don't load a local model anymore. We use Gemini API.
        from llm_manager.config import Config
        from google import genai

        if not Config.GEMINI_API_KEY:
            raise RuntimeError("GEMINI_API_KEY ayarlanmamış. RAG embeddings çalışmayacaktır.")
            
        keys = [k.strip() for k in Config.GEMINI_API_KEY.split(",") if k.strip()]
        valid_key = keys[0] if keys else ""
        
        class CloudEmbedder:
            def __init__(self, key):
                self.client = genai.Client(api_key=key)
                
            def encode(self, texts, **kwargs):
                response = self.client.models.embed_content(
                    model='text-embedding-004',
                    contents=texts
                )
                vecs = [e.values for e in response.embeddings]
                
                class _ListWrapper(list):
                    def tolist(self):
                        return self
                
                return _ListWrapper(vecs)

        if self._model is None:
            self._model = CloudEmbedder(valid_key)
            logger.info("RAG: Dense Embedder (Gemini API) yüklendi. (Sıfır Yerel RAM)")
            
        return self._model

    def _get_sparse_embedder(self):
        if self._sparse_model is None:
            try:
                from fastembed import SparseTextEmbedding
                self._sparse_model = SparseTextEmbedding(model_name="Qdrant/bm25")
                logger.info("RAG: BM25 Sparse Embedder yüklendi.")
            except ImportError:
                raise RuntimeError("fastembed paketi yüklü değil.")
        return self._sparse_model

    def _get_client(self):
        if self._client is None:
            try:
                from qdrant_client import QdrantClient
                from qdrant_client.models import Distance, VectorParams, SparseVectorParams, SparseIndexParams

                self._client = QdrantClient(path=self.storage_path)

                # Create collection if not exists
                existing = [c.name for c in self._client.get_collections().collections]
                if self.collection_name not in existing:
                    self._client.create_collection(
                        collection_name=self.collection_name,
                        vectors_config={
                            "dense": VectorParams(size=768, distance=Distance.COSINE)
                        },
                        sparse_vectors_config={
                            "sparse": SparseVectorParams(
                                index=SparseIndexParams(on_disk=False)
                            )
                        }
                    )
                    logger.info(f"RAG: '{self.collection_name}' (Hybrid) koleksiyonu oluşturuldu.")
                else:
                    logger.info(f"RAG: '{self.collection_name}' (Hybrid) koleksiyonu mevcut.")
            except ImportError:
                raise RuntimeError("qdrant-client paketi yüklü değil.")
        return self._client

    # ── Text extraction ───────────────────────────────────────────────────

    def _extract_text(self, content: bytes, filename: str) -> str:
        ext = os.path.splitext(filename)[1].lower()
        if ext == ".pdf":
            try:
                from PyPDF2 import PdfReader
                reader = PdfReader(io.BytesIO(content))
                return "\n".join(p.extract_text() or "" for p in reader.pages)
            except Exception as e:
                logger.error(f"RAG PDF okuma hatası: {e}")
                return ""
        else:
            # Assume UTF-8 text
            try:
                return content.decode("utf-8", errors="replace")
            except Exception:
                return ""

    # ── Chunking ──────────────────────────────────────────────────────────

    def _chunk(self, text: str) -> List[str]:
        """Simple sliding-window word chunker."""
        words = text.split()
        chunks = []
        step = max(1, self.chunk_size - self.chunk_overlap)
        for i in range(0, len(words), step):
            chunk = " ".join(words[i : i + self.chunk_size])
            if chunk.strip():
                chunks.append(chunk)
        return chunks

    # ── Public API ────────────────────────────────────────────────────────

    def ingest(self, content: bytes, filename: str, user_id: str = "default") -> Dict[str, Any]:
        """Ingest a document: extract → chunk → embed → store."""
        from qdrant_client.models import PointStruct

        text = self._extract_text(content, filename)
        if not text.strip():
            return {"status": "error", "message": "Dosyadan metin çıkarılamadı."}

        file_hash = hashlib.md5(content).hexdigest()
        
        for meta in self._doc_meta.values():
            if meta.get("hash") == file_hash and meta.get("user_id") == user_id:
                logger.info(f"RAG: '{filename}' zaten yüklü (hash eşleşti).")
                return {
                    "status": "ok",
                    "doc_id": meta["doc_id"],
                    "filename": filename,
                    "chunks": meta.get("chunk_count", 0),
                    "message": "Dosya zaten bilgi tabanında mevcut."
                }
        
        doc_id = str(uuid.uuid4())

        chunks = self._chunk(text)
        if not chunks:
            return {"status": "error", "message": "Metin chunk'lanamadı."}

        dense_embedder = self._get_embedder()
        sparse_embedder = self._get_sparse_embedder()
        
        dense_vectors = dense_embedder.encode(chunks, show_progress_bar=False).tolist()
        sparse_vectors = list(sparse_embedder.embed(chunks))

        client = self._get_client()
        points = []
        for i, (chunk, d_vec, s_vec) in enumerate(zip(chunks, dense_vectors, sparse_vectors)):
            points.append(
                PointStruct(
                    id=str(uuid.uuid4()),
                    vector={
                        "dense": d_vec,
                        "sparse": {"indices": s_vec.indices.tolist(), "values": s_vec.values.tolist()}
                    },
                    payload={
                        "text": chunk,
                        "doc_id": doc_id,
                        "filename": filename,
                        "user_id": user_id,
                        "chunk_idx": i,
                    },
                )
            )
        client.upsert(collection_name=self.collection_name, points=points)

        self._doc_meta[doc_id] = {
            "doc_id": doc_id,
            "filename": filename,
            "hash": file_hash,
            "chunk_count": len(chunks),
            "user_id": user_id,
            "char_count": len(text),
        }
        self._save_metadata()

        logger.info(f"RAG (Hybrid): '{filename}' ingested → {len(chunks)} chunk, doc_id={doc_id}")
        return {
            "status": "ok",
            "doc_id": doc_id,
            "filename": filename,
            "chunks": len(chunks),
        }

    def _retrieve_hits(self, question: str, user_id: str = "default") -> list[dict[str, Any]]:
        """Retrieve top-k relevant chunks via BM25 + Dense Hybrid Search (RRF)."""
        from qdrant_client.models import (
            FieldCondition,
            Filter,
            Fusion,
            FusionQuery,
            MatchValue,
            Prefetch,
        )

        dense_embedder = self._get_embedder()
        sparse_embedder = self._get_sparse_embedder()
        
        d_vec = dense_embedder.encode([question], show_progress_bar=False)[0].tolist()
        s_vec = next(iter(sparse_embedder.embed([question])))
        
        client = self._get_client()

        search_filter = Filter(
            must=[FieldCondition(key="user_id", match=MatchValue(value=user_id))]
        )
        
        results = client.query_points(
            collection_name=self.collection_name,
            prefetch=[
                Prefetch(
                    query=d_vec,
                    using="dense",
                    limit=self.top_k,
                ),
                Prefetch(
                    query={"indices": s_vec.indices.tolist(), "values": s_vec.values.tolist()},
                    using="sparse",
                    limit=self.top_k,
                ),
            ],
            query=FusionQuery(fusion=Fusion.RRF),
            limit=self.top_k,
            query_filter=search_filter,
        )

        if not results.points:
            return []

        hits = []
        for hit in results.points:
            hits.append({
                "doc_id": hit.payload.get("doc_id", ""),
                "filename": hit.payload.get("filename", "bilinmeyen"),
                "text": hit.payload.get("text", ""),
                "chunk_idx": hit.payload.get("chunk_idx", 0),
                "score": hit.score,
            })
        return hits

    def query_with_citations(self, question: str, user_id: str = "default") -> dict[str, Any]:
        from llm_manager.core.rag_contract import build_rag_retrieval

        return build_rag_retrieval(self._retrieve_hits(question, user_id=user_id))

    def query(self, question: str, user_id: str = "default") -> str:
        """Legacy context-only query interface retained for existing callers."""
        return self.query_with_citations(question, user_id=user_id)["context"]

    def list_documents(self, user_id: str = "default") -> List[Dict]:
        return [
            meta for meta in self._doc_meta.values()
            if meta.get("user_id") == user_id
        ]

    def delete_document(self, doc_id: str, user_id: str = "default") -> bool:
        if doc_id not in self._doc_meta:
            return False
        if self._doc_meta[doc_id].get("user_id") != user_id:
            return False
        try:
            from qdrant_client.models import Filter, FieldCondition, MatchValue
            client = self._get_client()
            client.delete(
                collection_name=self.collection_name,
                points_selector=Filter(
                    must=[FieldCondition(key="doc_id", match=MatchValue(value=doc_id))]
                ),
            )
            del self._doc_meta[doc_id]
            self._save_metadata()
            logger.info(f"RAG: doc_id={doc_id} silindi.")
            return True
        except Exception as e:
            logger.error(f"RAG silme hatası: {e}")
            return False
