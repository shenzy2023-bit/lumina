"""Small process-local exact response cache for safe, opt-in cloud reuse."""

from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any


def is_exact_cacheable(
    *,
    message_count: int,
    agent_mode: bool,
    image_mode: bool,
    web_search: bool,
    use_mem0: bool,
    use_rag: bool,
    is_council_mode: bool,
) -> bool:
    return (
        0 < message_count <= 6
        and not agent_mode
        and not image_mode
        and not web_search
        and not use_mem0
        and not use_rag
        and not is_council_mode
    )


def build_cache_key(
    *,
    user_scope: str,
    model_name: str,
    messages: list[dict[str, Any]],
    system_prompt: str | None,
    feature_flags: dict[str, Any],
) -> str:
    payload = {
        "user_scope": user_scope,
        "model_name": model_name,
        "messages": messages,
        "system_prompt": system_prompt or "",
        "feature_flags": feature_flags,
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class _CacheEntry:
    value: str
    expires_at: float


class ExactResponseCache:
    def __init__(
        self,
        *,
        ttl_seconds: int = 300,
        max_entries: int = 256,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self.ttl_seconds = max(0, int(ttl_seconds))
        self.max_entries = max(1, int(max_entries))
        self._clock = clock or time.monotonic
        self._entries: OrderedDict[str, _CacheEntry] = OrderedDict()

    def get(self, key: str) -> str | None:
        entry = self._entries.get(key)
        if entry is None:
            return None
        if entry.expires_at <= self._clock():
            self._entries.pop(key, None)
            return None
        self._entries.move_to_end(key)
        return entry.value

    def put(self, key: str, value: str) -> None:
        if not key or not value or self.ttl_seconds <= 0:
            return
        self._entries[key] = _CacheEntry(
            value=value,
            expires_at=self._clock() + self.ttl_seconds,
        )
        self._entries.move_to_end(key)
        while len(self._entries) > self.max_entries:
            self._entries.popitem(last=False)
