from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.models import (
    AttemptRequest,
    MistakeCreate,
    ReadingQuestionRequest,
    ReadingRetellingRequest,
    ReviewRequest,
)
from app.services.agent_service import get_agent_plan
from app.services.ai_client import get_ai_client
from app.services.ai_word_generator import generated_cards, word_generation_state
from app.services.evidence_service import record_attempt, summarize_evidence
from app.services.mistake_service import create_mistake, load_mistakes, weekly_review
from app.services.reading_service import (
    explain_selection,
    get_passage,
    list_passages,
    validate_selection,
)
from app.services.scoring_service import evaluate_response
from app.services.vector_memory import VectorMemory
from app.services.word_service import (
    available_new_count,
    generate_queue,
    learned_words_from_progress,
    load_cards,
    load_progress,
    review_word,
)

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
    remaining = available_new_count(cards, learned_words_from_progress(progress))
    return {"data": word_generation_state(remaining, "ielts-academic")}


@router.get("/learning/queue")
async def learning_queue(duration_minutes: int = Query(default=20, ge=10, le=90)) -> dict:
    return {"data": generate_queue(duration_minutes=duration_minutes)}


@router.get("/learning/evidence")
async def learning_evidence() -> dict:
    return {"data": summarize_evidence()}


@router.post("/learning/attempts")
async def learning_attempt(payload: AttemptRequest) -> dict:
    if payload.word not in {card.word for card in load_cards()}:
        raise HTTPException(status_code=404, detail="Word not found")
    try:
        result = record_attempt(
            word=payload.word,
            task_type=payload.task_type,
            response=payload.response,
            correctness=evaluate_response(
                next(card for card in load_cards() if card.word == payload.word),
                payload.task_type,
                payload.response,
            ),
            confidence=payload.confidence,
            hints_used=payload.hints_used,
            latency_ms=payload.latency_ms,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"data": result}


@router.post("/learning/reviews")
async def submit_review(payload: ReviewRequest) -> dict:
    try:
        result = review_word(
            payload.word,
            payload.rating,
            task_type=payload.task_type,
            recall_attempted=payload.recall_attempted,
            recall_response=payload.recall_response,
            confidence=payload.confidence,
            hints_used=payload.hints_used,
            expected_reviews=payload.expected_reviews,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Word not found") from exc
    except ValueError as exc:
        if "stale review" in str(exc):
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        raise HTTPException(status_code=422, detail=str(exc)) from exc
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
        passage = get_passage(payload.passage_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Passage not found") from exc
    try:
        quote = validate_selection(passage, payload.selected_text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"data": explain_selection(quote, payload.question)}


@router.post("/reading/retell")
async def retell(payload: ReadingRetellingRequest) -> dict:
    try:
        passage = get_passage(payload.passage_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Passage not found") from exc
    try:
        validate_selection(passage, payload.selected_text)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    attempt = record_attempt(
        word=passage.id,
        task_type="reading_retelling",
        response=payload.response.strip(),
        correctness="unknown",
    )
    return {"data": attempt}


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
async def memory_search(
    q: str, kind: str | None = None, limit: int = Query(default=5, ge=1, le=20)
) -> dict:
    return {"data": VectorMemory().search(q, kind=kind, limit=limit)}
