/** Cards to put between a miss and asking again. Spaced retrieval beats massed; the exact number is our choice. */
export const RELEARN_LAG = 4;

/**
 * Where a missed target goes back into the running round: an index in the queue,
 * or null to leave it for the next round, where the queue keeps a place for it. `index` is the card just missed and
 * `total` the current queue length, so `total - index - 1` cards are still ahead.
 * The daily try limit is the scheduler's job, not this function's.
 */
export function relearnPosition(index: number, total: number): number | null {
  // Too few cards left to space the retry: asking at once would only echo the answer just shown.
  const position = index + 1 + RELEARN_LAG;
  return position <= total ? position : null;
}
