# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build, Test, and Dev Commands

```bash
# Backend — start dev server
uv run --project backend uvicorn --app-dir backend app.main:app --reload

# Backend — run all tests
uv run --project backend --extra dev pytest

# Backend — run a single test file or test by name
uv run --project backend --extra dev pytest backend/tests/test_api.py -k "test_learning_queue"

# Web — install deps and start dev server
cd web && npm install && npm run dev

# Web — typecheck
npm run typecheck --prefix web

# Web — production static build (also what Capacitor Android consumes)
npm run build --prefix web

# Quality / security gates
node "C:/Users/GAO/.claude/skills/ccg/run_skill.js" verify-quality "D:/BaiduSyncdisk/project/英语/backend/app"
node "C:/Users/GAO/.claude/skills/ccg/run_skill.js" verify-security "D:/BaiduSyncdisk/project/英语/backend/app"
```

Python package manager is **uv** (pip-compatible but `.venv` and lock live inside `backend/`). Web uses **npm** (pnpm not available in this environment). After `npm install`, Next.js writes `.next/` and may modify `tsconfig.json`/`next-env.d.ts` — this is expected and the changes are already reflected.

## Architecture

**Lexis** is an AI-driven English learning system for IELTS vocabulary, reading, and mistakes. PC + Android via Capacitor PWA.

### Data flow
```
web/ (Next.js static export → PWA, PC)  ── REST ──►  backend/ (FastAPI)
                                                       ├── services/ (pure logic, no DB today)
                                                       ├── api/routes.py (all endpoints)
                                                       └── mcp_servers/ (local vector memory)
data/ (wordlists, runtime JSON state)
```

### Backend (`backend/app/`)
- **`models.py`** — all Pydantic models: WordCard, LearningQueue, WordGenerationBatch, MistakeRecord, AgentPlan, etc.
- **`services/ai_client.py`** — multi-provider AI adapter. Configurable via env vars (`LEXIS_AI_PROVIDER`, `LEXIS_AI_BASE_URL`, `LEXIS_AI_API_KEY`, `LEXIS_AI_MODEL`). Supports `mock` (default, zero-dependency), `openai` (OpenAI-compatible), `anthropic`, `ollama`. Exposes sync `AiClient` and async `AsyncAiClient` with a single `chat(messages) -> str` method. Install `httpx` (`[ai]` extra) to use non-mock providers.
- **`services/ai_word_generator.py`** — batches IELTS words from a seed source (ielts_seed.json), persists generated batches to `data/runtime/generated_words.json`. When a real AI provider is configured, uses LLM to select the next batch; falls back to deterministic scoring otherwise.
- **`services/word_service.py`** — "AI sorting" of learning queue: due reviews first, then new-word candidates sorted by prerequisite readiness, frequency, root/topic continuity. `load_cards()` now delegates to `generated_cards()` (not the raw seed).
- **`services/vector_memory.py`** — local bag-of-words vector index stored as JSON. Search by cosine similarity. Used for word recall and mistake recall.
- **`services/reading_service.py`** — interactive reading: select text, get Chinese explanation, simplified English, pattern hints, follow-up task.
- **`services/mistake_service.py`** — mistake classifier, auto-tagging (error_type / root_cause), weekly review aggregation.
- **`services/agent_service.py`** — static Agent Team plan (roles, workflow, vector memory policy). Returned by `/api/v1/agents/plan`.
- **`services/storage.py`** — JSON file I/O helpers. All runtime state lives under `data/runtime/`.
- **`.env.example`** — reference for AI provider env vars.

### Web (`web/src/`)
- **`components/LexisApp.tsx`** — single-page app shell with tabs: Dashboard, Words, Reading, Mistakes, Agents. All state lives here; no router.
- **`lib/api.ts`** — typed fetch wrappers, base points to `http://127.0.0.1:8000`.
- **`lib/types.ts`** — TypeScript mirrors of backend Pydantic models.
- Static export (`next.config.ts`: `output: 'export'`) — no SSR, Capacitor-friendly.

### Android
- Capacitor config in `web/capacitor.config.ts`, `webDir: 'build'`.
- Run `npm run build` then `npx cap sync android` to prepare native project.

### Data
- `data/wordlists/ielts_seed.json` — the source corpus (not directly exposed to learners).
- `data/runtime/generated_words.json` — batches emitted by AI Wordlist Agent.
- `data/runtime/progress.json` — per-word review state (stability, difficulty, due date).
- `data/runtime/mistakes.json` — mistake records.
- `data/runtime/vector_memory.json` — local vector index.

### Key design decisions
- **Words are never all generated at once.** Initial batch = 8, subsequent = 6, triggers when available new words ≤ 3.
- **No database yet.** All persistence is local JSON. The README envisions SQLite + Chroma later.
- **AI provider is pluggable.** Default `mock` provider needs zero deps. Set `LEXIS_AI_PROVIDER=openai|anthropic|ollama` + `LEXIS_AI_API_KEY` to switch; install `uv run --project backend pip install httpx` first. Word generator calls LLM for batch selection when a real provider is active, falls back to deterministic scoring otherwise.
- **Review algorithm** is simplified SRS (stability × rating factor), not FSRS-6. README references FSRS as the long-term target.
- **Vector memory** is bag-of-words cosine similarity on the local filesystem — no embedding model. Designed to be swapped for Chroma/Qdrant later.
