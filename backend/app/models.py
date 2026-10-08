from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

TaskType = Literal["meaning_to_form", "form_to_meaning", "collocation", "reading_retelling"]


class WordCard(BaseModel):
    word: str
    phonetic: str
    cefr: str
    # Kept only for seed-file compatibility. It is not used as word difficulty.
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
    provenance: str = "legacy_seed_unverified"
    quality_status: Literal["unverified", "candidate", "reviewed", "approved"] = "unverified"


class WordProgress(BaseModel):
    word: str
    stability: float = 0.0
    difficulty: float = 5.0
    due_at: date
    reviews: int = 0
    lapses: int = 0
    last_rating: Literal["again", "hard", "good", "easy"] | None = None
    recall_attempted: bool = False
    recall_response: str | None = None
    confidence: int | None = Field(default=None, ge=1, le=5)
    hints_used: int = Field(default=0, ge=0, le=20)
    last_task_type: TaskType = "meaning_to_form"
    scheduler_version: str = "evidence-v1"


class LearningQueueItem(BaseModel):
    card: WordCard
    reason: str
    relation_to_previous: str | None = None
    priority: float
    status: Literal["new", "review"]
    expected_reviews: int = Field(default=0, ge=0)
    task_type: TaskType = "meaning_to_form"
    learning_objective: str = "从意义中主动召回词形，并在新语境中使用。"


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
    session_id: str = ""
    learning_objective: str = "通过主动回忆、反馈、重建和变式任务形成可迁移证据。"


class ReviewRequest(BaseModel):
    word: str
    rating: Literal["again", "hard", "good", "easy"]
    task_type: TaskType = "meaning_to_form"
    recall_attempted: bool = False
    recall_response: str | None = Field(default=None, max_length=500)
    confidence: int | None = Field(default=None, ge=1, le=5)
    hints_used: int = Field(default=0, ge=0, le=20)
    expected_reviews: int | None = Field(default=None, ge=0)


class ReviewResult(BaseModel):
    progress: WordProgress
    next_interval_days: int
    reinforcement_task: str
    evidence_id: str
    correctness: Literal["unknown", "correct", "incorrect", "partial"]
    evidence_quality: Literal["none", "self_report", "objective_attempt"]
    next_task_type: TaskType


class AttemptRequest(BaseModel):
    word: str
    task_type: TaskType = "meaning_to_form"
    response: str | None = Field(default=None, max_length=500)
    confidence: int | None = Field(default=None, ge=1, le=5)
    hints_used: int = Field(default=0, ge=0, le=20)
    latency_ms: int | None = Field(default=None, ge=0, le=86_400_000)


class AttemptRecord(BaseModel):
    id: str
    target_id: str
    word: str
    task_type: TaskType
    response: str | None = None
    correctness: Literal["unknown", "correct", "incorrect", "partial"] = "unknown"
    confidence: int | None = Field(default=None, ge=1, le=5)
    hints_used: int = Field(default=0, ge=0, le=20)
    latency_ms: int | None = Field(default=None, ge=0, le=86_400_000)
    created_at: datetime
    scheduler_version: str = "evidence-v1"


class EvidenceSummary(BaseModel):
    target_id: str
    word: str
    attempts: int
    objective_attempts: int
    correct_attempts: int
    delayed_checks_due: list[str] = Field(default_factory=list)
    last_attempt_at: datetime | None = None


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


class ReadingRetellingRequest(BaseModel):
    passage_id: str = Field(min_length=1, max_length=512)
    selected_text: str = Field(min_length=1, max_length=12000)
    response: str = Field(min_length=1, max_length=500)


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
