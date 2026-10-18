"""Luminauto (autonomous agent) HTTP routes.

Attached to the FastAPI app via :func:`register_agent_routes`. Mirrors the
identity pattern used by ``product_workspace`` (JWT ``sub`` -> ``default_user``
fallback unless ``LUMINA_HYBRID_MODE`` forces authentication).
"""

from __future__ import annotations

import json
import os
from typing import Any, List, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from llm_manager.agents.runtime import AgentRuntime, RunStore
from llm_manager.agents.settings import AgentSettingsStore
from llm_manager.agents.tools.registry import default_registry


class AgentRunRequest(BaseModel):
    messages: List[dict] = Field(default_factory=list, max_length=50)
    goal: str = ""
    model_name: str
    session_id: Optional[str] = ""
    max_steps: Optional[int] = Field(default=None, ge=1, le=25)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=2.0)
    system_prompt: Optional[str] = None


class AgentSettingsRequest(BaseModel):
    auto_approve: Optional[bool] = None
    disabled_tools: Optional[List[str]] = None
    max_steps: Optional[int] = Field(default=None, ge=1, le=25)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=2.0)


def register_agent_routes(app: Any, session_manager: Any, router_engine: Any) -> None:
    """Attach Luminauto routes once per FastAPI application."""
    if getattr(app.state, "luminauto_routes_registered", False):
        return
    app.state.luminauto_routes_registered = True

    tools = default_registry()
    settings_store = AgentSettingsStore.get_instance()
    run_store = RunStore.get_instance()
    runtime = AgentRuntime(router_engine, tools, settings_store, run_store)
    api = APIRouter(tags=["luminauto"])

    def identity(request: Request) -> tuple[str, Optional[str]]:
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

    @api.get("/api/agent/runs")
    async def list_runs(request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        runs = run_store.list_for_user(user_id)
        return {"runs": [{k: v for k, v in run.items() if k != "steps"} for run in runs]}

    @api.get("/api/agent/runs/{run_id}")
    async def get_run(run_id: str, request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        run = run_store.get(run_id)
        if not run or (run.get("user_id") != user_id and not user_id.startswith("guest_")):
            raise HTTPException(status_code=404, detail="Çalışma bulunamadı")
        return {"run": run}

    @api.post("/api/agent/run")
    async def run_agent(payload: AgentRunRequest, request: Request) -> dict[str, Any]:
        user_id, _ = identity(request)
        goal = payload.goal or _last_user_text(payload.messages)
        if not goal.strip():
            raise HTTPException(status_code=400, detail="Hedef (goal) boş olamaz")
        events: List[dict] = []
        async for event in runtime.run_stream(
            messages=payload.messages,
            goal=goal,
            model_name=payload.model_name,
            user_id=user_id,
            max_steps=payload.max_steps,
            temperature=payload.temperature,
            system_prompt=payload.system_prompt,
            session_id=payload.session_id,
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
        user_id, _ = identity(request)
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


def _last_user_text(messages: List[dict]) -> str:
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
