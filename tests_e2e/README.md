# Lumina E2E (Playwright, Python)

Black-box smoke + UI exploration suite. It does **not** modify source; it drives the
running app and writes screenshots + `results.json`.

## Coverage

- Backend API smoke: `/`, `/health`, `/api/health`, `/api/models`, `/api/system/stats`,
  `/api/rag/status`, `/api/personas`, `/api/model/status`, guest `/api/sessions`.
- Security: `/api/admin/metrics` returns `401` without `X-Admin-Key`.
- Frontend proxy: `/api/health`, `/api/models` reachable through the Next.js catch-all proxy.
- SSE streaming: `POST /api/chat/stream` via a local Ollama model (real token/stream contract).
- UI: home → `/login` redirect, login form fields, password show/hide, invalid-login alert,
  mobile viewport, `/admin` key gate, `/share/[id]` invalid-id fallback.
- Collects `console` errors/warnings and `pageerror`, and captures 5 screenshots.

## Prerequisites

```bash
uv pip install --python .venv/bin/python playwright
.venv/bin/python -m playwright install chromium
```

## Run

Terminal 1 — backend (port 8000 is often taken by an unrelated litellm proxy, so use 8019):

```bash
LOW_MEMORY_MODE=true PORT=8019 .venv/bin/uvicorn app:app --host 127.0.0.1 --port 8019
```

Terminal 2 — frontend pointed at the local backend (no file edits needed):

```bash
cd frontend && BACKEND_URL=http://127.0.0.1:8019 npm run dev
```

Terminal 3 — the suite:

```bash
LUMINA_CHAT_MODEL=ollama/llama3.2:3b .venv/bin/python tests_e2e/test_lumina_e2e.py
```

## Environment overrides

| Variable | Default | Purpose |
|---|---|---|
| `LUMINA_FRONTEND` | `http://127.0.0.1:3000` | Frontend base URL |
| `LUMINA_BACKEND` | `http://127.0.0.1:8019` | Backend base URL |
| `LUMINA_CHAT_MODEL` | `ollama/llama3.2:3b` | Model for the SSE chat test |
| `LUMINA_OUT` | `/tmp/opencode/lumina-e2e` | Screenshot + results output dir |

Exit code is non-zero if any check fails.
