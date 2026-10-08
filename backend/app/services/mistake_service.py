from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

from app.models import MistakeCreate, MistakeRecord
from app.services.storage import MISTAKES_PATH, read_json, write_json
from app.services.vector_memory import VectorMemory


def load_mistakes() -> list[MistakeRecord]:
    return [MistakeRecord(**item) for item in read_json(MISTAKES_PATH, [])]


def save_mistakes(mistakes: list[MistakeRecord]) -> None:
    write_json(MISTAKES_PATH, [mistake.model_dump(mode="json") for mistake in mistakes])


def classify_error(payload: MistakeCreate) -> tuple[str, str, str, list[str]]:
    answer = payload.user_answer.strip()
    expected = (payload.expected_answer or "").strip()
    lower_answer = answer.lower()

    if payload.source == "vocabulary":
        error_type = "active_recall_gap"
        root_cause = "能识别词义，但主动调用、搭配或例句迁移不足。"
        correction = expected or "把目标词放进真实搭配中重新造句。"
    elif payload.source == "reading":
        error_type = "comprehension_or_sentence_parsing"
        root_cause = "阅读时可能没有先抓主干，或忽略了连接词和修饰结构。"
        correction = expected or "先标出主语、谓语、连接词，再用简单英语复述。"
    elif "i very" in lower_answer:
        error_type = "chinese_transfer_collocation"
        root_cause = "受中文“我很喜欢”迁移影响，英语中 like 通常由 really 修饰。"
        correction = answer.replace("very like", "really like")
    elif payload.source == "speaking":
        error_type = "fluency_or_pronunciation"
        root_cause = "口语输出可能受到停顿、重音或句块不足影响。"
        correction = expected or "用一个更短、更稳定的句块重新表达。"
    else:
        error_type = "form_accuracy"
        root_cause = "表达中的语法、搭配或语序还没有自动化。"
        correction = expected or "对照目标表达重写一次，并说明改动原因。"

    drills = [
        "无提示重新回答同一道题。",
        "用正确表达改写一个和自己生活相关的句子。",
        "隔天再次复述，检查是否还会犯同类错误。",
    ]
    return error_type, root_cause, correction, drills


def create_mistake(payload: MistakeCreate) -> MistakeRecord:
    error_type, root_cause, correction, drills = classify_error(payload)
    mistake = MistakeRecord(
        id=str(uuid4()),
        created_at=datetime.now(UTC),
        source=payload.source,
        prompt=payload.prompt,
        user_answer=payload.user_answer,
        expected_answer=payload.expected_answer,
        context=payload.context,
        error_type=error_type,
        root_cause=root_cause,
        correction=correction,
        micro_drills=drills,
        next_review=date.today() + timedelta(days=1),
    )
    mistakes = load_mistakes()
    mistakes.insert(0, mistake)
    save_mistakes(mistakes)
    VectorMemory().add_mistake(mistake)
    return mistake


def weekly_review() -> dict:
    mistakes = load_mistakes()
    counts: dict[str, int] = {}
    for mistake in mistakes:
        counts[mistake.error_type] = counts.get(mistake.error_type, 0) + 1
    sorted_types = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    focus = sorted_types[0][0] if sorted_types else "no_mistakes_yet"
    return {
        "total": len(mistakes),
        "error_type_counts": counts,
        "focus": focus,
        "agent_summary": (
            "本周复盘优先把高频错误转成小练习，而不是继续堆新材料。"
            if mistakes
            else "还没有错题，先完成一次阅读或单词输出任务。"
        ),
        "next_actions": [
            "重做最近 3 条错题，不看答案先主动回忆。",
            "把最高频错误写成 3 个新句子。",
            "在下一次阅读或口语任务中刻意使用已纠正表达。",
        ],
    }
