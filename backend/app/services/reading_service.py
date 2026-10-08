from __future__ import annotations

from app.models import ReadingAnswer, ReadingPassage, WordCard
from app.services.word_service import load_cards

PASSAGES = [
    ReadingPassage(
        id="ai-language-learning",
        title="A New Paradigm for Language Learning",
        level="B2-C1",
        topic="technology",
        focus_words=["analyze", "evidence", "significant", "synthesize", "paradigm"],
        paragraphs=[
            "Artificial intelligence is creating a new paradigm in language learning. "
            "Instead of following a fixed word list, learners can now receive materials "
            "that match their current level, goals, and mistakes.",
            "However, evidence from cognitive science suggests that technology alone "
            "is not enough. "
            "Effective learning requires retrieval practice, spaced review, meaningful input, "
            "and opportunities to produce language.",
            "A coherent learning system should analyze learner performance, interpret mistakes, "
            "and synthesize new tasks that help learners transfer vocabulary into reading, "
            "writing, speaking, and listening.",
        ],
    )
]

PATTERN_HINTS = {
    "instead of": "Instead of + doing/noun, 主语 + 谓语：用于对比旧方式和新方式。",
    "requires": "X requires A, B, and C：雅思写作中表达必要条件。",
    "help learners": "help + sb + do：表示帮助某人完成动作。",
}

SIMPLIFY_REPLACEMENTS = {
    "paradigm": "model",
    "evidence": "proof",
    "coherent": "clear and connected",
    "synthesize": "combine",
    "interpret": "explain",
}


def list_passages() -> list[ReadingPassage]:
    return PASSAGES


def get_passage(passage_id: str) -> ReadingPassage:
    for passage in PASSAGES:
        if passage.id == passage_id:
            return passage
    raise KeyError(passage_id)


def validate_selection(passage: ReadingPassage, selected_text: str) -> str:
    quote = " ".join(selected_text.split()).strip()
    if not quote or not any(
        quote in " ".join(paragraph.split()) for paragraph in passage.paragraphs
    ):
        raise ValueError("Selection must belong to the requested passage")
    return quote


def matched_cards(selected_lower: str) -> list[WordCard]:
    cards_by_word = {card.word.lower(): card for card in load_cards()}
    return [card for word, card in cards_by_word.items() if word in selected_lower]


def pattern_hints(selected_lower: str, cards: list[WordCard]) -> list[str]:
    hints = [hint for marker, hint in PATTERN_HINTS.items() if marker in selected_lower]
    hints.extend(f"{card.word}: {card.collocations[0]}" for card in cards[:3])
    return hints or ["先找主语和谓语，再处理从句、介词短语和并列结构。"]


def build_explanation(cards: list[WordCard], question: str | None) -> str:
    explanation = "这句话可以先抓主干，再看修饰成分。"
    if cards:
        words = "、".join(card.word for card in cards)
        explanation += f" 其中 {words} 是当前词汇链中的重点词。"
    if question:
        explanation += f" 针对你的问题“{question}”，建议先判断它是在问词义、句法还是作者观点。"
    return explanation


def simplify_english(selected_text: str) -> str:
    simpler = selected_text
    for source, target in SIMPLIFY_REPLACEMENTS.items():
        simpler = simpler.replace(source, target).replace(source.title(), target.title())
    return simpler


def explain_selection(selected_text: str, question: str | None = None) -> ReadingAnswer:
    selected_lower = selected_text.lower()
    cards = matched_cards(selected_lower)
    return ReadingAnswer(
        selected_text=selected_text,
        explanation_zh=build_explanation(cards, question),
        simpler_english=simplify_english(selected_text),
        useful_patterns=pattern_hints(selected_lower, cards),
        follow_up_task="请用自己的英语复述这句话，尽量保留其中一个重点搭配。",
    )
