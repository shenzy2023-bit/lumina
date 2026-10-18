# Lumina Codebase & Architecture Guide for AI Agents

Welcome to **Lumina**. This document serves as the single source of truth for AI agents and developers working on this repository. It details the architecture, design principles, subsystem workflows, testing protocols, and development conventions.

---

## 1. Project Overview & Philosophy

**Lumina** is a modern, privacy-first, full-stack AI platform and intelligent workstation. It combines multi-provider LLM routing, autonomous deep research, multi-agent council deliberation, persistent project workspaces, hybrid vector memory, and multimodal document analysis into a unified interface.

### Core Stack
- **Backend:** Python 3.12, FastAPI, Pydantic v2, Google GenAI SDK, Anthropic SDK, Groq SDK, OpenAI SDK (for OpenRouter), PyPDF2, Supabase-py, Qdrant Client, slowapi, edge-tts.
- **Frontend:** Next.js 15 (App Router, Turbopack-ready), React 18, TypeScript 5, Tailwind CSS, Zustand, Framer Motion, Radix UI, Nuqs, Lucide Icons, Sonner.
- **Data Persistence:** Supabase (PostgreSQL with Row Level Security), Qdrant (Vector Store for RAG & Mem0).
- **Deployment:** Vercel (Production serverless for both Next.js frontend and FastAPI serverless function via `api/index.py`), Docker / Nginx / Caddy for containerized self-hosting.
  - **Live Frontend:** `https://luminallai.vercel.app` (aliases: `luminaio.vercel.app`, `golumina.vercel.app`, `luminacloud-ai.vercel.app`, `lumina-llm.vercel.app`, `lumina-ashen-gamma.vercel.app`)
  - **Live Backend:** `https://luminabackend-xi.vercel.app`

---

## 2. Directory Structure & Key Files

```
lumina/
├── app.py                     # Main FastAPI application entry point, middleware & route definitions
├── main.py                    # Local Uvicorn entry point (runs app:app)
├── api/
│   └── index.py               # Vercel Serverless entry point (`from app import app`)
├── llm_manager/               # Core backend business logic
│   ├── config.py              # Environment configuration & model settings
│   ├── agents/                # Luminauto autonomous agent runtime
│   │   ├── runtime.py         # ReAct loop, SSE v2 event stream, RunStore
│   │   ├── events.py          # SSE event envelope helper (`ev`)
│   │   ├── prompts.py         # Agent system-prompt builder
│   │   ├── settings.py        # Per-user agent settings (auto-approve etc.)
│   │   └── tools/             # Tool base, builtin tools, registry
│   ├── core/
│   │   ├── admin_manager.py   # System metrics and admin capabilities
│   │   ├── agent_manager.py   # Agent execution & context builder
│   │   ├── agent_routes.py    # Luminauto API (/api/agent/*)
│   │   ├── api_key_manager.py # Thread-safe API key pool with cooldowns & rotation
│   │   ├── auth_routes.py     # Supabase Auth endpoints (register, login, me)
│   │   ├── browser_agent.py   # Headless browser automation (disabled in serverless)
│   │   ├── council_manager.py # AI Council orchestration (multi-model deliberation + judge)
│   │   ├── crawler_manager.py # Web crawler logic
│   │   ├── deep_research.py   # Autonomous deep research engine (search, scrape, PDF, 2-stage synthesis)
│   │   ├── github_explorer.py # GitHub repository target extraction and context fetcher
│   │   ├── mem0_manager.py    # Long-term semantic memory integration
│   │   ├── memory_manager.py  # Local/session memory helpers
│   │   ├── model_registry.py  # Discovers and registers available models per provider
│   │   ├── persona_manager.py # Custom system personas & instructions
│   │   ├── product_workspace.py # Projects, saved artifacts, and workspace preferences API
│   │   ├── rag_contract.py    # Standard RAG payload and status structures
│   │   ├── rag_manager.py     # Document chunking, hybrid vector storage & search
│   │   ├── router.py          # Stateless provider engine resolver & dispatcher
│   │   ├── semantic_cache.py  # Vector-based Qdrant query response caching
│   │   ├── session_manager.py # Supabase-backed user & session persistence
│   │   ├── system_monitor.py  # CPU, RAM, and system health metrics
│   │   └── web_research.py    # Freshness/research intent classifier
│   ├── engines/               # Provider-specific adapters
│   │   ├── base_engine.py     # Abstract base engine class
│   │   ├── gemini_engine.py   # Google GenAI adapter (Gemini 2.5/Flash/Pro)
│   │   ├── anthropic_engine.py# Anthropic adapter (Claude 3.5 Sonnet/Haiku/Opus)
│   │   ├── groq_engine.py     # Groq adapter (Llama 3.3, Mixtral)
│   │   ├── openrouter_engine.py # OpenRouter multi-model adapter
│   │   └── ollama_engine.py   # Local Ollama adapter
│   └── voice_agent/           # Real-time voice assistance
│       └── bot.py             # LiveKit agent process
├── frontend/                  # Next.js 15 application
│   ├── src/
│   │   ├── app/               # App Router pages and proxy route handlers
│   │   │   ├── api/[...path]/ # Dynamic Next.js API proxy to FastAPI backend
│   │   │   ├── page.tsx       # Main chat & workspace view
│   │   │   ├── layout.tsx     # Root HTML layout with providers & themes
│   │   │   ├── admin/         # System metrics & admin dashboard
│   │   │   ├── login/         # User authentication page
│   │   │   └── share/[id]/    # Publicly shared chat session view
│   │   ├── components/
│   │   │   ├── chat/          # ChatArea, ChatInput, Messages, Sidebar, Modals
│   │   │   ├── ui/            # Reusable primitives (buttons, modals, tooltips)
│   │   │   └── workspace/     # WorkspaceHub, Projects, and Artifacts management
│   │   ├── hooks/             # Custom hooks (useAIStreamHandler, useAuth, useChatActions)
│   │   ├── lib/               # Utility functions, Supabase client, Council roles
│   │   ├── store.ts           # Central Zustand store (persisted state & reactive signals)
│   │   └── types/             # TypeScript types (ChatMessage, Persona, WorkspaceProject, etc.)
│   ├── package.json
│   └── next.config.ts
├── tests_backend/             # Pytest test suite for FastAPI backend
├── tests_e2e/                 # Playwright end-to-end smoke/UI suite (Python)
├── nginx/                     # Reverse proxy configuration for Docker deployments
├── docker-compose.yml         # Container configuration
└── supabase_setup.sql         # PostgreSQL schema & RLS policies for Supabase
```

---

## 3. Key Subsystems & Workflows

### 3.1. Chat & Streaming Pipeline (`/api/chat/stream`)
1. **Frontend Request:** `useAIStreamHandler.tsx` sends a `POST /api/chat/stream` request through Next.js proxy route `frontend/src/app/api/[...path]/route.ts`.
2. **Context & Auto-Triggers:**
   - Pre-decodes inline documents via `_decode_inline_documents`.
   - Checks for freshness/web search triggers (`web_research.py`).
   - Retrieves project instructions if an active workspace is selected.
   - Fetches relevant semantic memories from `Mem0Manager` and vector chunks from `RAGManager`.
3. **Dispatch & SSE Output:**
   - Dispatches prompt to the appropriate engine via `Router.get_engine(model_name)`.
   - Uses `stream_generate` to yield Server-Sent Events (SSE):
     `data: {"chunk": "...", "done": false}`
   - On completion, sends:
     `data: {"done": true, "session_id": "...", "sources": [...]}`
4. **Persistence:** Saves the interaction via `SessionManager.add_interaction` into Supabase `sessions` and `runs` tables.

### 3.2. Autonomous Deep Research (`DeepResearchManager`)
- **Trigger:** Toggled via `isDeepResearch` flag or `/research` command.
- **Workflow:**
  1. `extract_core_topic`: Strips conversational noise and extracts search keywords.
  2. Multi-angle query generation: Generates diverse sub-queries covering definitions, history, technical mechanics, and real-world implications.
  3. Concurrent search & scraping: Queries DuckDuckGo / web search, downloads HTML & PDFs (up to 10MB, max 15 pages), strips boilerplates with `clean_html`.
  4. Wikipedia fallback: If web search returns minimal results, automatically extracts comprehensive encyclopedic context from Wikipedia API.
  5. Stage 1 (Dossier Synthesis): Produces a structured executive summary with cited sources.
  6. Stage 2 (Humanizer Synthesis): Polishes output into an academic, high-depth analytical research paper.

### 3.3. Council of AI (`CouncilManager`)
- **Concept:** Solicits diverse viewpoints on complex questions from multiple distinct AI personas/models (Contrarian, Principle, Opportunity, Outside, Implementer), then synthesizes the best ideas using a designated Judge model.
- **Workflow:**
  - Wraps prompts with role-specific system instructions (`[GÖREV VE ROL]: ...`).
  - Queries member models and yields structured tags `<council_member name="...">`.
  - Feeds all perspectives to the Judge model for the final verdict and actionable roadmap.

### 3.4. Document Processing (PDF & Spreadsheet)
- **PDF Extraction (`POST /api/analyze/pdf`):**
  - Accepts `multipart/form-data` uploads up to 20MB.
  - Parses using `PyPDF2.PdfReader` with safe page extraction (`(page.extract_text() or "").strip()`).
  - Returns `{ "filename": ..., "pages": ..., "text": ..., "status": "ok" }`.
- **Spreadsheet Analysis (`POST /api/analyze/spreadsheet`):**
  - Accepts `.csv` and `.xlsx` files up to 10MB.
  - Uses `pandas` to generate shape, column types, missing values, and descriptive statistics summary in JSON.

### 3.5. Product Workspace & Artifacts (`product_workspace.py`)
- Allows users to organize AI interactions into dedicated **Projects** (e.g. "Fintech Research", "Mobile App Redesign").
- Each project has dedicated system instructions, custom icon/color, and memory mode (`project`, `global`, or `off`).
- Users can save code blocks, summaries, and documents as persistent **Artifacts** (`note`, `brief`, `checklist`, `table`, `research`, `decision`).

### 3.6. Luminauto Autonomous Agent (`llm_manager/agents/`)
- **Concept:** A ReAct-style agent that plans, calls tools, observes results, and repeats until it produces a final answer.
- **Routes (`agent_routes.py`):** `GET /api/agent/tools`, `GET|PUT /api/agent/settings`, `POST /api/agent/run`, `POST /api/agent/run/stream`, `GET /api/agent/runs` (run history list), `GET /api/agent/runs/{id}` (run detail), `POST /api/agent/runs/{id}/decision` (approve/reject tool execution), `POST /api/agent/runs/{id}/cancel` (cancel run).
- **Tool protocol:** The model emits JSON `{"tool": ..., "args": {...}, "thought": ...}`; the runtime parses it and executes the named tool. This avoids relying on native provider function-calling (works with Ollama).
- **MVP tools:** `calculator`, `current_time`, `web_search`, `web_fetch` (SSRF-guarded), `python_exec` (`RiskLevel.CONFIRM`).
- **Streaming & Persistence:** SSE v2 events — `run_started`, `status`, `step_started`/`step_finished`, `tool_call_started`/`tool_call_finished`, `token`, `run_finished`, `error`. Runs are persisted via `AgentRunRepository` (`SupabaseAgentRunRepository` using the `agent_runs` table with automatic fallback to `InMemoryAgentRunRepository` bounded to 200 runs).
- **Human-in-the-loop & Approval Broker:** Per-user `AgentSettingsStore` (JSON under `/tmp`, serverless-safe fallback); `auto_approve` gates `CONFIRM` risk tools and `approval_timeout` (default 300s) bounds pending calls. When `auto_approve` is false, `ApprovalBroker` pauses execution, notifies the client, and waits for interactive resolution (`approve`/`reject`) via `POST /api/agent/runs/{id}/decision`. Runs can be cancelled anytime via `POST /api/agent/runs/{id}/cancel`.
- **Frontend:** `lib/luminauto.ts` (SSE client with decision/cancel/runs API), `components/chat/ChatArea/Messages/AgentTimeline.tsx` (step/tool timeline, plan checklist, interactive approval action buttons), `components/chat/ChatArea/Messages/AgentRunsPanel.tsx` (persisted run history drawer), `store.isAutopilot`, and the toggle in `PluginsDialog`; `useAIStreamHandler` branches to `/api/agent/run/stream` when autopilot is on.

---

## 4. Environment Variables & Credentials

All secrets must be provided via `.env` (backend) and `frontend/.env.local` (frontend).

| Variable | Target | Purpose |
|---|---|---|
| `GEMINI_API_KEY` (or `GEMINI_API_KEYS`) | Backend | Google Gemini API key(s) (comma-separated for key pooling) |
| `ANTHROPIC_API_KEY` (or `ANTHROPIC_API_KEYS`) | Backend | Anthropic Claude API key(s) |
| `GROQ_API_KEY` (or `GROQ_API_KEYS`) | Backend | Groq high-speed inference key(s) |
| `OPENROUTER_API_KEY` | Backend | OpenRouter multi-model fallback key |
| `NEXT_PUBLIC_SUPABASE_URL` | Both | Supabase project endpoint URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Frontend | Supabase public anonymous/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend | Supabase service key (for elevated admin operations) |
| `QDRANT_URL` & `QDRANT_API_KEY` | Backend | Cloud Qdrant vector database connection |
| `BACKEND_URL` | Frontend | Upstream FastAPI backend URL (defaults to production Vercel) |
| `LOW_MEMORY_MODE` | Backend | Automatically enabled on Vercel/Render to disable heavy local PyTorch models |

---

## 5. Development & Testing Commands

### Backend (FastAPI)
The backend virtual environment is located at `.venv/`. Always run commands using `.venv/bin/python` or ensure the virtual environment is active.

```bash
# Run the FastAPI server locally
.venv/bin/uvicorn app:app --host 0.0.0.0 --port 8000 --reload

# Run full backend test suite
PYTHONPATH=. .venv/bin/pytest tests_backend -v

# Run a specific test file
PYTHONPATH=. .venv/bin/pytest tests_backend/test_pdf_processing.py -v

# Run the Luminauto agent runtime tests
PYTHONPATH=. .venv/bin/pytest tests_backend/test_agent_runtime.py -v

# Lint with Ruff
/home/efe/.local/bin/ruff check app.py llm_manager/ tests_backend/
```

### Frontend (Next.js)
Frontend dependencies are managed in `frontend/`.

```bash
cd frontend

# Run Next.js development server
npm run dev

# Run TypeScript typecheck (Must pass with 0 errors before committing)
npm run typecheck

# Run production build
npm run build

# Run linting
npm run lint
```

### End-to-End (Playwright, Python)
`tests_e2e/` holds a Playwright smoke/UI suite driven by the repo's own `.venv` (installed via `uv pip install --python .venv/bin/python playwright` + `.venv/bin/python -m playwright install chromium`). It exercises the running app (no source changes): backend API smoke, Luminauto agent registry + SSE run, admin auth guard, SSE chat streaming, and UI flows on `/login`, `/admin`, `/share/[id]`.

```bash
# One-time: install the browser binary
.venv/bin/python -m playwright install chromium

# Run against a local backend on :8019 and frontend on :3000
LUMINA_CHAT_MODEL=ollama/llama3.2:3b .venv/bin/python tests_e2e/test_lumina_e2e.py
```

**Local run notes (verified):**
- Local port `8000` may already be taken by an unrelated `litellm` proxy — run the backend on `8019` instead (`app.py`'s `__main__` default) with `LOW_MEMORY_MODE=true PORT=8019 .venv/bin/uvicorn app:app --host 127.0.0.1 --port 8019`.
- Start the frontend pointing at the local backend without editing files: `BACKEND_URL=http://127.0.0.1:8019 npm run dev`.
- With no provider keys in `.env`, `/api/chat` 500s for cloud models; use a local Ollama model (e.g. `ollama/llama3.2:3b`) via `model_name` for real chat/SSE coverage.
- The `/api/chat` and `/api/chat/stream` field is `model_name` (not `model`).
- See `TEST_REPORT.md` for the latest verified run (27/27 passed).

---

## 6. Engineering Conventions for AI Agents

1. **Strict Verification Before Completion:**
   - Never claim a task or bug fix is finished until verification commands have been executed and their outputs confirmed.
   - For backend changes: `PYTHONPATH=. .venv/bin/pytest tests_backend` MUST pass 100% green.
   - For frontend changes: `npm run typecheck` and `npm run build` MUST complete without compilation errors.
2. **Git Commit & Author Rules:**
   - Commit messages must follow Conventional Commits (e.g. `fix(pdf-upload): ...`, `feat(workspace): ...`).
   - When pushing to GitHub, ensure `git config user.email` is set to the user's preferred email (`shenzy2023@gmail.com`).
3. **Preserve Documentation Integrity:**
   - Never delete or overwrite comments, type annotations, or existing docstrings unless explicitly asked to refactor that section.
4. **Serverless Awareness:**
   - Lumina deploys to Vercel Serverless. Do NOT rely on persistent local disk storage (e.g. writing state to local files in `app.py`). Use Supabase PostgreSQL or cloud services.
   - Avoid long synchronous blocking calls in FastAPI endpoints; prefer `async def` and background tasks where appropriate.
   - Keep memory usage bounded to fit within serverless execution limits.
