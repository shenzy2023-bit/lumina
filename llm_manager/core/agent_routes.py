"""Luminauto (autonomous agent) HTTP routes.

Attached to the FastAPI app via :func:`register_agent_routes`. Mirrors the
identity pattern used by ``product_workspace`` (JWT ``sub`` -> ``default_user``
fallback unless ``LUMINA_HYBRID_MODE`` forces authentication).
"""

from __future__ import annotations

import json
import os
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from llm_manager.agents.approvals import get_approval_broker
from llm_manager.agents.repository import get_run_repository
from llm_manager.agents.runtime import AgentRuntime
from llm_manager.agents.settings import AgentSettingsStore
from llm_manager.agents.tools.registry import default_registry


class AgentRunRequest(BaseModel):
    messages: list[dict] = Field(default_factory=list, max_length=50)
    goal: str = ""
    model_name: str
    session_id: str | None = ""
    max_steps: int | None = Field(default=None, ge=1, le=25)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    system_prompt: str | None = None


class AgentSettingsRequest(BaseModel):
    auto_approve: bool | None = None
    disabled_tools: list[str] | None = None
    max_steps: int | None = Field(default=None, ge=1, le=25)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    approval_timeout: int | None = Field(default=None, ge=5, le=3600)


class AgentDecisionRequest(BaseModel):
    call_id: str
    approved: bool


def register_agent_routes(app: Any, session_manager: Any, router_engine: Any) -> None:
    """Attach Luminauto routes once per FastAPI application."""
    if getattr(app.state, "luminauto_routes_registered", False):
        return
    app.state.luminauto_routes_registered = True

    tools = default_registry()
    settings_store = AgentSettingsStore.get_instance()
    approvals = get_approval_broker()
    repository = get_run_repository(session_manager)
    runtime = AgentRuntime(router_engine, tools, settings_store, repository=repository, approvals=approvals)
    api = APIRouter(tags=["luminauto"])

    def identity(request: Request) -> tuple[str, str | None]:
        authorization = request.headers.get("authorization", "")
        token = authorization.removeprefix("Bearer ").strip() if authorization.startswith("Bearer ") else ""
        resolver = getattr(session_manager, "user_id_from_token", None)
        user_id = resolver(token) if callable(resolver) else None
        if not user_id:
            if os.getenv("LUMINA_HYBRID_MODE", "false").lower() in {"1", "true", "yes"}:
                raise HTTPException(status_code=401, detail="Luminauto için giriş yapmanız gerekiyor")
            return "default_user", token
        return user_id, token

    @api.get("/api/agent/tools")
    async def list_tools() -> dict[str, Any]:
        return {"tools": tools.list_schemas()}

    @api.get("/api/agent/settings")
    async def get_settings(request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        return {"settings": settings_store.get(user_id)}

    @api.put("/api/agent/settings")
    async def update_settings(payload: AgentSettingsRequest, request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        patch = payload.model_dump(exclude_none=True)
        return {"settings": settings_store.update(user_id, patch)}

    @api.post("/api/agent/runs/{run_id}/decision")
    async def decide_run(run_id: str, payload: AgentDecisionRequest, request: Request) -> dict[str, Any]:
        identity(request)
        approvals.resolve(run_id, payload.call_id, payload.approved)
        return {"ok": True}

    @api.post("/api/agent/runs/{run_id}/cancel")
    async def cancel_run(run_id: str, request: Request) -> dict[str, Any]:
        identity(request)
        approvals.cancel(run_id)
        return {"ok": True, "cancelled": True}

    @api.get("/api/agent/runs")
    async def list_runs(request: Request) -> dict[str, Any]:
        user_id, access_token = identity(request)
        return {"runs": repository.list_for_user(user_id, limit=20, access_token=access_token)}

    @api.get("/api/agent/runs/{run_id}")
    async def get_run(run_id: str, request: Request) -> dict[str, Any]:
        _user_id, access_token = identity(request)
        run = repository.get(run_id, access_token=access_token)
        if not run:
            raise HTTPException(status_code=404, detail="Çalışma bulunamadı")
        return {"run": run}

    @api.post("/api/agent/run")
    async def run_agent(payload: AgentRunRequest, request: Request) -> dict[str, Any]:
        user_id, access_token = identity(request)
        goal = payload.goal or _last_user_text(payload.messages)
        if not goal.strip():
            raise HTTPException(status_code=400, detail="Hedef (goal) boş olamaz")
        events: list[dict] = []
        async for event in runtime.run_stream(
            messages=payload.messages,
            goal=goal,
            model_name=payload.model_name,
            user_id=user_id,
            max_steps=payload.max_steps,
            temperature=payload.temperature,
            system_prompt=payload.system_prompt,
            session_id=payload.session_id,
            access_token=access_token,
        ):
            events.append(event)
        final = events[-1] if events else {}
        return {
            "run_id": final.get("run_id"),
            "status": final.get("status"),
            "response": final.get("answer", ""),
            "steps": final.get("steps", []),
            "tool_calls": final.get("tool_calls", []),
        }

    @api.post("/api/agent/run/stream")
    async def run_agent_stream(payload: AgentRunRequest, request: Request) -> StreamingResponse:
        user_id, access_token = identity(request)
        goal = payload.goal or _last_user_text(payload.messages)
        if not goal.strip():
            raise HTTPException(status_code=400, detail="Hedef (goal) boş olamaz")

        async def event_generator():
            async for event in runtime.run_stream(
                messages=payload.messages,
                goal=goal,
                model_name=payload.model_name,
                user_id=user_id,
                max_steps=payload.max_steps,
                temperature=payload.temperature,
                system_prompt=payload.system_prompt,
                session_id=payload.session_id,
                access_token=access_token,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
                "Connection": "keep-alive",
            },
        )

    app.include_router(api)


def _last_user_text(messages: list[dict]) -> str:
    for message in reversed(messages or []):
        if message.get("role") == "user":
            content = message.get("content", "")
            if isinstance(content, str):
                return content
            if isinstance(content, list):
                return " ".join(
                    part.get("text", "") for part in content if isinstance(part, dict) and part.get("type") == "text"
                )
    return ""
