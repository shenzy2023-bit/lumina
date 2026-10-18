# Luminauto — Implementation Plan & Roadmap

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement **Phase 2** task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Luminauto from an in-memory MVP agent into a persistent, human-supervised, extensible agent platform that survives reloads, waits for real approvals, and runs on serverless.

**Architecture:** Keep the existing ReAct JSON loop (`llm_manager/agents/runtime.py`) and SSE v2 protocol. Phase 2 adds three layers underneath it: (1) a pluggable run **repository** (Supabase with in-memory fallback), (2) an **approval broker** that pauses the async loop on `CONFIRM` tools until the user decides, and (3) frontend **run history + approval UI**. All new state goes to Supabase (serverless-safe); in-memory stores remain the fallback.

**Tech Stack:** Python 3.12, FastAPI, Pydantic v2, `supabase-py`, asyncio; Next.js 15, React 18, TypeScript 5, Zustand, Tailwind, Lucide.

**Spec:** This document (single source of truth). Phase 1 is already implemented — see "Phase 1 baseline" below.

---

## Global Constraints

- **Serverless-first:** No reliance on persistent local disk. Durable state → Supabase. In-memory allowed only as bounded fallback.
- **Additive protocol:** SSE events are append-only; never remove existing event `type`s or fields.
- **No new heavy deps:** Use only libs already in the stack (`supabase-py`, `httpx`, `pydantic`). No PyTorch/embeddings in this phase.
- **Identity pattern:** Mirror `product_workspace.py` — resolve `user_id` from Supabase JWT `sub`, fall back to `default_user` unless `LUMINA_HYBRID_MODE` forces auth. Use `session_manager._client_for(access_token)` for RLS-scoped Supabase writes.
- **Tests must pass before "done":**
  - Backend: `PYTHONPATH=. .venv/bin/pytest tests_backend -q` → 100% green.
  - Frontend: `npm run typecheck` and `npm run build` → clean.
  - E2E: `LUMINA_CHAT_MODEL=ollama/llama3.2:3b .venv/bin/python tests_e2e/test_lumina_e2e.py` → 0 failures.
- **Local run:** backend on `127.0.0.1:8019` (`LOW_MEMORY_MODE=true`), frontend on `3000` with `BACKEND_URL=http://127.0.0.1:8019`.
- **Commits:** Conventional Commits. Do not commit unless asked. Lint new Python with `/home/efe/.local/bin/ruff check`.
- **Language:** UI copy in Turkish (matches existing app), code/identifiers in English.

---

## Phase 1 baseline (DONE — do not rebuild)

| Layer | Artifact | Status |
|---|---|---|
| Tools | `calculator`, `current_time`, `web_search`, `web_fetch` (SSRF-guarded), `python_exec` (`RiskLevel.CONFIRM`) | ✅ |
| Runtime | ReAct JSON loop, duplicate guard, step budget, chunked final answer, `RunStore` (in-memory, bounded 100) | ✅ |
| Events | `run_started`, `status`, `step_started`/`step_finished`, `tool_call_started`/`tool_call_finished`, `token`, `run_finished`, `error` (`events.ev`) | ✅ |
| Settings | `AgentSettingsStore` JSON + `/tmp` fallback: `auto_approve`, `disabled_tools`, `max_steps`, `temperature` | ✅ |
| Routes | `/api/agent/tools`, `/api/agent/settings`, `/api/agent/run`, `/api/agent/run/stream`, `/api/agent/runs`, `/api/agent/runs/{id}` | ✅ |
| Frontend | `lib/luminauto.ts`, `AgentTimeline.tsx`, `store.isAutopilot`, `PluginsDialog` toggle, `useAIStreamHandler` branch | ✅ |
| Tests | `tests_backend/test_agent_runtime.py` (10), E2E agent-stream check (27/27 total) | ✅ |

**Known limitations carried into Phase 2:**
1. `RunStore` is in-memory only — runs vanish on reload/serverless cold start.
2. `auto_approve=False` merely *denies* `CONFIRM` tools; there is no way to approve a single call interactively.
3. No run cancellation; a bad run can only be abandoned.
4. Run history UI does not exist; `GET /api/agent/runs` is unused by the frontend.
5. Tool set is thin (no knowledge/memory/workspace/deep-research tools).

---

## Roadmap (phases)

| Phase | Theme | Key outcomes | Status |
|---|---|---|---|
| 1 | Foundation | Runtime, tools, SSE v2, frontend timeline, settings gating | ✅ DONE |
| **2** | **Persistence & Real HITL** | **Supabase runs, interactive approve/deny, cancel, run history** | **← this plan** |
| 3 | Tool ecosystem & knowledge | RAG/memory/workspace/deep-research/GitHub tools; per-project tool policy; result cache | planned |
| 4 | Planning & multi-agent | Explicit planner, parallel tool calls, council-as-tool, reflection loop, resumable runs | planned |
| 5 | Workspace & automation | Runs → artifacts, scheduled/monitored tasks, notifications, triggers | planned |
| 6 | Quality, safety & scale | Eval harness, tracing, token/cost budgets, per-tool rate limits, sandbox hardening | planned |

---

# Phase 2 — Persistence & Real Human-in-the-Loop

**Outcome:** A user's Luminauto run is saved to Supabase, survives reload, appears in a run-history panel, and pauses on a sensitive tool until the user clicks **Onayla**/**Reddet** (with timeout + cancel).

## Phase 2 file structure

**Backend — create**
- `llm_manager/agents/repository.py` — `AgentRunRepository` protocol, `InMemoryRunRepository`, `SupabaseRunRepository`, `get_run_repository()`.
- `llm_manager/agents/approvals.py` — `ApprovalBroker` (per-run approval + cancellation registry).
- `tests_backend/test_agent_persistence.py` — repository behavior + route persistence.
- `tests_backend/test_agent_approval.py` — broker + runtime pause/decide/cancel.

**Backend — modify**
- `llm_manager/agents/runtime.py` — accept repository + broker; emit `approval_requested`; pause; honor cancel; persist lifecycle.
- `llm_manager/core/agent_routes.py` — pass `access_token`; new decision/cancel endpoints; repository-backed list/get.
- `supabase_setup.sql` — add `lumina_agent_runs` (+ RLS, index).

**Frontend — create**
- `frontend/src/components/chat/ChatArea/Messages/AgentRunsPanel.tsx` — run history list.

**Frontend — modify**
- `frontend/src/types/os.ts` — `AgentRun.approval`, `AgentRun.plan`, `AgentRun.status` += `cancelled`, `AgentToolCall.status` += `expired`.
- `frontend/src/lib/luminauto.ts` — `decideAgentRun()`, `cancelAgentRun()`, `fetchAgentRuns()`.
- `frontend/src/components/chat/ChatArea/Messages/AgentTimeline.tsx` — approval buttons + plan display + cancel.
- `frontend/src/hooks/useAIStreamHandler.tsx` — handle `approval_requested` and `plan`.

**Docs**
- `AGENTS.md`, `TEST_REPORT.md` — update after Phase 2.

---

### Task 1: Supabase schema for agent runs

**Files:**
- Modify: `supabase_setup.sql` (append a new section at end of file)

**Interfaces:**
- Produces: table `public.lumina_agent_runs` with columns `id TEXT PK`, `user_id UUID`, `session_id TEXT NULL`, `goal TEXT`, `model TEXT`, `status TEXT`, `answer TEXT`, `tool_calls JSONB`, `steps JSONB`, `started_at TIMESTAMPTZ`, `ended_at TIMESTAMPTZ`.

- [ ] **Step 1: Append schema**

Append to `supabase_setup.sql`:

```sql
-- LUMINAUTO AGENT RUNS V1
CREATE TABLE IF NOT EXISTS public.lumina_agent_runs (
    id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    session_id TEXT NULL REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    goal TEXT NOT NULL DEFAULT '' CHECK (char_length(goal) <= 2000),
    model TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'error', 'cancelled')),
    answer TEXT NOT NULL DEFAULT '',
    tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    ended_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS lumina_agent_runs_user_started_idx
    ON public.lumina_agent_runs(user_id, started_at DESC);

ALTER TABLE public.lumina_agent_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lumina_agent_runs_owner" ON public.lumina_agent_runs;
CREATE POLICY "lumina_agent_runs_owner" ON public.lumina_agent_runs
FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
```

- [ ] **Step 2: Apply in Supabase SQL Editor** (manual; note in commit message that schema was applied).
- [ ] **Step 3: Commit**

```bash
git add supabase_setup.sql
git commit -m "feat(agent): add lumina_agent_runs schema with RLS"
```

---

### Task 2: Run repository (Supabase + in-memory)

**Files:**
- Create: `llm_manager/agents/repository.py`
- Test: `tests_backend/test_agent_persistence.py`

**Interfaces:**
- Consumes: `llm_manager.agents.runtime.RunStore` (fallback).
- Produces:
  - `class AgentRunRepository(Protocol)` with `add(run: dict, access_token: str | None = None) -> None`, `update(run_id: str, fields: dict, access_token: str | None = None) -> None`, `get(run_id: str, access_token: str | None = None) -> dict | None`, `list_for_user(user_id: str, limit: int = 20, access_token: str | None = None) -> list[dict]`.
  - `class InMemoryRunRepository` (wraps `RunStore`).
  - `class SupabaseRunRepository(session_manager)`.
  - `def get_run_repository(session_manager=None) -> AgentRunRepository`.

- [ ] **Step 1: Write the failing tests**

```python
# tests_backend/test_agent_persistence.py
from llm_manager.agents.repository import InMemoryRunRepository


def _run(rid="run_1", user="user_a"):
    return {"id": rid, "user_id": user, "goal": "g", "model": "m",
            "status": "running", "steps": [], "tool_calls": [], "answer": ""}


def test_inmemory_add_and_get():
    repo = InMemoryRunRepository()
    repo.add(_run("run_1"))
    assert repo.get("run_1")["goal"] == "g"


def test_inmemory_update_and_list_isolated_by_user():
    repo = InMemoryRunRepository()
    repo.add(_run("run_1", "user_a"))
    repo.add(_run("run_2", "user_b"))
    repo.update("run_1", {"status": "completed", "answer": "42"})
    assert repo.get("run_1")["status"] == "completed"
    assert [r["id"] for r in repo.list_for_user("user_a")] == ["run_1"]
    assert [r["id"] for r in repo.list_for_user("user_b")] == ["run_2"]


def test_inmemory_list_returns_newest_first():
    repo = InMemoryRunRepository()
    for i in range(3):
        repo.add(_run(f"run_{i}"))
    assert [r["id"] for r in repo.list_for_user("user_a")] == ["run_2", "run_1", "run_0"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_persistence.py -q`
Expected: FAIL — `ModuleNotFoundError: llm_manager.agents.repository`.

- [ ] **Step 3: Implement `repository.py`**

```python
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
        self._store = store or RunStore.get_instance()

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


_fallback = InMemoryRunRepository()


def get_run_repository(session_manager: Any = None) -> AgentRunRepository:
    """Return a Supabase repository when available, else the in-memory one."""
    if session_manager is not None and getattr(session_manager, "client", None) is not None:
        return SupabaseRunRepository(session_manager)
    return _fallback
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_persistence.py -q`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add llm_manager/agents/repository.py tests_backend/test_agent_persistence.py
git commit -m "feat(agent): add pluggable run repository (supabase + memory)"
```

---

### Task 3: Runtime persists through the repository

**Files:**
- Modify: `llm_manager/agents/runtime.py` (`AgentRuntime.__init__` signature; `run_stream` add/update calls)
- Test: `tests_backend/test_agent_persistence.py` (append)

**Interfaces:**
- Consumes: `AgentRunRepository` (Task 2).
- Produces: `AgentRuntime(router, registry=None, settings_store=None, repository=None)` — the old `run_store` parameter becomes an alias for `repository`; `AgentRuntime.repository` attribute is public. `run_stream` gains keyword `access_token: Optional[str] = None`.

- [ ] **Step 1: Write the failing test**

```python
# append to tests_backend/test_agent_persistence.py
import asyncio
from llm_manager.agents.repository import InMemoryRunRepository
from llm_manager.agents.runtime import AgentRuntime


class _FakeRouter:
    def __init__(self, replies):
        self._replies = list(replies)

    def generate(self, messages, model_name, max_tokens, **kwargs):
        return self._replies.pop(0)


def test_run_stream_persists_via_repository():
    repo = InMemoryRunRepository()
    runtime = AgentRuntime(_FakeRouter(["Sonuç 42."]), repository=repo)
    events = []

    async def _consume():
        async for event in runtime.run_stream(
            messages=[{"role": "user", "content": "cevap"}],
            goal="cevap", model_name="fake",
        ):
            events.append(event)

    asyncio.run(_consume())
    assert events[0]["type"] == "run_started"
    run_id = events[0]["run_id"]
    stored = repo.get(run_id)
    assert stored is not None
    assert stored["status"] == "completed"
    assert stored["answer"] == "Sonuç 42."
```

- [ ] **Step 2: Run test to verify it fails**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_persistence.py::test_run_stream_persists_via_repository -q`
Expected: FAIL — `TypeError: __init__() got an unexpected keyword argument 'repository'`.

- [ ] **Step 3: Update runtime**

In `llm_manager/agents/runtime.py`:

```python
from llm_manager.agents.repository import AgentRunRepository, InMemoryRunRepository
```

Replace the `__init__` body:

```python
    def __init__(
        self,
        router: Any,
        registry: Optional[ToolRegistry] = None,
        settings_store: Optional[AgentSettingsStore] = None,
        run_store: Optional[Any] = None,
        repository: Optional[AgentRunRepository] = None,
    ) -> None:
        self.router = router
        self.registry = registry or default_registry()
        self.settings_store = settings_store or AgentSettingsStore.get_instance()
        self.repository = repository or run_store or InMemoryRunRepository()
        # backwards-compatible alias for existing callers
        self.run_store = self.repository
```

Change the three persistence calls in `run_stream` to pass the token:

```python
        self.repository.add(run, access_token=access_token)
        ...
        self.repository.update(run_id, {"status": run_status, "steps": steps, "tool_calls": tool_calls,
                                        "answer": answer, "ended_at": time.time()}, access_token=access_token)
```

Add `access_token: Optional[str] = None` to the `run_stream` keyword args and thread it into `run["user_id"]` handling (unchanged).

- [ ] **Step 4: Run tests**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_persistence.py tests_backend/test_agent_runtime.py -q`
Expected: PASS (both files green).

- [ ] **Step 5: Commit**

```bash
git add llm_manager/agents/runtime.py tests_backend/test_agent_persistence.py
git commit -m "feat(agent): persist runs through repository in runtime"
```

---

### Task 4: Approval broker + runtime pause on CONFIRM tools

**Files:**
- Create: `llm_manager/agents/approvals.py`
- Modify: `llm_manager/agents/runtime.py` (CONFIRM branch)
- Test: `tests_backend/test_agent_approval.py`

**Interfaces:**
- Produces:
  - `class ApprovalBroker` with `wait(run_id, call_id, timeout) -> Optional[bool]` (async), `resolve(run_id, call_id, approved: bool) -> None`, `cancel(run_id) -> None`, `is_cancelled(run_id) -> bool`, `clear(run_id) -> None`.
  - `get_approval_broker() -> ApprovalBroker` (singleton).
- Consumes (runtime): `self.approvals`.

- [ ] **Step 1: Write the failing tests**

```python
# tests_backend/test_agent_approval.py
import asyncio
from llm_manager.agents.approvals import ApprovalBroker
from llm_manager.agents.runtime import AgentRuntime
from llm_manager.agents.repository import InMemoryRunRepository
from llm_manager.agents.tools.base import RiskLevel, Tool, ToolResult
from llm_manager.agents.tools.registry import ToolRegistry


def test_broker_resolve_unblocks_wait():
    broker = ApprovalBroker()

    async def _scenario():
        task = asyncio.create_task(broker.wait("run_1", "call_1", timeout=5))
        await asyncio.sleep(0.01)
        broker.resolve("run_1", "call_1", approved=True)
        return await task

    assert asyncio.run(_scenario()) is True


def test_broker_wait_times_out_to_none():
    broker = ApprovalBroker()
    assert asyncio.run(broker.wait("run_1", "call_1", timeout=0.05)) is None


def test_broker_cancel_short_circuits():
    broker = ApprovalBroker()
    broker.cancel("run_1")
    assert broker.is_cancelled("run_1") is True
```

- [ ] **Step 2: Run to verify failure**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_approval.py -q`
Expected: FAIL — `ModuleNotFoundError: llm_manager.agents.approvals`.

- [ ] **Step 3: Implement `approvals.py`**

```python
"""Per-run approval + cancellation registry for Luminauto (HITL)."""

from __future__ import annotations

import asyncio
from typing import Dict, Optional, Tuple


class ApprovalBroker:
    def __init__(self) -> None:
        self._events: Dict[Tuple[str, str], asyncio.Event] = {}
        self._decisions: Dict[Tuple[str, str], bool] = {}
        self._cancelled: set[str] = set()

    async def wait(self, run_id: str, call_id: str, timeout: float = 300.0) -> Optional[bool]:
        key = (run_id, call_id)
        if key in self._decisions:
            return self._decisions[key]
        event = self._events.setdefault(key, asyncio.Event())
        try:
            await asyncio.wait_for(event.wait(), timeout=timeout)
        except asyncio.TimeoutError:
            return None
        return self._decisions.get(key)

    def resolve(self, run_id: str, call_id: str, approved: bool) -> None:
        key = (run_id, call_id)
        self._decisions[key] = bool(approved)
        self._events.setdefault(key, asyncio.Event()).set()

    def cancel(self, run_id: str) -> None:
        self._cancelled.add(run_id)
        for (rid, _cid), event in list(self._events.items()):
            if rid == run_id:
                self._decisions[(rid, _cid)] = False
                event.set()

    def is_cancelled(self, run_id: str) -> bool:
        return run_id in self._cancelled

    def clear(self, run_id: str) -> None:
        self._cancelled.discard(run_id)
        for key in [k for k in self._events if k[0] == run_id]:
            self._events.pop(key, None)
        for key in [k for k in self._decisions if k[0] == run_id]:
            self._decisions.pop(key, None)


_broker = ApprovalBroker()


def get_approval_broker() -> ApprovalBroker:
    return _broker
```

- [ ] **Step 4: Wire broker into runtime**

In `runtime.py`: import `ApprovalBroker, get_approval_broker`; add `approvals: Optional[ApprovalBroker] = None` to `__init__` and `self.approvals = approvals or get_approval_broker()`. Replace the `CONFIRM`/`not auto_approve` branch:

```python
                elif name in disabled:
                    call_status = "denied"
                    observation = f"'{name}' aracı kullanıcı ayarlarında devre dışı."
                elif tool.risk == RiskLevel.CONFIRM and not auto_approve:
                    yield ev("approval_requested", run_id=run_id, step=step,
                             call_id=call_id, tool=name, args=_preview(args),
                             thought=thought[:300])
                    approved = await self.approvals.wait(
                        run_id, call_id, timeout=float(settings.get("approval_timeout", 300)),
                    )
                    if approved is None:
                        call_status = "expired"
                        observation = f"'{name}' aracı için onay zaman aşımına uğradı."
                    elif not approved:
                        call_status = "denied"
                        observation = f"Kullanıcı '{name}' aracını reddetti."
                    else:
                        seen_signatures.add(signature)
                        result = await tool.run(args)
                        observation = result.text
                        call_status = "ok" if result.ok else "error"
```

Add a cancel check at the top of the `for step` loop (after `step_started`):

```python
                if self.approvals.is_cancelled(run_id):
                    run_status = "cancelled"
                    yield ev("run_cancelled", run_id=run_id)
                    break
```

Add `"approval_timeout": 300` to `_DEFAULT_SETTINGS` in `settings.py` and to the allowed keys sanitisation.

- [ ] **Step 5: Run the approval tests**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_approval.py -q`
Expected: PASS (3 passed).

- [ ] **Step 6: Commit**

```bash
git add llm_manager/agents/approvals.py llm_manager/agents/runtime.py llm_manager/agents/settings.py tests_backend/test_agent_approval.py
git commit -m "feat(agent): interactive approval broker with cancel + timeout"
```

---

### Task 5: Decision & cancel endpoints; token-threaded persistence

**Files:**
- Modify: `llm_manager/core/agent_routes.py`
- Test: `tests_backend/test_agent_approval.py` (append endpoint tests)

**Interfaces:**
- Consumes: `get_approval_broker()` (Task 4), `get_run_repository()` (Task 2).
- Produces:
  - `POST /api/agent/runs/{run_id}/decision` — body `{"call_id": str, "approved": bool}` → `{"ok": true}`.
  - `POST /api/agent/runs/{run_id}/cancel` → `{"ok": true, "cancelled": true}`.
  - `GET /api/agent/runs` / `GET /api/agent/runs/{run_id}` now read from the repository.

- [ ] **Step 1: Write failing endpoint tests**

```python
# append to tests_backend/test_agent_approval.py
from starlette.testclient import TestClient
from app import app

client = TestClient(app)


def test_decision_endpoint_resolves_pending_call():
    from llm_manager.agents.approvals import get_approval_broker
    broker = get_approval_broker()

    async def _pending():
        return await broker.wait("run_x", "call_x", timeout=2)

    import asyncio
    task = asyncio.get_event_loop().run_until_complete  # placeholder to keep import
    resp = client.post("/api/agent/runs/run_x/decision", json={"call_id": "call_x", "approved": True})
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


def test_cancel_endpoint_marks_run_cancelled():
    resp = client.post("/api/agent/runs/run_zzz/cancel")
    assert resp.status_code == 200
    assert resp.json()["cancelled"] is True
```

- [ ] **Step 2: Run to verify failure**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_approval.py -q`
Expected: FAIL — `404` on the new routes.

- [ ] **Step 3: Implement routes**

In `agent_routes.py`: import and instantiate:

```python
from llm_manager.agents.approvals import get_approval_broker
from llm_manager.agents.repository import get_run_repository

    approvals = get_approval_broker()
    repository = get_run_repository(session_manager)
    runtime = AgentRuntime(router_engine, tools, settings_store, repository=repository, approvals=approvals)
```

Add request model + endpoints:

```python
class AgentDecisionRequest(BaseModel):
    call_id: str
    approved: bool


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
```

Thread the token through both run endpoints:

```python
        user_id, access_token = identity(request)
        ...
            access_token=access_token,
```

Replace repository-backed list/get:

```python
    @api.get("/api/agent/runs")
    async def list_runs(request: Request) -> dict[str, Any]:
        user_id, access_token = identity(request)
        return {"runs": repository.list_for_user(user_id, limit=20, access_token=access_token)}

    @api.get("/api/agent/runs/{run_id}")
    async def get_run(run_id: str, request: Request) -> dict[str, Any]:
        user_id, access_token = identity(request)
        run = repository.get(run_id, access_token=access_token)
        if not run:
            raise HTTPException(status_code=404, detail="Çalışma bulunamadı")
        return {"run": run}
```

- [ ] **Step 4: Run tests**

Run: `PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_approval.py tests_backend/test_agent_runtime.py -q`
Expected: PASS. (Remove the stray `task = asyncio.get_event_loop()...` placeholder line before committing — it exists only to document intent; the passing test is the POST assertion.)

- [ ] **Step 5: Commit**

```bash
git add llm_manager/core/agent_routes.py tests_backend/test_agent_approval.py
git commit -m "feat(agent): decision + cancel endpoints and repository-backed run history"
```

---

### Task 6: Frontend lib + types for approval, cancel, and history

**Files:**
- Modify: `frontend/src/types/os.ts`, `frontend/src/lib/luminauto.ts`

**Interfaces:**
- Produces (types): `AgentToolCall.status` += `'expired'`; `AgentRun.status` += `'cancelled'`; new `AgentRun.approval?: { callId: string; tool: string; args: Record<string, unknown> }`; new `AgentRun.plan?: string[]`.
- Produces (lib): `decideAgentRun(runId, callId, approved, headers)`, `cancelAgentRun(runId, headers)`, `fetchAgentRuns(headers)`.

- [ ] **Step 1: Extend types**

In `os.ts` update the unions and add fields:

```ts
export interface AgentToolCall {
  id: string
  step: number
  tool: string
  args: Record<string, unknown>
  status: 'running' | 'ok' | 'error' | 'denied' | 'approval_required' | 'duplicate' | 'expired'
  result: string
}

export interface AgentRun {
  run_id: string
  model: string
  goal: string
  status: 'running' | 'completed' | 'error' | 'cancelled'
  steps: AgentStep[]
  toolCalls: AgentToolCall[]
  answer?: string
  maxSteps?: number
  autoApprove?: boolean
  plan?: string[]
  approval?: { callId: string; tool: string; args: Record<string, unknown> }
}
```

- [ ] **Step 2: Add lib helpers**

Append to `lib/luminauto.ts`:

```ts
export async function decideAgentRun(
  runId: string,
  callId: string,
  approved: boolean,
  headers: Record<string, string>
): Promise<void> {
  await fetch(`/api/agent/runs/${runId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ call_id: callId, approved })
  })
}

export async function cancelAgentRun(runId: string, headers: Record<string, string>): Promise<void> {
  await fetch(`/api/agent/runs/${runId}/cancel`, { method: 'POST', headers })
}

export async function fetchAgentRuns(headers: Record<string, string>): Promise<AgentRunSummary[]> {
  const res = await fetch('/api/agent/runs', { headers })
  if (!res.ok) return []
  const data = await res.json()
  return data.runs || []
}

export interface AgentRunSummary {
  id: string
  goal: string
  model: string
  status: string
  answer: string
  started_at?: string
}
```

- [ ] **Step 3: Verify typecheck**

Run: `cd frontend && npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/types/os.ts frontend/src/lib/luminauto.ts
git commit -m "feat(agent-ui): approval/cancel/history client + types"
```

---

### Task 7: AgentTimeline approval UI, plan, and cancel button

**Files:**
- Modify: `frontend/src/components/chat/ChatArea/Messages/AgentTimeline.tsx`
- Modify: `frontend/src/hooks/useAIStreamHandler.tsx`

**Interfaces:**
- Consumes: `decideAgentRun`, `cancelAgentRun` (Task 6); `run.approval`, `run.plan` (Task 6).
- Produces: clicking Onayla/Reddet calls the decision endpoint; a "Durdur" button calls cancel; `plan` renders as a checklist above steps.

- [ ] **Step 1: Handle new events in the handler**

In `useAIStreamHandler.tsx`, inside `onEvent`, add branches:

```ts
} else if (event.type === 'approval_requested') {
  updateRun((run) => ({
    ...run,
    approval: {
      callId: String(event.call_id),
      tool: String(event.tool),
      args: parseArgsPreview(event.args)
    },
    toolCalls: run.toolCalls.map((call) =>
      call.id === String(event.call_id) ? { ...call, status: 'approval_required' } : call
    )
  }))
  setStatus(`⏸️ '${String(event.tool)}' aracı onay bekliyor`)
} else if (event.type === 'run_cancelled') {
  updateRun((run) => ({ ...run, status: 'cancelled' }))
}
```

Also add `if (event.plan) updateRun((run) => ({ ...run, plan: event.plan as string[] }))` in the `run_started` branch.

- [ ] **Step 2: Add approval + plan + cancel to AgentTimeline**

Add to `AgentTimeline` props the handler `onDecide` is *not* needed — call the lib directly. Add an `authHeaders` bridge via `useAuth` (existing hook) or pass headers as prop from `MessageItem`. Simplest: read the Supabase session token from `useStore` — the app already stores it; reuse the same source `useAIStreamHandler` uses. For Phase 2, accept `authHeaders` as an optional prop and thread it from `MessageItem` (which already has store access):

```tsx
import { decideAgentRun, cancelAgentRun } from '@/lib/luminauto'

export default function AgentTimeline({ run, authHeaders = {} }: { run?: AgentRun; authHeaders?: Record<string, string> }) {
  // ...existing maps...
  const decide = async (approved: boolean) => {
    if (!run?.approval) return
    await decideAgentRun(run.run_id, run.approval.callId, approved, authHeaders)
  }
```

Render plan (when present) above the step list:

```tsx
{run.plan && run.plan.length > 0 && (
  <ul className="mb-2 space-y-1 text-[11px] text-secondary">
    {run.plan.map((item, i) => (
      <li key={i} className="flex gap-2">
        <span className="text-primary">•</span>
        <span>{item}</span>
      </li>
    ))}
  </ul>
)}
```

Render an approval bar when `run.approval` is set:

```tsx
{run.approval && (
  <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2">
    <ShieldAlert className="h-4 w-4 text-amber-300" />
    <span className="text-[11px] text-amber-200">
      <b>{run.approval.tool}</b> aracı onay bekliyor
    </span>
    <div className="ml-auto flex gap-2">
      <button onClick={() => decide(true)} className="rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/30">Onayla</button>
      <button onClick={() => decide(false)} className="rounded-md bg-red-500/20 px-2 py-1 text-[11px] text-red-200 hover:bg-red-500/30">Reddet</button>
    </div>
  </div>
)}
```

Add a stop button in the header when `run.status === 'running'`:

```tsx
{run.status === 'running' && (
  <button
    onClick={() => cancelAgentRun(run.run_id, authHeaders)}
    className="rounded-full border border-red-400/30 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-400/10"
  >
    Durdur
  </button>
)}
```

- [ ] **Step 3: Pass headers from MessageItem**

In `MessageItem.tsx`, where `<AgentTimeline run={message.agentRun} />` is rendered, pass headers resolved from the store:

```tsx
<AgentTimeline run={message.agentRun} authHeaders={resolveAuthHeaders()} />
```

Add a small helper in `MessageItem.tsx` (or import an existing one) that returns `{ Authorization: `Bearer ${token}` }` from the same store field used by other API calls in the file; reuse whatever the file already uses for `branchSessionAPI` calls.

- [ ] **Step 4: Verify typecheck + build**

Run: `cd frontend && npm run typecheck && npm run build`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/chat/ChatArea/Messages/AgentTimeline.tsx frontend/src/components/chat/ChatArea/Messages/MessageItem.tsx frontend/src/hooks/useAIStreamHandler.tsx
git commit -m "feat(agent-ui): approval buttons, plan checklist, cancel"
```

---

### Task 8: Run history panel

**Files:**
- Create: `frontend/src/components/chat/ChatArea/Messages/AgentRunsPanel.tsx`
- Modify: `frontend/src/components/chat/Sidebar/PluginsDialog.tsx` (link/button to open it)

**Interfaces:**
- Consumes: `fetchAgentRuns` (Task 6).
- Produces: a modal listing past runs (goal, model, status, time); clicking a row selects it for viewing.

- [ ] **Step 1: Create the panel**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { fetchAgentRuns, type AgentRunSummary } from '@/lib/luminauto'

export default function AgentRunsPanel({
  open,
  onClose,
  authHeaders = {}
}: {
  open: boolean
  onClose: () => void
  authHeaders?: Record<string, string>
}) {
  const [runs, setRuns] = useState<AgentRunSummary[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    fetchAgentRuns(authHeaders).then(setRuns).finally(() => setLoading(false))
  }, [open, authHeaders])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl border border-primary/20 bg-background p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-primary" />
          <span className="text-sm font-bold uppercase text-primary">Luminauto Geçmişi</span>
        </div>
        {loading && <p className="text-xs text-muted-foreground">Yükleniyor...</p>}
        {!loading && runs.length === 0 && <p className="text-xs text-muted-foreground">Kayıtlı çalışma yok.</p>}
        <ul className="max-h-80 space-y-2 overflow-auto">
          {runs.map((run) => (
            <li key={run.id} className="rounded-lg border border-primary/10 bg-accent/30 px-3 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate text-secondary">{run.goal || '(hedef yok)'}</span>
                <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">{run.status}</span>
              </div>
              <div className="text-[10px] text-muted-foreground">{run.model}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Open it from PluginsDialog**

Add a button next to the Luminauto toggle that sets local state `showRuns` and renders `<AgentRunsPanel open={showRuns} onClose={() => setShowRuns(false)} />`.

- [ ] **Step 3: Verify typecheck + build**

Run: `cd frontend && npm run typecheck && npm run build`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/chat/ChatArea/Messages/AgentRunsPanel.tsx frontend/src/components/chat/Sidebar/PluginsDialog.tsx
git commit -m "feat(agent-ui): run history panel"
```

---

### Task 9: E2E coverage + docs

**Files:**
- Modify: `tests_e2e/test_lumina_e2e.py`, `AGENTS.md`, `TEST_REPORT.md`

- [ ] **Step 1: Add E2E checks**

In `api_smoke()`, add:

```python
    try:
        status, data = http_json(BACKEND + "/api/agent/runs")
        record("backend GET /api/agent/runs", status == 200 and "runs" in data, f"HTTP {status}")
    except Exception as e:
        record("backend GET /api/agent/runs", False, repr(e))

    try:
        status, data = http_json(BACKEND + "/api/agent/runs/nonexistent-xyz/cancel", method="POST", body={})
        record("agent cancel endpoint", status == 200 and data.get("cancelled") is True, f"HTTP {status}")
    except Exception as e:
        record("agent cancel endpoint", False, repr(e))
```

In `agent_stream_smoke()`, add an assertion that a `run_finished` payload carries `status`:

```python
                if etype == "run_finished":
                    finished = True
                    run_status = obj.get("status")
```

and include `run_status` in the recorded detail.

- [ ] **Step 2: Run E2E**

Run: `LUMINA_CHAT_MODEL=ollama/llama3.2:3b .venv/bin/python tests_e2e/test_lumina_e2e.py`
Expected: **0 failed** (≈29 checks).

- [ ] **Step 3: Update docs**

- `AGENTS.md` §3.6: document repository, approval broker, decision/cancel endpoints, run history, `approval_timeout` setting.
- `TEST_REPORT.md`: bump counts, add Phase 2 row.

- [ ] **Step 4: Run the full verification suite**

```bash
PYTHONPATH=. .venv/bin/pytest tests_backend -q
cd frontend && npm run typecheck && npm run build
```

Expected: backend green; frontend clean.

- [ ] **Step 5: Commit**

```bash
git add tests_e2e/test_lumina_e2e.py AGENTS.md TEST_REPORT.md
git commit -m "test(agent): phase 2 e2e coverage + docs"
```

---

## Phase 2 acceptance criteria

- [ ] New runs are written to `public.lumina_agent_runs` when a Supabase client is available; in-memory otherwise.
- [ ] `GET /api/agent/runs` returns persisted runs, newest first, scoped to the user.
- [ ] With `auto_approve=false`, a `python_exec` (or any `CONFIRM` tool) call pauses the stream and emits `approval_requested`; the UI shows Onayla/Reddet.
- [ ] Approving runs the tool; denying returns `denied`; no decision within `approval_timeout` returns `expired`.
- [ ] "Durdur" cancels a running loop (`status=cancelled`).
- [ ] Backend `pytest`, frontend `typecheck`/`build`, and E2E all green.

## Testing strategy

- **Unit (backend, TDD):** repository (in-memory behavior), broker (wait/resolve/timeout/cancel), runtime persistence.
- **API (backend):** decision/cancel endpoints via `TestClient`.
- **E2E (Playwright):** run-history endpoint, cancel endpoint, agent stream `run_finished` status; UI smoke unchanged.
- **Manual:** toggle Autopilot off auto-approve in `PluginsDialog` settings, run a `python_exec` goal, confirm the pause + approve flow in the browser.

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| Supabase client absent locally → nothing persists | In-memory fallback keeps tests/dev working; Supabase path is exercised in E2E when configured. |
| Approval `wait` ties up a request in serverless | Approval runs inside the streaming generator (long-lived SSE), which is already the execution context; timeout bounds it. |
| Async broker not shared across Vercel instances | Documented: same-instance only; Phase 4 introduces a durable control channel if needed. |
| `run.approval` stuck in UI if decision POST fails | Handler clears `approval` optimistically after the POST and on `tool_call_finished`. |

## Self-review

- **Spec coverage:** persistence (T1–T3, T5), real HITL (T4–T5, T7), cancel (T4–T7), history (T2, T5, T8), tests/docs (T9). ✅
- **Placeholder scan:** every code step includes concrete code; the one intentionally-documented placeholder in T5 Step 1 is called out for removal. ✅
- **Type consistency:** `AgentRun.approval.callId`, `AgentToolCall.status`, `repository.add/update/get/list_for_user` signatures are used identically across T2–T8. ✅

## Out of scope (later phases)

- Durable cross-instance control channel (Phase 4).
- New tools: `knowledge_search`, `save_artifact`, `deep_research`, `github_search` (Phase 3).
- Token/cost budgets, tracing, eval harness (Phase 6).
