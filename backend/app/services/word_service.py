from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from app.models import LearningQueue, LearningQueueItem, ReviewResult, WordCard, WordProgress
from app.services.ai_word_generator import (
    ensure_initial_batch,
    ensure_next_batch_if_needed,
    generated_cards,
    load_ielts_source,
    word_generation_state,
)
from app.services.storage import PROGRESS_PATH, read_json, write_json
from app.services.vector_memory import VectorMemory

RATING_FACTORS = {
    "again": (0.0, 1.25, 0),
    "hard": (0.65, 1.08, 1),
    "good": (1.0, 0.96, 3),
    "easy": (1.45, 0.88, 7),
}


def load_cards() -> list[WordCard]:
    ensure_initial_batch(theme="ielts-academic")
    return generated_cards()


def load_progress() -> dict[str, WordProgress]:
    raw = read_json(PROGRESS_PATH, {})
    return {word: WordProgress(**value) for word, value in raw.items()}


def save_progress(progress: dict[str, WordProgress]) -> None:
    write_json(PROGRESS_PATH, {word: value.model_dump(mode="json") for word, value in progress.items()})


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
    return "与前词形成雅思论证表达链，便于阅读和写作迁移。"


def new_word_priority(card: WordCard, learned_words: set[str], previous: WordCard | None) -> float:
    prereq = prerequisite_score(card, learned_words)
    difficulty = card.ielts_band
    frequency = 1 / max(card.frequency_rank, 1)
    root_bonus = 0.0
    topic_bonus = 0.0
    if previous:
        root_bonus = 0.35 if set(previous.roots) & set(card.roots) else 0.0
        topic_bonus = 0.18 if set(previous.topics) & set(card.topics) else 0.0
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
            due.append(
                LearningQueueItem(
                    card=card,
                    reason="间隔重复到期：现在复习最能巩固长期记忆。",
                    relation_to_previous="复现旧词，防止“认识但不会用”。",
                    priority=10 + item.lapses - item.stability,
                    status="review",
                )
            )
    return sorted(due, key=lambda item: item.priority, reverse=True)


def available_new_count(cards: list[WordCard], learned_words: set[str]) -> int:
    return sum(1 for card in cards if card.word not in learned_words)


def ensure_generated_supply(progress: dict[str, WordProgress], theme: str) -> list[WordCard]:
    ensure_initial_batch(theme=theme)
    cards = generated_cards()
    available = available_new_count(cards, set(progress))
    ensure_next_batch_if_needed(available, theme=theme)
    return generated_cards()


def build_new_item(
    card: WordCard,
    learned_words: set[str],
    previous: WordCard | None,
) -> LearningQueueItem:
    return LearningQueueItem(
        card=card,
        reason="AI 生成 + AI 排序：本词来自短周期生成批次，并按雅思频率、CEFR、先修关系、主题和词根关联排序。",
        relation_to_previous=relation(previous, card),
        priority=new_word_priority(card, learned_words, previous),
        status="new",
    )


def generate_queue(duration_minutes: int = 20, theme: str = "ielts-academic") -> LearningQueue:
    progress = load_progress()
    cards = ensure_generated_supply(progress, theme)
    bootstrap_vector_memory()
    cards_by_word = {card.word: card for card in cards}
    learned_words = set(progress)
    target_count = max(4, min(14, duration_minutes // 3))

    queue = due_review_items(cards_by_word, progress)
    previous = queue[-1].card if queue else None
    candidates = [card for card in cards if card.word not in learned_words]
    while len(queue) < target_count and candidates:
        candidates.sort(key=lambda card: new_word_priority(card, learned_words, previous), reverse=True)
        card = candidates.pop(0)
        queue.append(build_new_item(card, learned_words, previous))
        learned_words.add(card.word)
        previous = card

    remaining_new = available_new_count(cards, set(progress) | {item.card.word for item in queue})
    return LearningQueue(
        generated_at=datetime.now(UTC),
        duration_minutes=duration_minutes,
        theme=theme,
        items=queue,
        next_trigger="当本队列背到剩余少于 3 个新词时，AI Wordlist Agent 自动续生成下一批，不会一次性生成完整词表。",
        generation_state=word_generation_state(remaining_new, theme),
    )


def review_word(word: str, rating: str) -> ReviewResult:
    cards_by_word = {card.word: card for card in load_ielts_source()}
    if word not in cards_by_word:
        raise KeyError(word)

    progress = load_progress()
    current = progress.get(word, WordProgress(word=word, due_at=date.today()))
    stability_factor, difficulty_factor, minimum_days = RATING_FACTORS[rating]
    next_stability = max(0.5, (current.stability or 1.0) * (1 + stability_factor))
    next_difficulty = min(10.0, max(1.0, current.difficulty * difficulty_factor))
    interval_days = max(minimum_days, round(next_stability))
    if rating == "again":
        interval_days = 0
        current.lapses += 1

    updated = WordProgress(
        word=word,
        stability=round(next_stability, 2),
        difficulty=round(next_difficulty, 2),
        due_at=date.today() + timedelta(days=interval_days),
        reviews=current.reviews + 1,
        lapses=current.lapses,
        last_rating=rating,
    )
    progress[word] = updated
    save_progress(progress)

    card = cards_by_word[word]
    task = f"用 {word} 和搭配“{card.collocations[0]}”造一个和 IELTS 写作相关的句子。"
    return ReviewResult(progress=updated, next_interval_days=interval_days, reinforcement_task=task)
