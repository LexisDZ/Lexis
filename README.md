# Lexis — Evidence-centred English Learning MVP

Lexis is an English-learning system built around active retrieval, minimal feedback, reconstruction, contextual transfer and delayed evidence. It is not a claim that AI or review counts prove mastery.

## Current learning loop

    Prompt → learner recall → answer reveal → feedback → rating → Attempt/Evidence → next task

The frontend hides the complete answer until the learner chooses to reveal it. Review requests can include task type, recall response, confidence and hint count. The backend stores structured attempts and produces target-level evidence summaries.

## Current stack

- `web/`: Next.js + React frontend.
- `backend/`: FastAPI REST service.
- `data/wordlists/ielts_seed.json`: legacy seed vocabulary; frequency, CEFR and collocation claims have not yet been independently sourced or reviewed.
- `data/runtime/`: JSON runtime state. Target-level review progress and attempts commit together in schema v2 `learning_state.json`; legacy split files are retained as migration inputs.
- `android/`: Capacitor shell configuration; real offline/device support is not yet verified.

There is no current WebSocket/SSE runtime, LangGraph runtime, formal Chroma/Qdrant dependency or automatic frontend/backend synchronization. Older diagrams mentioning those systems are aspirational.

## Important API

- `GET /api/v1/learning/queue`
- `POST /api/v1/learning/reviews`
- `POST /api/v1/learning/attempts`
- `GET /api/v1/learning/evidence`
- `GET /api/v1/reading/passages`
- `POST /api/v1/reading/explain`
- `POST /api/v1/reading/retell`
- `GET /api/v1/mistakes`
- `POST /api/v1/mistakes`
- `GET /api/v1/agents/plan`

## Development

```powershell
# backend
uv run --project backend uvicorn --app-dir backend app.main:app --reload

# frontend
npm.cmd run dev --prefix web

# checks
npm.cmd run typecheck --prefix web
$env:PYTHONPATH='backend'; .\backend\.venv\Scripts\python.exe -m pytest backend/tests -q
```

## Documentation

1. [docs/METHODOLOGY.md](docs/METHODOLOGY.md) — current learning method and evidence boundary.
2. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — current implementation architecture.
3. [docs/FRONTIER_REDESIGN_PROPOSAL.md](docs/FRONTIER_REDESIGN_PROPOSAL.md) — target multi-skill architecture and research-driven redesign.
4. [docs/VERIFICATION.md](docs/VERIFICATION.md) — current verification record and unverified claims.
5. [docs/ROADMAP.md](docs/ROADMAP.md) — implementation order.
