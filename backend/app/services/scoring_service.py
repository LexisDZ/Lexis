from __future__ import annotations

import re

from app.models import TaskType, WordCard


def normalize_answer(value: str) -> str:
    return " ".join(value.lower().strip().split()).strip(" .,!?:;\"'`()[]{}")


def evaluate_response(card: WordCard, task_type: TaskType, response: str | None) -> str:
    if not response or not response.strip():
        return "unknown"
    normalized = normalize_answer(response)
    accepted_forms = {card.word.lower(), *(item.lower() for item in card.family)}
    if task_type == "meaning_to_form":
        return "correct" if normalized in accepted_forms else "incorrect"
    if task_type == "collocation":
        has_target = any(
            re.search(rf"\b{re.escape(form)}\b", normalized) for form in accepted_forms
        )
        return "correct" if has_target else "partial"
    accepted_meanings = {
        normalize_answer(item)
        for item in card.meaning_zh.replace("；", "、").replace(";", "、").split("、")
        if item.strip()
    }
    if normalized in accepted_meanings:
        return "correct"
    return "unknown"
