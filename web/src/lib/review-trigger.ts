import type { AskModel } from './ai-vocabulary';
import type { LearningReview } from './learner-memory';
import { reviewStatus, runReview } from './learning-review';
import { localDate } from './local-content';
import { readLocalState } from './local-store';
import { loadModelConfig, runAgent } from './model-connection';

const ENABLED = 'lexis-auto-review', LAST_TRY = 'lexis-auto-review-day', SEEN = 'lexis-review-seen';
/** Nobody waits for a review, and it is a longer answer than most, so a slow model gets more time. */
const askAnalyst: AskModel = (input, check) => runAgent('research_analyst', input, check, 90000);
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a preference. */ } };

export const autoReviewEnabled = () => read(ENABLED) !== '0';
export const setAutoReview = (on: boolean) => write(ENABLED, on ? '1' : '0');
export const reviewSeen = (id: string) => read(SEEN) === id;
export const markReviewSeen = (id: string) => write(SEEN, id);

let running: Promise<LearningReview> | null = null;
/** One at a time: a review started by hand while the automatic one runs is the same review. */
export function reviewNow(): Promise<LearningReview> {
  return running ??= runReview(askAnalyst).finally(() => { running = null; });
}
/** The agent's own initiative: when enough was learnt, at most one try a day whatever the outcome. */
export async function reviewWhenDue(): Promise<LearningReview | null> {
  if (!autoReviewEnabled() || read(LAST_TRY) === localDate() || !(await loadModelConfig()).enabled || !reviewStatus(await readLocalState()).ready) return null;
  write(LAST_TRY, localDate());
  return reviewNow();
}
