"""Lumina Projects, artifacts and memory-preference workspace API.

The module deliberately keeps all persisted workspace data user-scoped through the
existing authenticated Supabase session client. It does not perform LLM inference
and it never stores provider API keys, browser credentials, or raw agent secrets.
"""

from __future__ import annotations

import os
from typing import Any, Callable

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

_ALLOWED_MEMORY_MODES = {"project", "global", "off"}
_ALLOWED_ARTIFACT_KINDS = {"note", "brief", "checklist", "table", "research", "decision"}
_ALLOWED_SYNC_MODES = {"local_first", "cross_device"}
_DEFAULT_SETTINGS = {"memory_enabled": True, "sync_mode": "cross_device"}


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    icon: str = Field(default="sparkles", min_length=1, max_length=32)
    color: str = Field(default="violet", min_length=1, max_length=32)
    description: str = Field(default="", max_length=600)
    instructions: str = Field(default="", max_length=2000)
    memory_mode: str = Field(default="project")

    @field_validator("name", "icon", "color", "description", "instructions")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("memory_mode")
    @classmethod
    def validate_memory_mode(cls, value: str) -> str:
        if value not in _ALLOWED_MEMORY_MODES:
            raise ValueError("memory_mode project, global veya off olmalıdır")
        return value


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    icon: str | None = Field(default=None, min_length=1, max_length=32)
    color: str | None = Field(default=None, min_length=1, max_length=32)
    description: str | None = Field(default=None, max_length=600)
    instructions: str | None = Field(default=None, max_length=2000)
    memory_mode: str | None = None

    @field_validator("name", "icon", "color", "description", "instructions")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else value

    @field_validator("memory_mode")
    @classmethod
    def validate_optional_memory_mode(cls, value: str | None) -> str | None:
        if value is not None and value not in _ALLOWED_MEMORY_MODES:
            raise ValueError("memory_mode project, global veya off olmalıdır")
        return value


class ProjectSessionRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=160)


class ArtifactCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    content: str = Field(min_length=1, max_length=50_000)
    kind: str = Field(default="note")
    session_id: str | None = Field(default=None, max_length=160)
    source_urls: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("title", "content")
    @classmethod
    def normalize_artifact_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("kind")
    @classmethod
    def validate_kind(cls, value: str) -> str:
        if value not in _ALLOWED_ARTIFACT_KINDS:
            raise ValueError("Geçersiz çıktı türü")
        return value

    @field_validator("source_urls")
    @classmethod
    def validate_urls(cls, values: list[str]) -> list[str]:
        clean = []
        for value in values:
            item = value.strip()
            if item.startswith(("https://", "http://")) and len(item) <= 2048:
                clean.append(item)
        return clean


class WorkspaceSettingsRequest(BaseModel):
    memory_enabled: bool = True
    sync_mode: str = "cross_device"

    @field_validator("sync_mode")
    @classmethod
    def validate_sync_mode(cls, value: str) -> str:
        if value not in _ALLOWED_SYNC_MODES:
            raise ValueError("sync_mode local_first veya cross_device olmalıdır")
        return value


class ProjectManager:
    """Small user-scoped Supabase data-access layer for product workspace data."""

    def __init__(self, session_manager: Any):
        self.session_manager = session_manager

    def _client(self, access_token: str | None, required: bool = True):
        factory = getattr(self.session_manager, "_client_for", None)
        client = factory(access_token) if callable(factory) else None
        if client is None and required:
            raise HTTPException(
                status_code=503,
                detail="Proje çalışma alanı yalnızca giriş yapılmış hibrit Lumina oturumunda kullanılabilir.",
            )
        return client

    @staticmethod
    def _data(response: Any) -> list[dict[str, Any]]:
        data = getattr(response, "data", None)
        return data if isinstance(data, list) else []

    def list_projects(self, user_id: str, access_token: str | None) -> list[dict[str, Any]]:
        client = self._client(access_token, required=False)
        if client is None:
            return []
        try:
            projects = self._data(
                client.table("lumina_projects")
                .select("*")
                .eq("user_id", user_id)
                .order("updated_at", desc=True)
                .execute()
            )
            return projects
        except Exception:
            return []

    def get_project(self, project_id: str, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        rows = self._data(
            client.table("lumina_projects")
            .select("*")
            .eq("id", project_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Proje bulunamadı")
        return rows[0]

    def create_project(self, payload: ProjectCreateRequest, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        record = {
            "user_id": user_id,
            "name": payload.name,
            "icon": payload.icon,
            "color": payload.color,
            "description": payload.description,
            "instructions": payload.instructions,
            "memory_mode": payload.memory_mode,
        }
        rows = self._data(client.table("lumina_projects").insert(record).execute())
        if not rows:
            raise HTTPException(status_code=502, detail="Proje kaydedilemedi")
        return rows[0]

    def update_project(self, project_id: str, payload: ProjectUpdateRequest, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        updates = payload.model_dump(exclude_none=True)
        if not updates:
            return self.get_project(project_id, user_id, access_token)
        rows = self._data(
            client.table("lumina_projects")
            .update(updates)
            .eq("id", project_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Proje güncellenemedi")
        return rows[0]

    def delete_project(self, project_id: str, user_id: str, access_token: str | None) -> None:
        client = self._client(access_token)
        self.get_project(project_id, user_id, access_token)
        client.table("lumina_projects").delete().eq("id", project_id).eq("user_id", user_id).execute()

    def list_project_sessions(self, project_id: str, user_id: str, access_token: str | None) -> list[dict[str, Any]]:
        client = self._client(access_token)
        self.get_project(project_id, user_id, access_token)
        return self._data(
            client.table("lumina_project_sessions")
            .select("session_id, created_at")
            .eq("project_id", project_id)
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
        )

    def link_session(self, project_id: str, session_id: str, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        self.get_project(project_id, user_id, access_token)
        owned = self._data(
            client.table("sessions")
            .select("session_id")
            .eq("session_id", session_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not owned:
            raise HTTPException(status_code=404, detail="Bu oturum size ait değil veya bulunamadı")
        rows = self._data(
            client.table("lumina_project_sessions")
            .upsert({"project_id": project_id, "session_id": session_id, "user_id": user_id}, on_conflict="project_id,session_id")
            .execute()
        )
        return rows[0] if rows else {"project_id": project_id, "session_id": session_id}

    def list_artifacts(self, project_id: str, user_id: str, access_token: str | None) -> list[dict[str, Any]]:
        client = self._client(access_token, required=False)
        if client is None:
            return []
        try:
            self.get_project(project_id, user_id, access_token)
            return self._data(
                client.table("lumina_project_artifacts")
                .select("*")
                .eq("project_id", project_id)
                .eq("user_id", user_id)
                .order("updated_at", desc=True)
                .execute()
            )
        except Exception:
            return []

    def create_artifact(self, project_id: str, payload: ArtifactCreateRequest, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        self.get_project(project_id, user_id, access_token)
        record = payload.model_dump()
        record.update({"project_id": project_id, "user_id": user_id})
        rows = self._data(client.table("lumina_project_artifacts").insert(record).execute())
        if not rows:
            raise HTTPException(status_code=502, detail="Çıktı kaydedilemedi")
        return rows[0]

    def get_settings(self, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token, required=False)
        if client is None:
            return {"user_id": user_id, **_DEFAULT_SETTINGS}
        try:
            rows = self._data(
                client.table("lumina_workspace_settings")
                .select("*")
                .eq("user_id", user_id)
                .limit(1)
                .execute()
            )
            return rows[0] if rows else {"user_id": user_id, **_DEFAULT_SETTINGS}
        except Exception:
            return {"user_id": user_id, **_DEFAULT_SETTINGS}

    def update_settings(self, payload: WorkspaceSettingsRequest, user_id: str, access_token: str | None) -> dict[str, Any]:
        client = self._client(access_token)
        record = {"user_id": user_id, **payload.model_dump()}
        rows = self._data(client.table("lumina_workspace_settings").upsert(record, on_conflict="user_id").execute())
        return rows[0] if rows else record

    @staticmethod
    def _memory_to_dict(item: Any) -> dict[str, Any]:
        if isinstance(item, dict):
            return {
                "id": str(item.get("id") or item.get("memory_id") or ""),
                "memory": str(item.get("memory") or item.get("text") or item.get("data") or ""),
                "created_at": item.get("created_at"),
                "updated_at": item.get("updated_at"),
            }
        return {
            "id": str(getattr(item, "id", "") or getattr(item, "memory_id", "")),
            "memory": str(getattr(item, "memory", "") or getattr(item, "text", "")),
            "created_at": getattr(item, "created_at", None),
            "updated_at": getattr(item, "updated_at", None),
        }

    def list_memories(self, mem0_manager: Any, user_id: str) -> list[dict[str, Any]]:
        getter = getattr(mem0_manager, "_get_memory_instance", None)
        if not callable(getter):
            return []
        from llm_manager.core.api_key_manager import ApiKeyManager
        manager = ApiKeyManager.get_instance()
        keys = manager.pools.get("gemini", [])
        if not keys:
            return []
        try:
            # Use the first configured Gemini key for the vector-store instance;
            # user_id is the Mem0 namespace (per-user memories).
            api_key = keys[0]["key"]
            memory = getter(api_key)
            raw = memory.get_all(user_id=user_id)
            records = raw.get("results", raw) if isinstance(raw, dict) else raw
            return [item for item in (self._memory_to_dict(value) for value in (records or [])) if item["memory"]]
        except Exception:
            return []

    def delete_memory(self, mem0_manager: Any, memory_id: str, user_id: str) -> None:
        getter = getattr(mem0_manager, "_get_memory_instance", None)
        if not callable(getter):
            raise HTTPException(status_code=503, detail="Hafıza hizmeti kullanılamıyor")
        try:
            memory = getter(user_id)
            try:
                memory.delete(memory_id=memory_id)
            except TypeError:
                memory.delete(memory_id)
        except Exception as error:
            raise HTTPException(status_code=502, detail="Hafıza silinemedi") from error


def register_product_workspace_routes(app: Any, session_manager: Any, mem0_manager: Any) -> None:
    """Attach authenticated workspace APIs once per FastAPI application."""
    if getattr(app.state, "product_workspace_routes_registered", False):
        return
    app.state.product_workspace_routes_registered = True
    manager = ProjectManager(session_manager)
    router = APIRouter(tags=["lumina-workspace"])

    def identity(request: Request) -> tuple[str, str | None]:
        authorization = request.headers.get("authorization", "")
        token = authorization.removeprefix("Bearer ").strip() if authorization.startswith("Bearer ") else ""
        resolver = getattr(session_manager, "user_id_from_token", None)
        user_id = resolver(token) if callable(resolver) else None
        if not user_id:
            if os.getenv("LUMINA_HYBRID_MODE", "false").lower() in {"1", "true", "yes"}:
                raise HTTPException(status_code=401, detail="Projeler için giriş yapmanız gerekiyor")
            return "default_user", None
        return user_id, token

    @router.get("/api/projects")
    async def list_projects(request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"projects": manager.list_projects(user_id, token)}

    @router.post("/api/projects")
    async def create_project(payload: ProjectCreateRequest, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"project": manager.create_project(payload, user_id, token)}

    @router.get("/api/projects/{project_id}")
    async def get_project(project_id: str, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        project = manager.get_project(project_id, user_id, token)
        return {"project": project, "sessions": manager.list_project_sessions(project_id, user_id, token), "artifacts": manager.list_artifacts(project_id, user_id, token)}

    @router.patch("/api/projects/{project_id}")
    async def update_project(project_id: str, payload: ProjectUpdateRequest, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"project": manager.update_project(project_id, payload, user_id, token)}

    @router.delete("/api/projects/{project_id}")
    async def delete_project(project_id: str, request: Request) -> dict[str, str]:
        user_id, token = identity(request)
        manager.delete_project(project_id, user_id, token)
        return {"status": "deleted"}

    @router.post("/api/projects/{project_id}/sessions")
    async def link_project_session(project_id: str, payload: ProjectSessionRequest, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"link": manager.link_session(project_id, payload.session_id, user_id, token)}

    @router.get("/api/projects/{project_id}/artifacts")
    async def list_project_artifacts(project_id: str, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"artifacts": manager.list_artifacts(project_id, user_id, token)}

    @router.post("/api/projects/{project_id}/artifacts")
    async def create_project_artifact(project_id: str, payload: ArtifactCreateRequest, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"artifact": manager.create_artifact(project_id, payload, user_id, token)}

    @router.get("/api/workspace/memory-settings")
    async def get_workspace_settings(request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"settings": manager.get_settings(user_id, token)}

    @router.put("/api/workspace/memory-settings")
    async def update_workspace_settings(payload: WorkspaceSettingsRequest, request: Request) -> dict[str, Any]:
        user_id, token = identity(request)
        return {"settings": manager.update_settings(payload, user_id, token)}

    @router.get("/api/workspace/memories")
    async def list_workspace_memories(request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        return {"memories": manager.list_memories(mem0_manager, user_id)}

    @router.delete("/api/workspace/memories/{memory_id}")
    async def delete_workspace_memory(memory_id: str, request: Request) -> dict[str, str]:
        user_id, _ = identity(request)
        manager.delete_memory(mem0_manager, memory_id, user_id)
        return {"status": "deleted"}

    app.include_router(router)
