/**
 * Cards to put between a miss and asking again. Longer gaps within a sitting hold
 * better a week later (Karpicke & Bauernschmidt 2011: 49%, 64% and 75% for about 5,
 * 10 and 30 trials), but a miss needs an answer the learner has not lost yet, so 10.
 */
export const RELEARN_LAG = 10;
/** With fewer cards than this left, asking again would only echo the answer just shown. */
export const RELEARN_MIN = 4;

/**
 * Where a missed target goes back into the running round: an index in the queue,
 * or null to leave it for the next round, where the queue keeps a place for it. `index` is the card just missed and
 * `total` the current queue length, so `total - index - 1` cards are still ahead.
 * The daily try limit is the scheduler's job, not this function's.
 */
export function relearnPosition(index: number, total: number): number | null {
  const ahead = total - index - 1;
  return ahead < RELEARN_MIN ? null : index + 1 + Math.min(RELEARN_LAG, ahead);
}
