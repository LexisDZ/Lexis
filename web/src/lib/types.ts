export type Rating = 'again' | 'hard' | 'good' | 'easy';
export type TaskType = 'meaning_to_form' | 'form_to_meaning' | 'collocation' | 'reading_retelling';

export interface WordCard {
  word: string;
  phonetic: string;
  cefr: string;
  /** Legacy seed field; not a word-difficulty score. */
  ielts_band: number;
  frequency_rank: number;
  roots: string[];
  family: string[];
  collocations: string[];
  example: string;
  meaning_zh: string;
  memory_hooks: string[];
  topics: string[];
  prerequisites: string[];
  provenance?: string;
  quality_status?: 'unverified' | 'candidate' | 'reviewed' | 'approved';
}

export interface LearningQueueItem {
  card: WordCard;
  reason: string;
  relation_to_previous: string | null;
  priority: number;
  status: 'new' | 'review';
  expected_reviews: number;
  expected_epoch?: string;
  task_type: TaskType;
  learning_objective: string;
}

export interface WordGenerationBatch {
  id: string;
  created_at: string;
  theme: string;
  target_size: number;
  trigger_reason: string;
  words: string[];
  exhausted: boolean;
}

export interface WordGenerationState {
  batches: WordGenerationBatch[];
  generated_words: string[];
  available_new_words: number;
  should_generate_next: boolean;
  next_trigger: string;
}

export interface LearningQueue {
  generated_at: string;
  duration_minutes: number;
  theme: string;
  items: LearningQueueItem[];
  next_trigger: string;
  generation_state: WordGenerationState;
  session_id: string;
  learning_objective: string;
}

export interface WordProgress {
  word: string;
  stability: number;
  difficulty: number;
  due_at: string;
  reviews: number;
  lapses: number;
  last_rating: Rating;
  recall_attempted: boolean;
  recall_response: string | null;
  confidence: number | null;
  hints_used: number;
  last_task_type: TaskType;
  scheduler_version: string;
}

export interface ReviewResult {
  progress: WordProgress;
  next_interval_days: number;
  reinforcement_task: string;
  evidence_id: string;
  correctness: "unknown" | "correct" | "incorrect" | "partial";
  evidence_quality: 'none' | 'self_report' | 'objective_attempt';
  next_task_type: TaskType;
}

export interface AttemptRecord {
  id: string;
  target_id: string;
  word: string;
  task_type: TaskType;
  response: string | null;
  correctness: 'unknown' | 'correct' | 'incorrect' | 'partial';
  confidence: number | null;
  hints_used: number;
  latency_ms: number | null;
  created_at: string;
  scheduler_version: string;
  phase?: 'retrieval' | 'study' | 'reconstruction' | 'reading_retelling';
  source_quote?: string;
}

export interface EvidenceSummary {
  target_id: string;
  word: string;
  attempts: number;
  objective_attempts: number;
  correct_attempts: number;
  delayed_checks_due: string[];
  last_attempt_at: string | null;
}

export interface ReadingPassage {
  id: string;
  title: string;
  level: string;
  topic: string;
  paragraphs: string[];
  focus_words: string[];
}

export interface ReadingAnswer {
  selected_text: string;
  explanation_zh: string;
  simpler_english: string;
  useful_patterns: string[];
  follow_up_task: string;
}

export interface MistakeRecord {
  id: string;
  created_at: string;
  source: string;
  prompt: string;
  user_answer: string;
  expected_answer: string | null;
  context: string | null;
  error_type: string;
  root_cause: string;
  correction: string;
  micro_drills: string[];
  next_review: string;
}

export interface AgentPlan {
  roles: Array<{
    name: string;
    responsibility: string;
    memory_scope: string[];
    output: string;
  }>;
  workflow: string[];
  vector_memory_policy: string[];
}
