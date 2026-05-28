from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.models import MistakeCreate, ReadingQuestionRequest, ReviewRequest
from app.services.agent_service import get_agent_plan
from app.services.mistake_service import create_mistake, load_mistakes, weekly_review
from app.services.reading_service import explain_selection, get_passage, list_passages
from app.services.vector_memory import VectorMemory
from app.services.word_service import generate_queue, load_cards, load_progress, available_new_count
from app.services.ai_word_generator import generated_cards, word_generation_state
from app.services.ai_client import get_ai_client
from app.services.word_service import review_word

router = APIRouter(prefix="/api/v1")


@router.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "lexis-backend"}


@router.get("/ai/status")
async def ai_status() -> dict:
    client = get_ai_client()
    return {
        "data": {
            "provider": client.provider,
            "model": client.model,
            "base_url": client._sync.base_url,
            "is_live": client.provider != "mock",
        }
    }


@router.get("/agents/plan")
async def agent_plan() -> dict:
    return {"data": get_agent_plan()}


@router.get("/words")
async def words() -> dict:
    return {"data": load_cards()}


@router.get("/words/generation-state")
async def words_generation_state() -> dict:
    cards = generated_cards()
    progress = load_progress()
    remaining = available_new_count(cards, set(progress))
    return {"data": word_generation_state(remaining, "ielts-academic")}


@router.get("/learning/queue")
async def learning_queue(duration_minutes: int = Query(default=20, ge=10, le=90)) -> dict:
    return {"data": generate_queue(duration_minutes=duration_minutes)}


@router.post("/learning/reviews")
async def submit_review(payload: ReviewRequest) -> dict:
    try:
        result = review_word(payload.word, payload.rating)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Word not found") from exc
    return {"data": result}


@router.get("/reading/passages")
async def passages() -> dict:
    return {"data": list_passages()}


@router.get("/reading/passages/{passage_id}")
async def passage(passage_id: str) -> dict:
    try:
        return {"data": get_passage(passage_id)}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Passage not found") from exc


@router.post("/reading/explain")
async def explain(payload: ReadingQuestionRequest) -> dict:
    try:
        get_passage(payload.passage_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Passage not found") from exc
    return {"data": explain_selection(payload.selected_text, payload.question)}


@router.get("/mistakes")
async def mistakes() -> dict:
    return {"data": load_mistakes()}


@router.post("/mistakes")
async def add_mistake(payload: MistakeCreate) -> dict:
    return {"data": create_mistake(payload)}


@router.get("/mistakes/weekly-review")
async def mistakes_weekly_review() -> dict:
    return {"data": weekly_review()}


@router.get("/memory/search")
async def memory_search(q: str, kind: str | None = None, limit: int = Query(default=5, ge=1, le=20)) -> dict:
    return {"data": VectorMemory().search(q, kind=kind, limit=limit)}
