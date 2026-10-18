"""Typed event helpers for the Luminauto SSE v2 protocol.

Every event is a plain dict with a ``type`` key. ``agent_routes`` wraps them
into ``data: {...}`` SSE frames. The protocol is additive: the legacy
``chunk``/``status``/``done`` fields remain valid.
"""

from __future__ import annotations

from typing import Any, Dict


def ev(event_type: str, **fields: Any) -> Dict[str, Any]:
    payload: Dict[str, Any] = {"v": 2, "type": event_type}
    payload.update(fields)
    return payload
