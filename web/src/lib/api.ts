import type {
  AgentPlan,
  LearningQueue,
  MistakeRecord,
  Rating,
  ReadingAnswer,
  ReadingPassage,
  ReviewResult,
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
    throw new Error(`Request failed: ${response.status}`);
  }

  const payload = (await response.json()) as { data: T };
  return payload.data;
}

export function getLearningQueue(durationMinutes: number): Promise<LearningQueue> {
  return request<LearningQueue>(`/api/v1/learning/queue?duration_minutes=${durationMinutes}`);
}

export function reviewWord(word: string, rating: Rating): Promise<ReviewResult> {
  return request<ReviewResult>('/api/v1/learning/reviews', {
    method: 'POST',
    body: JSON.stringify({ word, rating }),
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
