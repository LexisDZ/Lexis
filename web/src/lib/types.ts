export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface WordCard {
  word: string;
  phonetic: string;
  cefr: string;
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
}

export interface LearningQueueItem {
  card: WordCard;
  reason: string;
  relation_to_previous: string | null;
  priority: number;
  status: 'new' | 'review';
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
}

export interface ReviewResult {
  progress: {
    word: string;
    stability: number;
    difficulty: number;
    due_at: string;
    reviews: number;
    lapses: number;
    last_rating: Rating;
  };
  next_interval_days: number;
  reinforcement_task: string;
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
