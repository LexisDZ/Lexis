import type {
  AgentPlan,
  AttemptRecord,
  EvidenceSummary,
  LearningQueue,
  MistakeRecord,
  Rating,
  ReadingAnswer,
  ReadingPassage,
  ReviewResult,
  TaskType,
} from './types';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? 'http://127.0.0.1:8000';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(body || `Request failed: ${response.status}`);
  }

  const payload = (await response.json()) as { data: T };
  return payload.data;
}

export function getLearningQueue(durationMinutes: number): Promise<LearningQueue> {
  return request<LearningQueue>(`/api/v1/learning/queue?duration_minutes=${durationMinutes}`);
}

export interface ReviewOptions {
  task_type?: TaskType;
  recall_attempted?: boolean;
  recall_response?: string;
  confidence?: number;
  hints_used?: number;
  expected_reviews?: number;
}

export function reviewWord(word: string, rating: Rating, options: ReviewOptions = {}): Promise<ReviewResult> {
  return request<ReviewResult>('/api/v1/learning/reviews', {
    method: 'POST',
    body: JSON.stringify({ word, rating, ...options }),
  });
}

export function getEvidence(): Promise<EvidenceSummary[]> {
  return request<EvidenceSummary[]>('/api/v1/learning/evidence');
}

export function recordAttempt(payload: {
  word: string;
  task_type?: TaskType;
  response?: string;
  confidence?: number;
  hints_used?: number;
  latency_ms?: number;
}): Promise<AttemptRecord> {
  return request<AttemptRecord>('/api/v1/learning/attempts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getReadingPassages(): Promise<ReadingPassage[]> {
  return request<ReadingPassage[]>('/api/v1/reading/passages');
}

export function explainReadingSelection(
  passageId: string,
  selectedText: string,
  question?: string,
): Promise<ReadingAnswer> {
  return request<ReadingAnswer>('/api/v1/reading/explain', {
    method: 'POST',
    body: JSON.stringify({ passage_id: passageId, selected_text: selectedText, question }),
  });
}

export function submitReadingRetelling(payload: {
  passage_id: string;
  selected_text: string;
  response: string;
}): Promise<AttemptRecord> {
  return request<AttemptRecord>('/api/v1/reading/retell', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createMistake(payload: {
  source: string;
  prompt: string;
  user_answer: string;
  expected_answer?: string;
  context?: string;
}): Promise<MistakeRecord> {
  return request<MistakeRecord>('/api/v1/mistakes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getMistakes(): Promise<MistakeRecord[]> {
  return request<MistakeRecord[]>('/api/v1/mistakes');
}

export function getWeeklyReview(): Promise<{
  total: number;
  error_type_counts: Record<string, number>;
  focus: string;
  agent_summary: string;
  next_actions: string[];
}> {
  return request('/api/v1/mistakes/weekly-review');
}

export function getAgentPlan(): Promise<AgentPlan> {
  return request<AgentPlan>('/api/v1/agents/plan');
}
