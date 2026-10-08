from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.models import AttemptRecord, EvidenceSummary, TaskType
from app.services.learning_repository import (
    append_attempt_raw,
    load_attempts_raw,
    save_attempts_raw,
)

MAX_ATTEMPTS = 10_000


def load_attempts() -> list[AttemptRecord]:
    return [AttemptRecord(**item) for item in load_attempts_raw()]


def save_attempts(attempts: list[AttemptRecord]) -> None:
    save_attempts_raw([item.model_dump(mode="json") for item in attempts[-MAX_ATTEMPTS:]])


def _target_id(word: str, task_type: TaskType) -> str:
    kind = "reading" if task_type == "reading_retelling" else "word"
    return f"{kind}:{word.lower().strip()}:{task_type}"


def build_attempt(
    word: str,
    task_type: TaskType,
    response: str | None = None,
    correctness: str = "unknown",
    confidence: int | None = None,
    hints_used: int = 0,
    latency_ms: int | None = None,
) -> AttemptRecord:
    return AttemptRecord(
        id=str(uuid4()),
        target_id=_target_id(word, task_type),
        word=word,
        task_type=task_type,
        response=response[:500] if response else None,
        correctness=correctness,  # type: ignore[arg-type]
        confidence=confidence,
        hints_used=hints_used,
        latency_ms=latency_ms,
        created_at=datetime.now(UTC),
    )


def record_attempt(
    word: str,
    task_type: TaskType,
    response: str | None = None,
    correctness: str = "unknown",
    confidence: int | None = None,
    hints_used: int = 0,
    latency_ms: int | None = None,
) -> AttemptRecord:
    attempt = build_attempt(
        word=word,
        task_type=task_type,
        response=response,
        correctness=correctness,
        confidence=confidence,
        hints_used=hints_used,
        latency_ms=latency_ms,
    )
    append_attempt_raw(attempt.model_dump(mode="json"), MAX_ATTEMPTS)

    return attempt


def evidence_quality(attempt: AttemptRecord) -> str:
    if attempt.response:
        return "objective_attempt"
    if attempt.confidence is not None:
        return "self_report"
    return "none"


def summarize_evidence() -> list[EvidenceSummary]:
    grouped: dict[str, list[AttemptRecord]] = defaultdict(list)
    for attempt in load_attempts():
        grouped[attempt.target_id].append(attempt)

    summaries: list[EvidenceSummary] = []
    for target_id, items in grouped.items():
        latest = max(items, key=lambda item: item.created_at)
        first = min(items, key=lambda item: item.created_at)
        summaries.append(
            EvidenceSummary(
                target_id=target_id,
                word=latest.word,
                attempts=len(items),
                objective_attempts=sum(1 for item in items if item.response),
                correct_attempts=sum(1 for item in items if item.correctness == "correct"),
                delayed_checks_due=[
                    (first.created_at + timedelta(days=days)).date().isoformat()
                    for days in (1, 7, 30)
                ],
                last_attempt_at=latest.created_at,
            )
        )
    return sorted(
        summaries,
        key=lambda item: item.last_attempt_at or datetime.min.replace(tzinfo=UTC),
        reverse=True,
    )
