import { dateAfter } from './local-content';
import type { AttemptRecord, Rating, WordProgress } from './types';

export const SCHEDULER_VERSION = 'evidence-v1';
const FACTORS: Record<Rating, [number, number, number]> = {
  again: [0, 1.25, 0], hard: [0.65, 1.08, 1], good: [1, 0.96, 3], easy: [1.45, 0.88, 7],
};
// A versioned heuristic, not an upstream FSRS implementation or mastery test.
export function schedule(previous: WordProgress | undefined, rating: Rating, correctness: AttemptRecord['correctness'], now = new Date()) {
  const [stabilityFactor, difficultyFactor, minimum] = FACTORS[rating];
  const oldStability = previous?.stability || 1;
  const oldDifficulty = previous?.difficulty ?? 5;
  let stability = Math.max(0.5, oldStability * (1 + stabilityFactor));
  let difficulty = Math.min(10, Math.max(1, oldDifficulty * difficultyFactor));
  let days = Math.min(3650, Math.max(minimum, Math.round(stability)));
  let lapses = previous?.lapses ?? 0;
  if (correctness === 'incorrect') {
    days = 0; stability = Math.max(0.5, oldStability * 0.5);
    difficulty = Math.min(10, oldDifficulty + 0.5); lapses += 1;
  } else if (correctness === 'partial') {
    days = Math.min(days, 1); difficulty = Math.min(10, oldDifficulty + 0.25);
  } else if (rating === 'again') { days = 0; lapses += 1; }
  return { stability: Number(stability.toFixed(2)), difficulty: Number(difficulty.toFixed(2)), due_at: dateAfter(days, now), lapses, days };
}
