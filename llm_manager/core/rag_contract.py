"""Stable transport contracts for RAG availability and document citations."""

from collections.abc import Iterable
from typing import Any


def build_rag_status(enabled: bool, reason: str | None = None) -> dict[str, Any]:
    if enabled:
        return {
            "enabled": True,
            "state": "ready",
            "reason": None,
            "retryable": False,
            "citations_supported": True,
        }

    return {
        "enabled": False,
        "state": "disabled",
        "reason": reason or "unavailable",
        "retryable": False,
        "citations_supported": False,
    }


def build_rag_citations(hits: Iterable[dict[str, Any]], excerpt_limit: int = 320) -> list[dict[str, Any]]:
    citations: list[dict[str, Any]] = []
    for hit in hits:
        document_id = str(hit.get("doc_id", "")).strip()
        filename = str(hit.get("filename", "")).strip()
        if not document_id or not filename:
            continue

        excerpt = " ".join(str(hit.get("text", "")).split())
        if len(excerpt) > excerpt_limit:
            excerpt = f"{excerpt[:excerpt_limit - 1]}…"

        citations.append({
            "document_id": document_id,
            "filename": filename,
            "chunk_index": int(hit.get("chunk_idx", 0)),
            "score": round(float(hit.get("score", 0)), 3),
            "excerpt": excerpt,
        })
    return citations


def build_rag_retrieval(hits: Iterable[dict[str, Any]]) -> dict[str, Any]:
    normalized_hits = list(hits)
    if not normalized_hits:
        return {"context": "", "citations": []}

    context_parts = []
    for hit in normalized_hits:
        filename = str(hit.get("filename", "bilinmeyen"))
        text = str(hit.get("text", ""))
        score = round(float(hit.get("score", 0)), 3)
        context_parts.append(f"[{filename} | RRF skor={score}]\n{text}")

    return {
        "context": "[RAG BAĞLAMI — Bilgi Tabanından (Hibrit BM25) Alınan İlgili Parçalar]\n"
        + "\n\n---\n\n".join(context_parts)
        + "\n[RAG SONU]",
        "citations": build_rag_citations(normalized_hits),
    }
