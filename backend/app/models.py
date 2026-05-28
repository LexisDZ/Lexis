from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class WordCard(BaseModel):
    word: str
    phonetic: str
    cefr: str
    ielts_band: float
    frequency_rank: int
    roots: list[str]
    family: list[str]
    collocations: list[str]
    example: str
    meaning_zh: str
    memory_hooks: list[str]
    topics: list[str]
    prerequisites: list[str] = Field(default_factory=list)


class WordProgress(BaseModel):
    word: str
    stability: float = 0.0
    difficulty: float = 5.0
    due_at: date
    reviews: int = 0
    lapses: int = 0
    last_rating: Literal["again", "hard", "good", "easy"] | None = None


class LearningQueueItem(BaseModel):
    card: WordCard
    reason: str
    relation_to_previous: str | None = None
    priority: float
    status: Literal["new", "review"]


class WordGenerationBatch(BaseModel):
    id: str
    created_at: datetime
    theme: str
    target_size: int
    trigger_reason: str
    words: list[str]
    exhausted: bool = False


class WordGenerationState(BaseModel):
    batches: list[WordGenerationBatch]
    generated_words: list[str]
    available_new_words: int
    should_generate_next: bool
    next_trigger: str


class LearningQueue(BaseModel):
    generated_at: datetime
    duration_minutes: int
    theme: str
    items: list[LearningQueueItem]
    next_trigger: str
    generation_state: WordGenerationState


class ReviewRequest(BaseModel):
    word: str
    rating: Literal["again", "hard", "good", "easy"]


class ReviewResult(BaseModel):
    progress: WordProgress
    next_interval_days: int
    reinforcement_task: str


class ReadingPassage(BaseModel):
    id: str
    title: str
    level: str
    topic: str
    paragraphs: list[str]
    focus_words: list[str]


class ReadingQuestionRequest(BaseModel):
    passage_id: str
    selected_text: str
    question: str | None = None


class ReadingAnswer(BaseModel):
    selected_text: str
    explanation_zh: str
    simpler_english: str
    useful_patterns: list[str]
    follow_up_task: str


class MistakeCreate(BaseModel):
    source: Literal["vocabulary", "reading", "speaking", "writing", "grammar"]
    prompt: str
    user_answer: str
    expected_answer: str | None = None
    context: str | None = None


class MistakeRecord(BaseModel):
    id: str
    created_at: datetime
    source: str
    prompt: str
    user_answer: str
    expected_answer: str | None = None
    context: str | None = None
    error_type: str
    root_cause: str
    correction: str
    micro_drills: list[str]
    next_review: date


class AgentRole(BaseModel):
    name: str
    responsibility: str
    memory_scope: list[str]
    output: str


class AgentPlan(BaseModel):
    roles: list[AgentRole]
    workflow: list[str]
    vector_memory_policy: list[str]
