/**
 * How many cards fit the time the learner set aside, and in what order they come.
 * Pure: the queue, the session and the tests share these rules.
 */
import { isNewWord } from './agent-learning-contracts';
import type { VocabularyTask } from './local-content';
import { RELEARN_LAG } from './relearning';
import type { AttemptRecord, LearningQueue, LearningQueueItem, TaskType } from './types';

export const MIN_ROUND = 4;
/** Longer plans become several rounds, so one interruption never costs much. */
export const MAX_ROUND = 60;

/** Seconds per card until this learner's own times are known. Product estimates, not measurements. */
const TYPICAL: Record<VocabularyTask, number> = { meaning_to_form: 20, form_to_meaning: 15, collocation: 45 };
/** Recorded times stop when the answer is shown; reading it and rating come on top. */
const FEEDBACK = 6;
const ENOUGH = 10, RECENT = 40;

export type CardSeconds = Record<VocabularyTask, number>;
/** A first meeting that was read, not answered: its time says nothing about how long a question takes. */
const studied = (a: AttemptRecord) => a.rating === 'again' && !a.response && a.gap_days === undefined;
/** The learner's own middle time per task type, which one card left open for minutes cannot distort. */
export function cardSeconds(attempts: AttemptRecord[]): CardSeconds {
  const of = (task: VocabularyTask) => {
    const times = attempts.filter((a) => a.task_type === task && a.phase !== 'reconstruction' && a.latency_ms !== null && !studied(a)).slice(-RECENT).map((a) => a.latency_ms! / 1000).sort((a, b) => a - b);
    return times.length < ENOUGH ? TYPICAL[task] : Math.min(90, Math.max(10, Math.round(times[Math.floor(times.length / 2)] + FEEDBACK)));
  };
  return { meaning_to_form: of('meaning_to_form'), form_to_meaning: of('form_to_meaning'), collocation: of('collocation') };
}
/** A new word is asked twice on its first day. */
export function itemSeconds(seconds: CardSeconds, task: TaskType, isNew: boolean): number {
  return (seconds[task as VocabularyTask] ?? seconds.meaning_to_form) * (isNew ? 2 : 1);
}

/** How many recalls fit in the time. */
export const roundSize = (minutes: number, seconds: CardSeconds) => Math.max(MIN_ROUND, Math.min(MAX_ROUND, Math.floor(minutes * 60 / seconds.meaning_to_form)));
/** Hands out places in a round until its time is used up. */
export function roundRoom(minutes: number, seconds: CardSeconds) {
  let left = minutes * 60, cards = 0;
  return (task: TaskType, isNew = false): boolean => {
    const cost = itemSeconds(seconds, task, isNew);
    if (cards >= MAX_ROUND || (cards >= MIN_ROUND && cost > left)) return false;
    left -= cost; cards++;
    return true;
  };
}

/**
 * Reviews first, then new words, with just enough reviews kept behind them for
 * each new word to come back `RELEARN_LAG` cards later. Without those a missed
 * new word would have no room left in the round, and its first real recall would
 * wait for another day. The reviews kept back are the least urgent ones.
 */
export function arrangeRound(reviews: LearningQueueItem[], fresh: LearningQueueItem[]): LearningQueueItem[] {
  if (!fresh.length) return reviews;
  // New words serve as each other's gap; beyond that number the first retries push the last new words to the very end.
  const needed = fresh.length > RELEARN_LAG + 1 ? RELEARN_LAG : RELEARN_LAG + 1 - fresh.length;
  const behind = Math.min(reviews.length, needed);
  const split = reviews.length - behind;
  return [...reviews.slice(0, split), ...fresh, ...reviews.slice(split)];
}

/**
 * Puts the planner's words into the new-word places still ahead. It answers while
 * the learner is already practising, so a card reached or answered never changes,
 * and neither does a word the learner asked for.
 */
export function placeNewWords(queue: LearningQueue, picks: LearningQueueItem[], settled: (item: LearningQueueItem, at: number) => boolean): LearningQueue {
  const open = queue.items.flatMap((item, at) => isNewWord(item) && !item.asked && !settled(item, at) ? [at] : []);
  const taken = new Set(queue.items.filter((_, at) => !open.includes(at)).map((item) => item.card.word));
  const waiting = [...picks, ...open.map((at) => queue.items[at]), ...(queue.new_candidates ?? [])]
    .filter((item) => !taken.has(item.card.word) && Boolean(taken.add(item.card.word)));
  const items = [...queue.items];
  open.forEach((at, index) => { items[at] = waiting[index]; });
  return { ...queue, items, new_candidates: waiting.slice(open.length) };
}
