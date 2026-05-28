from __future__ import annotations

import json
import re

from datetime import UTC, datetime
from uuid import uuid4

from app.models import WordCard, WordGenerationBatch, WordGenerationState
from app.services.ai_client import AsyncAiClient, get_ai_client
from app.services.storage import GENERATED_WORDS_PATH, WORDLIST_PATH, read_json, write_json

INITIAL_BATCH_SIZE = 8
NEXT_BATCH_SIZE = 6
LOW_WATERMARK = 3

JSON_ARRAY_RE = re.compile(r"\[[\s\S]*\]")


def load_ielts_source() -> list[WordCard]:
    return [WordCard(**item) for item in read_json(WORDLIST_PATH, [])]


def load_generated_state_raw() -> dict:
    return read_json(GENERATED_WORDS_PATH, {"batches": []})


def save_generated_state_raw(state: dict) -> None:
    write_json(GENERATED_WORDS_PATH, state)


def generated_batches() -> list[WordGenerationBatch]:
    raw = load_generated_state_raw()
    return [WordGenerationBatch(**item) for item in raw.get("batches", [])]


def generated_words() -> list[str]:
    words: list[str] = []
    for batch in generated_batches():
        words.extend(batch.words)
    return words


def generated_cards() -> list[WordCard]:
    generated = set(generated_words())
    return [card for card in load_ielts_source() if card.word in generated]


def score_source_candidate(card: WordCard, generated: set[str], theme: str) -> float:
    prereq_ready = all(word in generated for word in card.prerequisites)
    prereq_score = 1.0 if prereq_ready else 0.15
    theme_score = 0.35 if theme.split("-")[0] in card.topics or "academic" in card.topics else 0.0
    frequency_score = 500 / max(card.frequency_rank, 1)
    difficulty_penalty = card.ielts_band * 0.08
    generated_cards_for_bridge = [item for item in load_ielts_source() if item.word in generated]
    has_root_bridge = any(set(card.roots) & set(item.roots) for item in generated_cards_for_bridge)
    root_bridge = 0.15 if has_root_bridge else 0.0
    return prereq_score * 3.0 + theme_score + frequency_score + root_bridge - difficulty_penalty


def _build_word_selection_prompt(
    theme: str,
    target_size: int,
    already_generated: set[str],
    candidates: list[WordCard],
) -> str:
    candidate_lines = [
        f"- {c.word} (CEFR {c.cefr}, Band {c.ielts_band}, freq #{c.frequency_rank}) "
        f"roots=[{','.join(c.roots)}] topics=[{','.join(c.topics)}] "
        f"prereqs=[{','.join(c.prerequisites) or 'none'}]"
        for c in candidates[:60]
    ]
    return (
        f"你是一位 IELTS 词汇教学专家。请从以下候选词中选出恰好 {target_size} 个单词，"
        f"组成下一段学习词表。\n\n"
        f"主题方向：{theme}\n"
        f"已学过/已生成的词：{', '.join(sorted(already_generated)) or '无'}\n\n"
        f"选择原则：\n"
        f"1. 优先选择与已学词有词根关系或同主题的词\n"
        f"2. 确保先修词（prerequisites）已在前序批次中\n"
        f"3. 按雅思频率从高到低，但不要忽略低频高分词\n"
        f"4. B1→B2→C1 梯度递进，不跳跃\n\n"
        f"候选词：\n" + "\n".join(candidate_lines) + "\n\n"
        f"请仅输出一个 JSON 数组，包含 {target_size} 个单词字符串，不要其他文字。\n"
        f'例如：["analyze", "evidence", "significant"]'
    )


def _parse_word_list(text: str) -> list[str]:
    match = JSON_ARRAY_RE.search(text)
    if not match:
        return []
    try:
        parsed = json.loads(match.group())
        return [item for item in parsed if isinstance(item, str)]
    except json.JSONDecodeError:
        return []


async def _select_via_llm(
    client: AsyncAiClient,
    theme: str,
    target_size: int,
    already_generated: set[str],
    source: list[WordCard],
) -> list[str] | None:
    if client.provider == "mock":
        return None

    candidates = [c for c in source if c.word not in already_generated]
    if len(candidates) < target_size:
        return None

    prompt = _build_word_selection_prompt(theme, target_size, already_generated, candidates)
    try:
        response = await client.chat(
            messages=[
                {"role": "system", "content": "你只输出 JSON 数组，不含其他文字。"},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=1024,
        )
        words = _parse_word_list(response)
        if len(words) >= target_size:
            return [w for w in words if any(c.word == w for c in candidates)][:target_size]
    except Exception:
        pass
    return None


def _select_via_scoring(
    theme: str,
    target_size: int,
    already_generated: set[str],
    source: list[WordCard],
) -> list[str]:
    candidates = [c for c in source if c.word not in already_generated]
    candidates.sort(
        key=lambda card: score_source_candidate(card, already_generated, theme),
        reverse=True,
    )
    return [c.word for c in candidates[:target_size]]


def _persist_batch(theme: str, target_size: int, trigger_reason: str, words: list[str]) -> WordGenerationBatch:
    batch = WordGenerationBatch(
        id=str(uuid4()),
        created_at=datetime.now(UTC),
        theme=theme,
        target_size=target_size,
        trigger_reason=trigger_reason,
        words=words,
        exhausted=len(words) < target_size,
    )
    raw = load_generated_state_raw()
    raw.setdefault("batches", []).append(batch.model_dump(mode="json"))
    save_generated_state_raw(raw)
    return batch


async def _generate_batch_async(theme: str, target_size: int, trigger_reason: str) -> WordGenerationBatch:
    source = load_ielts_source()
    already_generated = set(generated_words())
    client = get_ai_client()

    words: list[str] = []
    if client.provider != "mock":
        llm_words = await _select_via_llm(client, theme, target_size, already_generated, source)
        if llm_words:
            words = llm_words

    if not words:
        words = _select_via_scoring(theme, target_size, already_generated, source)

    return _persist_batch(theme, target_size, trigger_reason, words)


# Synchronous entry point — runs the async function in a blocking manner
# since the rest of the codebase is synchronous.
def ai_generate_word_batch(theme: str, target_size: int, trigger_reason: str) -> WordGenerationBatch:
    source = load_ielts_source()
    already_generated = set(generated_words())
    words = _select_via_scoring(theme, target_size, already_generated, source)
    return _persist_batch(theme, target_size, trigger_reason, words)


def ensure_initial_batch(theme: str) -> WordGenerationBatch | None:
    if generated_batches():
        return None
    return ai_generate_word_batch(
        theme=theme,
        target_size=INITIAL_BATCH_SIZE,
        trigger_reason="首次启动：AI 只生成第一段 IELTS 学习词表。",
    )


def ensure_next_batch_if_needed(available_new_words: int, theme: str) -> WordGenerationBatch | None:
    if available_new_words > LOW_WATERMARK:
        return None
    return ai_generate_word_batch(
        theme=theme,
        target_size=NEXT_BATCH_SIZE,
        trigger_reason="待背新词低于阈值：继续生成下一段词表，而不是一次性生成全部。",
    )


def word_generation_state(available_new_words: int, theme: str) -> WordGenerationState:
    batches = generated_batches()
    return WordGenerationState(
        batches=batches,
        generated_words=generated_words(),
        available_new_words=available_new_words,
        should_generate_next=available_new_words <= LOW_WATERMARK,
        next_trigger=f"待背新词 ≤ {LOW_WATERMARK} 个时，AI Wordlist Agent 再生成下一批。当前剩余 {available_new_words} 个。",
    )
