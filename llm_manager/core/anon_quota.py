"""Anonim kullanım kotası ve istemci kimliği çözümlemesi.

İki iş yapar:

1. `client_ip()` — ters proxy arkasında gerçek istemci IP'sini güvenli biçimde
   çıkarır. Tüm trafik Next.js proxy'sinden geçtiği için `request.client.host`
   çoğu zaman proxy'nin adresidir; bu da rate limit'in tek bir kovaya düşmesine
   yol açar. `TRUSTED_PROXY_HOPS` kaç güvenilir proxy olduğunu söyler (0 = kapalı,
   yani mevcut davranış korunur ve header spoofing'e güvenilmez).

2. `consume()` — kimliği doğrulanmamış kullanıcılar için günlük istek kotası.
   Sayaçlar süreç içindedir; serverless'ta her örnek kendi sayacını tutar. Bu
   nedenle kaba kuvvet/kota tüketimini azaltır, tamamen engellemez. Dağıtık bir
   sayaç (Redis/Supabase) için `ANON_QUOTA_BACKEND` genişletme noktası bırakıldı.
"""

from __future__ import annotations

import os
import threading
import time
from typing import Tuple


def _env_int(name: str, default: int, minimum: int = 0) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(minimum, int(raw))
    except (TypeError, ValueError):
        return default


# Auth'suz kullanıcı için günlük toplam LLM isteği.
ANON_DAILY_LIMIT = _env_int("ANON_DAILY_LIMIT", 40, minimum=1)
# Ses/metin yardımcıları ek sağlayıcı maliyeti doğurduğu için daha düşük.
ANON_DAILY_AUX_LIMIT = _env_int("ANON_DAILY_AUX_LIMIT", 20, minimum=1)
# Kaç güvenilir proxy var (0 = X-Forwarded-For'a hiç güvenme).
TRUSTED_PROXY_HOPS = _env_int("TRUSTED_PROXY_HOPS", 0, minimum=0)

_MAX_TRACKED_KEYS = 20_000

_lock = threading.Lock()
_buckets: dict[str, Tuple[int, int]] = {}


def client_ip(request) -> str:
    """Return the best-effort client address for rate limiting and quotas."""
    hops = TRUSTED_PROXY_HOPS
    if hops > 0:
        forwarded = request.headers.get("x-forwarded-for", "")
        parts = [part.strip() for part in forwarded.split(",") if part.strip()]
        if len(parts) >= hops:
            return parts[-hops]
    client = getattr(request, "client", None)
    return getattr(client, "host", None) or "unknown"


def _today() -> int:
    return int(time.time() // 86_400)


def consume(key: str, limit: int = ANON_DAILY_LIMIT) -> Tuple[bool, int]:
    """Consume one unit for `key`.

    Returns (allowed, remaining). `remaining` is 0 when the quota is exhausted.
    """
    if limit <= 0:
        return True, limit
    day = _today()
    with _lock:
        if len(_buckets) > _MAX_TRACKED_KEYS:
            # Drop previous days so the map cannot grow without bound.
            for stale in [k for k, (d, _) in _buckets.items() if d != day]:
                _buckets.pop(stale, None)
        stored_day, count = _buckets.get(key, (day, 0))
        if stored_day != day:
            stored_day, count = day, 0
        if count >= limit:
            _buckets[key] = (stored_day, count)
            return False, 0
        count += 1
        _buckets[key] = (stored_day, count)
        return True, max(0, limit - count)


def remaining(key: str, limit: int = ANON_DAILY_LIMIT) -> int:
    day = _today()
    with _lock:
        stored_day, count = _buckets.get(key, (day, 0))
        if stored_day != day:
            return limit
        return max(0, limit - count)


def reset() -> None:
    """Clear all buckets (test yardımcısı)."""
    with _lock:
        _buckets.clear()
