import unittest
from pathlib import Path

from llm_manager.core.rag_contract import (
    build_rag_citations,
    build_rag_retrieval,
    build_rag_status,
)
from llm_manager.core.rag_manager import RAGManager


class RagContractTests(unittest.TestCase):
    def test_low_memory_mode_exposes_a_stable_disabled_status(self):
        self.assertEqual(
            build_rag_status(enabled=False, reason="low_memory_mode"),
            {
                "enabled": False,
                "state": "disabled",
                "reason": "low_memory_mode",
                "retryable": False,
                "citations_supported": False,
            },
        )

    def test_ready_rag_status_advertises_citation_support(self):
        self.assertEqual(
            build_rag_status(enabled=True),
            {
                "enabled": True,
                "state": "ready",
                "reason": None,
                "retryable": False,
                "citations_supported": True,
            },
        )

    def test_retrieval_hits_become_safe_document_citations(self):
        citations = build_rag_citations([
            {
                "doc_id": "doc-42",
                "filename": "araştırma.pdf",
                "chunk_idx": 3,
                "score": 0.87321,
                "text": "  Bu parça belge temelli bir iddiayı destekler.\nİkinci satır aynı alıntının devamıdır.  ",
            },
        ])

        self.assertEqual(
            citations,
            [{
                "document_id": "doc-42",
                "filename": "araştırma.pdf",
                "chunk_index": 3,
                "score": 0.873,
                "excerpt": "Bu parça belge temelli bir iddiayı destekler. İkinci satır aynı alıntının devamıdır.",
            }],
        )

    def test_retrieval_citations_trim_excerpts_without_dropping_document_identity(self):
        citations = build_rag_citations([
            {
                "doc_id": "doc-99",
                "filename": "uzun-not.txt",
                "chunk_idx": 0,
                "score": 0.1,
                "text": "x" * 400,
            },
        ])

        self.assertEqual(citations[0]["document_id"], "doc-99")
        self.assertEqual(citations[0]["excerpt"], ("x" * 319) + "…")

    def test_retrieval_result_keeps_model_context_and_citations_together(self):
        retrieval = build_rag_retrieval([
            {
                "doc_id": "doc-7",
                "filename": "plan.md",
                "chunk_idx": 1,
                "score": 0.72,
                "text": "Araştırma planı için kanıtlanmış bulgu.",
            },
        ])

        self.assertIn("[RAG BAĞLAMI", retrieval["context"])
        self.assertIn("plan.md | RRF skor=0.72", retrieval["context"])
        self.assertEqual(retrieval["citations"][0]["document_id"], "doc-7")

    def test_rag_manager_exposes_retrieval_citations_without_loading_external_models(self):
        manager = RAGManager.__new__(RAGManager)
        manager._retrieve_hits = lambda question, user_id: [{
            "doc_id": "doc-8",
            "filename": "kanıt.pdf",
            "chunk_idx": 2,
            "score": 0.66,
            "text": "Belgeyle konuşma yanıtını destekleyen kaynak parçası.",
        }]

        retrieval = manager.query_with_citations("Kaynak nedir?", user_id="user-8")

        self.assertEqual(retrieval["citations"][0]["document_id"], "doc-8")
        self.assertIn("kanıt.pdf", retrieval["context"])

    def test_fastapi_publishes_rag_status_and_stream_citations_contract(self):
        app_source = Path("app.py").read_text(encoding="utf-8")

        self.assertIn('@app.get("/api/rag/status")', app_source)
        self.assertIn("build_rag_status", app_source)
        self.assertIn("query_with_citations", app_source)
        self.assertIn("metadata[\"rag\"]", app_source)
        self.assertIn("'citations': citations", app_source)
        self.assertIn("AsyncGenerator, Union, Callable", app_source)


if __name__ == "__main__":
    unittest.main()
