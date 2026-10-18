# Lumina — Test & Project Map Report

Generated: 2026-10-18 · Mode: local, read-only against running app (no source changes)

## 1. Environment

| Item | Value |
|---|---|
| Backend | FastAPI `app:app`, `LOW_MEMORY_MODE=true`, `http://127.0.0.1:8019` |
| Frontend | Next.js 15.5.23 dev, `http://127.0.0.1:3000`, `BACKEND_URL=http://127.0.0.1:8019` |
| Playwright | Python 1.64.0 (installed into `.venv` via uv), Chromium (headless) |
| LLM | Local Ollama (`llama3.2:3b`, `qwen3.5`, …); no cloud API keys present |
| Data | Supabase/Qdrant not configured locally; mem0 disabled (`mem0ai` missing) |

Notes / local gotchas discovered:
- Port **8000 is occupied** by an unrelated `litellm` proxy; backend must run on another port (used 8019).
- No backend `.env` → cloud engines raise "no API key"; Ollama is the only working provider path.
- No `frontend/.env.local` → the proxy defaults to the production backend. Pass `BACKEND_URL` at dev start instead of editing files.
- Chat request field is **`model_name`** (not `model`); sending `model` yields `422`.

## 2. Backend unit/contract tests

Command: `PYTHONPATH=. .venv/bin/pytest tests_backend -q`

```
58 passed, 4 warnings in 4.07s
```

12 files: api_key_manager, council_manager, deep_research, gemini_and_agent_mode,
pdf_processing, performance_optimizations, product_workspace, rag_contract,
shared_sessions, ultimate_plugins, voice_endpoints, **agent_runtime** (Luminauto).

## 3. Playwright E2E smoke/UI

Script: `tests_e2e/test_lumina_e2e.py` · Result: **27 passed / 0 failed**

| # | Check | Result |
|---|---|---|
| 1 | backend GET `/` | PASS |
| 2 | backend GET `/health` | PASS |
| 3 | backend GET `/api/health` | PASS |
| 4 | backend GET `/api/models` (479 models) | PASS |
| 5 | backend GET `/api/system/stats` | PASS |
| 6 | backend GET `/api/rag/status` | PASS |
| 7 | backend GET `/api/personas` | PASS |
| 8 | backend GET `/api/model/status` | PASS |
| 9 | guest `GET /api/sessions` (`{data, meta}`) | PASS |
| 10 | admin guard without key → `401` | PASS |
| 11 | frontend proxy `/api/health` | PASS |
| 12 | frontend proxy `/api/models` (479) | PASS |
| 13 | backend GET `/api/agent/tools` | PASS |
| 14 | backend GET `/api/agent/settings` | PASS |
| 15 | agent tool registry exposes MVP tools (calculator, current_time, web_search, python_exec) | PASS |
| 16 | frontend proxy `/api/agent/tools` | PASS |
| 17 | SSE `POST /api/chat/stream` (ollama/llama3.2:3b) | PASS |
| 18 | SSE `POST /api/agent/run/stream` (Luminauto, tool call observed) | PASS |
| 19 | home redirects unauthenticated → `/login` | PASS |
| 20 | login heading visible | PASS |
| 21 | login email + password inputs | PASS |
| 22 | login buttons (`Giriş Yap`, `Kayıt Ol`) | PASS |
| 23 | password show/hide toggles `type` | PASS |
| 24 | invalid login shows `role=alert` | PASS |
| 25 | mobile viewport (390×844) renders | PASS |
| 26 | `/admin` key gate renders | PASS |
| 27 | `/share/[id]` invalid id fallback text | PASS |

Screenshots: `01-login-desktop.png`, `02-login-error.png`, `03-login-mobile.png`,
`04-admin.png`, `05-share-invalid.png` (plus `results.json`).

Console findings (2, both non-blocking):
- `warning` — Next.js smooth-scroll advisory on `<html>` (`scroll-behavior: smooth`).
- `error` — `400` on `/login`: expected response from Supabase for the intentionally invalid credentials test.

## 4. Luminauto — autonomous agent (new)

| Layer | Artifact |
|---|---|
| Package | `llm_manager/agents/` (`runtime.py`, `events.py`, `prompts.py`, `settings.py`, `tools/`) |
| Routes | `llm_manager/core/agent_routes.py` → `GET /api/agent/tools`, `GET/PUT /api/agent/settings`, `POST /api/agent/run`, `POST /api/agent/run/stream`, `GET /api/agent/runs/{id}` |
| Tools (MVP) | `calculator`, `current_time`, `web_search`, `web_fetch` (SSRF-guarded), `python_exec` (`RiskLevel.CONFIRM`) |
| Protocol | ReAct-style JSON `{"tool","args","thought"}` → SSE v2 events (`run_started`, `step_started/finished`, `tool_call_started/finished`, `token`, `run_finished`, `error`) |
| Frontend | `lib/luminauto.ts` (SSE client), `components/chat/ChatArea/Messages/AgentTimeline.tsx`, `store.isAutopilot`, `PluginsDialog` toggle, `useAIStreamHandler` autopilot branch |
| Tests | backend `tests_backend/test_agent_runtime.py` (10) + E2E agent stream check |

## 5. Architecture Map (condensed)

- **app.py** — ~48 routes: chat (`/api/chat`, `/api/chat/stream` 20/min), research expand,
  RAG, voice (`/api/voice/token`, `/api/stt`, `/api/tts`), sessions/share/branch,
  settings/logs/metrics (admin `X-Admin-Key`), personas, prompt enhance, code sandbox,
  spreadsheet/PDF analysis, health. SSE contract: `data: {"chunk","done",...}` with a terminal
  frame carrying `session_id`, `sources`, `citations`, `rag`, `web_research`.
- **llm_manager/core** — router dispatch, model_registry (Ollama/Gemini/Groq/Anthropic/OpenRouter),
  session_manager (Supabase + local JWT decode + RLS), api_key_manager (pool/cooldown),
  agent_manager, council_manager, deep_research, rag_manager + rag_contract, mem0_manager,
  semantic_cache, product_workspace, persona_manager, web_research, github_explorer, auth_routes.
- **llm_manager/agents** — Luminauto runtime: tool registry, ReAct loop, SSE v2 event stream,
  in-memory `RunStore`, per-user settings (JSON with `/tmp` fallback).
- **llm_manager/engines** — base + gemini/groq/anthropic/openrouter/ollama adapters; all expose
  async `stream_generate`.
- **frontend** — Next.js App Router (`/`, `/login`, `/admin`, `/share/[id]`), catch-all proxy
  `src/app/api/[...path]/route.ts` → `${BACKEND_URL}/api/...`, Zustand `store.ts`, hooks
  (`useAIStreamHandler`, `useAuth`, `useChatActions`, `useSessionLoader`), agent UI under
  `components/chat/ChatArea/Messages/AgentTimeline.tsx`.

## 6. Security / robustness observations

- Admin endpoints correctly reject missing key (`401`); keys never echoed in `/api/settings`.
- URL fetch endpoints guard SSRF via `_is_public_http_url` (private/loopback/link-local blocked).
- Code sandbox rejects forbidden tokens and enforces a timeout.
- Rate limits are per-user (token md5) or per-IP; hardcoded literal limits (env vars unused for limits).
- **No WebSocket endpoints** — voice uses LiveKit token or the `/api/stt` + `/api/tts` HTTP fallback.
- Local-only fragments (`/tmp/public_links.json`, `/tmp` personas/settings) are ephemeral on serverless.

## 7. Recommendations

1. Add these E2E checks to CI (needs Ollama or a mocked engine) alongside `pytest`.
2. Add `data-scroll-behavior="smooth"` to `<html>` to clear the Next.js warning.
3. Consider surfacing `RATE_LIMIT_*` env vars the code already documents.
4. Frontend has zero unit tests — vitest + Testing Library would cover store/hooks.

## 8. Verdict

Backend contract suite **green (58/58)**; end-to-end smoke + UI **green (27/27)** with no
blocking console errors. The app runs and streams correctly in a keyless local
configuration using Ollama, and the Luminauto autonomous agent completes a full
plan → tool-call → answer cycle.
