"""Deterministic guardrails for automatic web-research decisions.

The module deliberately does not perform network requests or expose model chain of
thought. It classifies whether a user query has a strong freshness/research signal;
the caller may then run the bounded search pipeline.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class SearchDecision:
    should_search: bool
    confidence: str
    reason: str


_FRESHNESS_TERMS = (
    "güncel",
    "şu an",
    "şu anda",
    "bugün",
    "dün",
    "son dakika",
    "en son",
    "latest",
    "today",
    "currently",
    "current",
    "recent",
    "news",
    "haber",
    "fiyat",
    "kur",
    "döviz",
    "hava durumu",
    "weather",
    "skor",
    "maç sonucu",
    "seçim",
    "borsa",
    "hisse",
    "sürümü",
    "versiyonu",
)

_RESEARCH_TERMS = (
    "araştır",
    "araştırma",
    "internetten",
    "internette",
    "web'de",
    "webde",
    "kaynak",
    "karşılaştır",
    "incele",
    "doğrula",
    "teyit",
    "kanıt",
    "makale",
    "rapor",
    "resmi doküman",
    "documentation",
    "docs",
    "search the web",
    "look up",
)

_CASUAL_TERMS = (
    "merhaba",
    "selam",
    "nasılsın",
    "teşekkür",
    "sağ ol",
    "şaka",
    "espri",
)

_QUESTION_MARKERS = (
    "kim",
    "ne",
    "neden",
    "nasıl",
    "hangi",
    "kaç",
    "ne zaman",
    "where",
    "who",
    "what",
    "why",
    "how",
    "which",
    "when",
)


def _normalise(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def classify_query(text: str, *, explicit_web_search: bool = False) -> SearchDecision:
    """Return a bounded, explainable decision for the current user query.

    Explicit search always wins. URLs are handled by the URL crawler and should not
    trigger a second general search. Casual messages and code-only requests remain
    local unless a freshness/research signal is present.
    """
    query = _normalise(text)
    if explicit_web_search:
        return SearchDecision(True, "explicit", "user_enabled_web_search")
    if not query:
        return SearchDecision(False, "high", "empty_query")
    if re.search(r"https?://", query):
        return SearchDecision(False, "high", "url_crawler_already_handles_link")
    if any(term in query for term in _CASUAL_TERMS) and len(query) < 80:
        return SearchDecision(False, "high", "casual_message")
    if any(term in query for term in _FRESHNESS_TERMS):
        return SearchDecision(True, "high", "freshness_signal")
    if any(term in query for term in _RESEARCH_TERMS):
        return SearchDecision(True, "high", "research_signal")
    if len(query) >= 32 and any(marker in query for marker in _QUESTION_MARKERS):
        return SearchDecision(False, "medium", "ambiguous_factual_question")
    return SearchDecision(False, "high", "no_web_signal")


def bounded_search_query(text: str, limit: int = 500) -> str:
    """Keep search requests bounded and remove obvious control characters."""
    query = re.sub(r"[\x00-\x1f\x7f]", " ", text or "")
    query = re.sub(r"\s+", " ", query).strip()
    return query[:limit]
