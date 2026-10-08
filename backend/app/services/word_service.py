from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

from app.models import (
    LearningQueue,
    LearningQueueItem,
    ReviewResult,
    TaskType,
    WordCard,
    WordProgress,
)
from app.services.ai_word_generator import (
    ensure_initial_batch,
    ensure_next_batch_if_needed,
    generated_cards,
    load_ielts_source,
    word_generation_state,
)
from app.services.evidence_service import build_attempt, evidence_quality
from app.services.learning_repository import (
    LearningStateConflict,
    commit_review,
    load_progress_raw,
    save_progress_raw,
)
from app.services.scoring_service import evaluate_response
from app.services.vector_memory import VectorMemory

RATING_FACTORS = {
    "again": (0.0, 1.25, 0),
    "hard": (0.65, 1.08, 1),
    "good": (1.0, 0.96, 3),
    "easy": (1.45, 0.88, 7),
}

CEFR_DIFFICULTY = {"A1": 1.0, "A2": 2.0, "B1": 3.0, "B2": 4.0, "C1": 5.0, "C2": 6.0}


def load_cards() -> list[WordCard]:
    ensure_initial_batch(theme="ielts-academic")
    return generated_cards()


def load_progress() -> dict[str, WordProgress]:
    raw = load_progress_raw()
    return {target_id: WordProgress(**value) for target_id, value in raw.items()}


def save_progress(progress: dict[str, WordProgress]) -> None:
    save_progress_raw(
        {target_id: value.model_dump(mode="json") for target_id, value in progress.items()}
    )


def bootstrap_vector_memory() -> None:
    memory = VectorMemory()
    existing_words = {record["id"] for record in memory.records if record.get("kind") == "word"}
    cards = load_cards()
    expected_words = {f"word:{card.word}" for card in cards}
    if not expected_words.issubset(existing_words):
        memory.rebuild_words(cards)


def prerequisite_score(card: WordCard, learned_words: set[str]) -> float:
    if not card.prerequisites:
        return 1.0
    return sum(1 for word in card.prerequisites if word in learned_words) / len(card.prerequisites)


def relation(previous: WordCard | None, card: WordCard) -> str | None:
    if not previous:
        return None
    shared_roots = sorted(set(previous.roots) & set(card.roots))
    shared_topics = sorted(set(previous.topics) & set(card.topics))
    if shared_roots:
        return f"延续词根 {', '.join(shared_roots)}，帮助形成词族记忆。"
    if shared_topics:
        return f"延续主题 {', '.join(shared_topics)}，让输入前后呼应。"
    if previous.word in card.prerequisites:
        return f"以前一个词 {previous.word} 作为先修概念，逐步提高难度。"
    return "与前词形成语义间隔和新语境迁移，而不是只重复原例句。"


def new_word_priority(card: WordCard, learned_words: set[str], previous: WordCard | None) -> float:
    prereq = prerequisite_score(card, learned_words)
    difficulty = CEFR_DIFFICULTY.get(card.cefr.upper(), 3.0)
    frequency = 1 / max(card.frequency_rank, 1)
    root_bonus = 0.0
    topic_bonus = 0.0
    if previous:
        root_bonus = 0.35 if set(previous.roots) & set(card.roots) else 0.0
        topic_bonus = 0.18 if set(previous.topics) & set(card.topics) else 0.0
    # IELTS band is intentionally excluded: it is an exam score construct,
    # not a scientifically defensible intrinsic word-difficulty value.
    return prereq * 3.0 + frequency * 450 + root_bonus + topic_bonus - difficulty * 0.08


def due_review_items(
    cards_by_word: dict[str, WordCard],
    progress: dict[str, WordProgress],
) -> list[LearningQueueItem]:
    today = date.today()
    due = []
    for item in progress.values():
        card = cards_by_word.get(item.word)
        if card and item.due_at <= today:
            next_task: TaskType = item.last_task_type
            due.append(
                LearningQueueItem(
                    card=card,
                    reason="间隔复习到期：先完成无提示回忆，再显示答案并重建表达。",
                    relation_to_previous="复现当前技能目标，再与其它技能目标的证据对照。",
                    priority=10 + item.lapses - item.stability,
                    status="review",
                    expected_reviews=item.reviews,
                    task_type=next_task,
                    learning_objective="在新语境中从意义召回形式，并完成一次搭配或句内使用。",
                )
            )
    return sorted(due, key=lambda item: item.priority, reverse=True)


def next_skill_items(
    cards_by_word: dict[str, WordCard],
    progress: dict[str, WordProgress],
    queued_targets: set[str],
) -> list[LearningQueueItem]:
    items = []
    for entry in progress.values():
        if entry.last_task_type != "meaning_to_form" or entry.reviews == 0:
            continue
        card = cards_by_word.get(entry.word)
        if not card:
            continue
        for task_type, objective in (
            ("form_to_meaning", "看到词形后无提示写出意义，检查另一方向的理解。"),
            ("collocation", "在受控句内使用词形，独立记录搭配技能。"),
        ):
            target_id = f"word:{entry.word}:{task_type}"
            if target_id in progress or target_id in queued_targets:
                continue
            items.append(
                LearningQueueItem(
                    card=card,
                    reason="已开始学习该词，但这个技能目标尚无独立复习记录。",
                    relation_to_previous=None,
                    priority=5.0 - len(items) * 0.01,
                    status="new",
                    task_type=task_type,
                    learning_objective=objective,
                )
            )
    return items


def available_new_count(cards: list[WordCard], learned_words: set[str]) -> int:
    return sum(1 for card in cards if card.word not in learned_words)


def learned_words_from_progress(progress: dict[str, WordProgress]) -> set[str]:
    return {item.word for item in progress.values()}


def ensure_generated_supply(progress: dict[str, WordProgress], theme: str) -> list[WordCard]:
    ensure_initial_batch(theme=theme)
    cards = generated_cards()
    available = available_new_count(cards, learned_words_from_progress(progress))
    ensure_next_batch_if_needed(available, theme=theme)
    return generated_cards()


def build_new_item(
    card: WordCard,
    learned_words: set[str],
    previous: WordCard | None,
) -> LearningQueueItem:
    return LearningQueueItem(
        card=card,
        reason="按 CEFR、语料频率、先修关系和语义间隔排序；IELTS band 不参与词汇难度计算。",
        relation_to_previous=relation(previous, card),
        priority=new_word_priority(card, learned_words, previous),
        status="new",
        task_type="meaning_to_form",
        learning_objective="先从中文意义和语境主动写出词形，再用搭配完成迁移。",
    )


def generate_queue(duration_minutes: int = 20, theme: str = "ielts-academic") -> LearningQueue:
    progress = load_progress()
    cards = ensure_generated_supply(progress, theme)
    bootstrap_vector_memory()
    cards_by_word = {card.word: card for card in cards}
    learned_words = learned_words_from_progress(progress)
    target_count = max(4, min(14, duration_minutes // 3))

    queue = due_review_items(cards_by_word, progress)
    queued_targets = {f"word:{item.card.word}:{item.task_type}" for item in queue}
    for item in next_skill_items(cards_by_word, progress, queued_targets):
        if len(queue) >= target_count:
            break
        queue.append(item)
        queued_targets.add(f"word:{item.card.word}:{item.task_type}")
    previous = queue[-1].card if queue else None
    candidates = [card for card in cards if card.word not in learned_words]
    while len(queue) < target_count and candidates:
        candidates.sort(
            key=lambda card: new_word_priority(card, learned_words, previous), reverse=True
        )
        card = candidates.pop(0)
        queue.append(build_new_item(card, learned_words, previous))
        learned_words.add(card.word)
        previous = card

    remaining_new = available_new_count(
        cards, learned_words_from_progress(progress) | {item.card.word for item in queue}
    )
    return LearningQueue(
        generated_at=datetime.now(UTC),
        duration_minutes=duration_minutes,
        theme=theme,
        items=queue,
        next_trigger=(
            "当本队列背到剩余少于 3 个新词时，才生成下一批；生成内容必须经过来源和质量校验。"
        ),
        generation_state=word_generation_state(remaining_new, theme),
        session_id=str(uuid4()),
        learning_objective="通过主动回忆、最小反馈、重建、语境变式和延迟复测形成证据。",
    )


def review_word(
    word: str,
    rating: str,
    task_type: TaskType = "meaning_to_form",
    recall_attempted: bool = False,
    recall_response: str | None = None,
    confidence: int | None = None,
    hints_used: int = 0,
    expected_reviews: int | None = None,
) -> ReviewResult:
    cards_by_word = {card.word: card for card in load_ielts_source()}
    if word not in cards_by_word:
        raise KeyError(word)

    progress = load_progress()
    target_id = f"word:{word}:{task_type}"
    current = progress.get(target_id, WordProgress(word=word, due_at=date.today()))
    if expected_reviews is not None and current.reviews != expected_reviews:
        raise ValueError("stale review: progress changed before this attempt")

    card = cards_by_word[word]
    response = recall_response.strip()[:500] if recall_response else None
    correctness = evaluate_response(card, task_type, response)
    attempt = build_attempt(
        word=word,
        task_type=task_type,
        response=response,
        correctness=correctness,
        confidence=confidence,
        hints_used=hints_used,
    )
    quality = evidence_quality(attempt)
    attempted = recall_attempted or bool(response)

    # Self-rating remains a load/confidence signal. A deterministically scored
    # wrong/partial response can shorten the schedule; model text never scores it.
    stability_factor, difficulty_factor, minimum_days = RATING_FACTORS[rating]
    next_stability = max(0.5, (current.stability or 1.0) * (1 + stability_factor))
    next_difficulty = min(10.0, max(1.0, current.difficulty * difficulty_factor))
    interval_days = max(minimum_days, round(next_stability))
    interval_days = min(interval_days, 3650)
    lapses = current.lapses
    if correctness == "incorrect":
        interval_days = 0
        next_stability = max(0.5, (current.stability or 1.0) * 0.5)
        next_difficulty = min(10.0, current.difficulty + 0.5)
        lapses += 1
    elif correctness == "partial":
        interval_days = min(interval_days, 1)
        next_difficulty = min(10.0, current.difficulty + 0.25)
    elif rating == "again":
        interval_days = 0
        lapses += 1

    updated = WordProgress(
        word=word,
        stability=round(next_stability, 2),
        difficulty=round(next_difficulty, 2),
        due_at=date.today() + timedelta(days=interval_days),
        reviews=current.reviews + 1,
        lapses=lapses,
        last_rating=rating,
        recall_attempted=attempted,
        recall_response=response,
        confidence=confidence,
        hints_used=hints_used,
        last_task_type=task_type,
        scheduler_version="evidence-v1",
    )
    try:
        commit_review(
            word=word,
            task_type=task_type,
            expected_reviews=current.reviews,
            progress_record=updated.model_dump(mode="json"),
            attempt_record=attempt.model_dump(mode="json"),
        )
    except LearningStateConflict as exc:
        raise ValueError(str(exc)) from exc

    collocation = card.collocations[0] if card.collocations else card.word
    next_task: TaskType = ("meaning_to_form", "form_to_meaning", "collocation")[
        sum(item.reviews for item in progress.values() if item.word == word) % 3
    ]
    task = f"用 {card.word} 和搭配“{collocation}”写一个新句子，不要照抄原例句。"
    return ReviewResult(
        progress=updated,
        next_interval_days=interval_days,
        reinforcement_task=task,
        evidence_id=attempt.id,
        correctness=correctness,
        evidence_quality=quality,  # type: ignore[arg-type]
        next_task_type=next_task,
    )
