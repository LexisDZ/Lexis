from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Iterable
from datetime import UTC, datetime

from app.models import MistakeRecord, WordCard
from app.services.storage import VECTOR_MEMORY_PATH, read_json, write_json

TOKEN_RE = re.compile(r"[a-zA-Z]+")


def tokenize(text: str) -> list[str]:
    return [token.lower() for token in TOKEN_RE.findall(text)]


def text_vector(text: str) -> dict[str, float]:
    counts = Counter(tokenize(text))
    norm = math.sqrt(sum(value * value for value in counts.values())) or 1.0
    return {key: value / norm for key, value in counts.items()}


def cosine(left: dict[str, float], right: dict[str, float]) -> float:
    if len(left) > len(right):
        left, right = right, left
    return sum(weight * right.get(token, 0.0) for token, weight in left.items())


def word_document(card: WordCard) -> str:
    parts = [
        card.word,
        card.meaning_zh,
        " ".join(card.roots),
        " ".join(card.family),
        " ".join(card.collocations),
        card.example,
        " ".join(card.memory_hooks),
        " ".join(card.topics),
    ]
    return "\n".join(parts)


class VectorMemory:
    def __init__(self) -> None:
        self.records: list[dict] = read_json(VECTOR_MEMORY_PATH, [])

    def rebuild_words(self, cards: Iterable[WordCard]) -> None:
        mistake_records = [record for record in self.records if record.get("kind") == "mistake"]
        word_records = [
            {
                "id": f"word:{card.word}",
                "kind": "word",
                "created_at": datetime.now(UTC).isoformat(),
                "text": word_document(card),
                "metadata": card.model_dump(),
                "vector": text_vector(word_document(card)),
            }
            for card in cards
        ]
        self.records = word_records + mistake_records
        self.persist()

    def add_mistake(self, mistake: MistakeRecord) -> None:
        text = "\n".join(
            [
                mistake.source,
                mistake.prompt,
                mistake.user_answer,
                mistake.expected_answer or "",
                mistake.context or "",
                mistake.error_type,
                mistake.root_cause,
                mistake.correction,
                " ".join(mistake.micro_drills),
            ]
        )
        self.records.append(
            {
                "id": f"mistake:{mistake.id}",
                "kind": "mistake",
                "created_at": mistake.created_at.isoformat(),
                "text": text,
                "metadata": mistake.model_dump(mode="json"),
                "vector": text_vector(text),
            }
        )
        self.persist()

    def search(self, query: str, kind: str | None = None, limit: int = 5) -> list[dict]:
        query_vector = text_vector(query)
        scored = []
        for record in self.records:
            if kind and record.get("kind") != kind:
                continue
            scored.append((cosine(query_vector, record.get("vector", {})), record))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [{"score": score, **record} for score, record in scored[:limit] if score > 0]

    def persist(self) -> None:
        write_json(VECTOR_MEMORY_PATH, self.records)
