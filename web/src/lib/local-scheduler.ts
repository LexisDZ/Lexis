import { dateAfter } from './local-content';
import type { AttemptRecord, Rating, WordProgress } from './types';

export const SCHEDULER_VERSION = 'evidence-v3';
/** After this many tries in one day a target rests until tomorrow, whatever the last answer was. */
export const MAX_TRIES_PER_DAY = 3;
const MAX_DAYS = 3650;
/** First interval for a word typed correctly and easily the first time it was ever asked: it was known before. */
const KNOWN_DAYS = 14;
/** Growth per day of memory shown, and the shortest interval that rating earns. */
const SUCCESS: Record<Exclude<Rating, 'again'>, { growth: number; minimum: number; ease: number }> = {
  hard: { growth: 0.65, minimum: 1, ease: 1.08 },
  good: { growth: 1, minimum: 3, ease: 0.96 },
  easy: { growth: 1.45, minimum: 7, ease: 0.88 },
};

export interface ReviewEvidence {
  rating: Rating;
  correctness: AttemptRecord['correctness'];
  hinted?: boolean;
  /** Typed with one letter wrong, and not as another word. */
  slip?: boolean;
  /** Local calendar days since this target was last reviewed; null when there is no record of it. */
  gap?: number | null;
  /** Reviews of this target already made today. */
  triesToday?: number;
}

/**
 * A versioned heuristic, not an FSRS implementation or a mastery test.
 * Stability only grows by the gap a memory actually survived: nothing for a
 * same-day repeat, little for an early one, more (up to twice) for a late one.
 */
export function schedule(previous: WordProgress | undefined, evidence: ReviewEvidence, now = new Date()) {
  const { rating, correctness, hinted = false, slip = false, gap = null, triesToday = 0 } = evidence;
  let stability = previous?.stability || 1;
  let difficulty = previous?.difficulty ?? 5;
  let lapses = previous?.lapses ?? 0;
  const survived = previous ? gap ?? stability : 1;
  const sameDay = Boolean(previous) && survived === 0;
  // evidence-v1 multiplied stability on hinted answers, so such a value was never earned.
  if (previous?.scheduler_version === 'evidence-v1' && previous.hints_used) stability = Math.min(stability, Math.max(1, survived));

  let days: number;
  if (rating === 'again' || correctness === 'incorrect') {
    days = triesToday + 1 >= MAX_TRIES_PER_DAY ? 1 : 0;
    // One lapse per day. A miss on the first meeting is a guess at an unknown word, not forgetting.
    if (!sameDay) stability /= 2;
    if (previous && !sameDay) { lapses += 1; difficulty += 0.5; }
  } else if (slip && !hinted) {
    // The word came back but its spelling did not quite: nothing earned, nothing lost, checked again tomorrow.
    days = 1;
  } else if (hinted || correctness === 'partial') {
    days = 1;
    if (previous && !sameDay) { stability /= 2; difficulty += 0.25; }
  } else if (!previous && rating === 'easy' && correctness === 'correct') {
    stability = days = KNOWN_DAYS;
  } else {
    const { growth, minimum, ease } = SUCCESS[rating];
    stability += growth * Math.min(2 * stability, survived);
    difficulty *= ease;
    days = sameDay ? 1 : Math.max(minimum, Math.round(stability));
  }
  days = Math.min(MAX_DAYS, days);
  stability = Math.min(MAX_DAYS, Math.max(0.5, stability));
  difficulty = Math.min(10, Math.max(1, difficulty));
  return { stability: Number(stability.toFixed(2)), difficulty: Number(difficulty.toFixed(2)), due_at: dateAfter(days, now), lapses, days };
}
