"""Persistence for Luminauto runs.

Supabase is the durable backend (serverless-safe); an in-memory store is the
fallback for local/no-auth usage. Mirrors the identity/RLS pattern used by
``product_workspace.py``: writes run through ``session_manager._client_for``.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Protocol

from llm_manager.agents.runtime import RunStore

logger = logging.getLogger(__name__)

_PERSISTED_FIELDS = (
    "id", "user_id", "session_id", "goal", "model",
    "status", "answer", "tool_calls", "steps", "started_at", "ended_at",
)


class AgentRunRepository(Protocol):
    def add(self, run: Dict[str, Any], access_token: Optional[str] = None) -> None: ...
    def update(self, run_id: str, fields: Dict[str, Any], access_token: Optional[str] = None) -> None: ...
    def get(self, run_id: str, access_token: Optional[str] = None) -> Optional[Dict[str, Any]]: ...
    def list_for_user(self, user_id: str, limit: int = 20, access_token: Optional[str] = None) -> List[Dict[str, Any]]: ...


class InMemoryRunRepository:
    """Thin adapter over the bounded singleton :class:`RunStore`."""

    def __init__(self, store: Optional[RunStore] = None) -> None:
        self._store = store if store is not None else RunStore()

    def add(self, run: Dict[str, Any], access_token: Optional[str] = None) -> None:
        self._store.add(run)

    def update(self, run_id: str, fields: Dict[str, Any], access_token: Optional[str] = None) -> None:
        self._store.update(run_id, **fields)

    def get(self, run_id: str, access_token: Optional[str] = None) -> Optional[Dict[str, Any]]:
        return self._store.get(run_id)

    def list_for_user(self, user_id: str, limit: int = 20, access_token: Optional[str] = None) -> List[Dict[str, Any]]:
        return self._store.list_for_user(user_id, limit)


class SupabaseRunRepository:
    """Durable run store backed by ``public.lumina_agent_runs``."""

    def __init__(self, session_manager: Any) -> None:
        self.session_manager = session_manager

    def _client(self, access_token: Optional[str], required: bool = True):
        factory = getattr(self.session_manager, "_client_for", None)
        client = factory(access_token) if callable(factory) else None
        if client is None and required:
            raise RuntimeError("Supabase istemcisi yok")
        return client

    @staticmethod
    def _row(run: Dict[str, Any]) -> Dict[str, Any]:
        return {k: run[k] for k in _PERSISTED_FIELDS if k in run}

    def add(self, run: Dict[str, Any], access_token: Optional[str] = None) -> None:
        client = self._client(access_token, required=False)
        if client is None:
            return
        try:
            client.table("lumina_agent_runs").insert(self._row(run)).execute()
        except Exception as exc:  # best-effort
            logger.warning("Luminauto run kaydedilemedi: %s", exc)

    def update(self, run_id: str, fields: Dict[str, Any], access_token: Optional[str] = None) -> None:
        client = self._client(access_token, required=False)
        if client is None:
            return
        payload = {k: v for k, v in fields.items() if k in _PERSISTED_FIELDS and k != "id"}
        if not payload:
            return
        try:
            client.table("lumina_agent_runs").update(payload).eq("id", run_id).execute()
        except Exception as exc:
            logger.warning("Luminauto run güncellenemedi: %s", exc)

    def get(self, run_id: str, access_token: Optional[str] = None) -> Optional[Dict[str, Any]]:
        client = self._client(access_token, required=False)
        if client is None:
            return None
        try:
            result = client.table("lumina_agent_runs").select("*").eq("id", run_id).limit(1).execute()
            rows = getattr(result, "data", None) or []
            return rows[0] if rows else None
        except Exception as exc:
            logger.warning("Luminauto run okunamadı: %s", exc)
            return None

    def list_for_user(self, user_id: str, limit: int = 20, access_token: Optional[str] = None) -> List[Dict[str, Any]]:
        client = self._client(access_token, required=False)
        if client is None:
            return []
        try:
            result = (
                client.table("lumina_agent_runs")
                .select("id,user_id,session_id,goal,model,status,answer,started_at,ended_at")
                .eq("user_id", user_id)
                .order("started_at", desc=True)
                .limit(limit)
                .execute()
            )
            return getattr(result, "data", None) or []
        except Exception as exc:
            logger.warning("Luminauto run listesi okunamadı: %s", exc)
            return []


_fallback = InMemoryRunRepository(RunStore.get_instance())


def get_run_repository(session_manager: Any = None) -> AgentRunRepository:
    """Return a Supabase repository when available, else the in-memory one."""
    if session_manager is not None and getattr(session_manager, "client", None) is not None:
        return SupabaseRunRepository(session_manager)
    return _fallback
