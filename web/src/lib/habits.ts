/** What the learner's own records say, counted on the device: days in a row, what is kept over time, and how firm each word is. */
import { daysBetween, firmWords, gapDays, localDate } from './local-content';
import type { Deadline, LearningExtension } from './learning-extension';
import type { AttemptRecord, WordProgress } from './types';

type Records = { attempts: AttemptRecord[]; extension: LearningExtension };
export function activeDays({ attempts, extension }: Records): Set<string> {
  const days = new Set([...attempts, ...extension.events, ...(extension.tutor ?? []).filter((item) => item.agent === 'conversation_tutor')].map((item) => localDate(new Date(item.created_at))));
  for (const day of extension.days ?? []) days.add(day);
  return days;
}
/** Days in a row up to today. A day not yet begun does not break the row. */
export function streak(days: Set<string>, today = localDate()): number {
  const date = new Date(today + 'T12:00:00');
  if (!days.has(today)) date.setDate(date.getDate() - 1);
  let count = 0;
  while (days.has(localDate(date))) { count++; date.setDate(date.getDate() - 1); }
  return count;
}

export interface Kept { label: string; tries: number; kept: number; }
const SPANS = [{ label: '1–2 天后', from: 1, to: 2 }, { label: '3–7 天后', from: 3, to: 7 }, { label: '1–4 周后', from: 8, to: 30 }, { label: '一个月后', from: 31, to: Infinity }];
/** How often a word was still there after a gap, from ordinary reviews and the separate checks alike. Hints count as not kept. */
export function retention({ attempts, extension }: Records): Kept[] {
  const last = new Map<string, string>(), tries: Array<{ gap: number; kept: boolean }> = [];
  for (const attempt of attempts) {
    if (attempt.phase === 'reconstruction' || (attempt.task_type !== 'meaning_to_form' && attempt.task_type !== 'form_to_meaning')) continue;
    const before = last.get(attempt.target_id), gap = attempt.gap_days ?? (before ? gapDays(before, new Date(attempt.created_at)) : 0);
    last.set(attempt.target_id, attempt.created_at);
    if (!before || gap < 1 || (!attempt.rating && attempt.correctness === 'unknown')) continue;
    tries.push({ gap, kept: attempt.rating !== 'again' && attempt.correctness !== 'incorrect' && attempt.hints_used === 0 });
  }
  for (const event of extension.events) if (event.activity === 'delayed' && event.delay_days) tries.push({ gap: event.delay_days, kept: event.correctness === 'correct' && event.hints === 0 });
  return SPANS.map(({ label, from, to }) => { const mine = tries.filter(({ gap }) => gap >= from && gap <= to); return { label, tries: mine.length, kept: mine.filter((item) => item.kept).length }; });
}

export type Firmness = 'known' | 'firm' | 'growing' | 'new' | 'waiting';
export const FIRMNESS: Record<Firmness, string> = { firm: '记牢了', growing: '快记住了', new: '刚开始记', waiting: '还没背', known: '早就会' };
/** By the interval the English form has earned so far; never a claim that a word is mastered. */
export function firmness({ attempts, extension, progress }: Records & { progress: Record<string, WordProgress> }): (word: string) => Firmness {
  const steady = firmWords(attempts), known = extension.known ?? {};
  return (word) => {
    if (Object.hasOwn(known, word)) return 'known';
    const form = progress[`word:${word}:meaning_to_form`];
    if (!form) return 'waiting';
    if (form.last_rating === 'again') return 'new';
    return form.stability >= 21 && steady.has(word) ? 'firm' : form.stability >= 5 ? 'growing' : 'new';
  };
}

/** Words whose form was asked at least once. */
export const learntWords = (progress: Record<string, WordProgress>) => Object.keys(progress).filter((id) => id.endsWith(':meaning_to_form')).length;
/** Pace towards a date: what was learnt since the goal was set, what is left, and how many new words a day that takes. */
export interface Pace { daysLeft: number; learnt: number; target: number; needed: number; /** Minutes a day that pace costs once reviews have built up. */ minutes: number; onTrack: boolean; }
/** The last days before the date are for reviews only. */
const QUIET_DAYS = 5;
/** Over a month one new word costs its first round and about five short reviews. */
export const minutesFor = (newWords: number) => Math.max(5, Math.round(newWords * 7 * 18 / 60));
/** A goal from before 0.8.0 does not say where it started: what is left of it then becomes the goal from here on. */
export function settledGoal(deadline: Deadline, met: number): Deadline { return deadline.from !== undefined ? deadline : { ...deadline, words: deadline.words > met ? deadline.words - met : deadline.words, from: met }; }
/** The last days before a date that was set long enough ago are for reviews only. A trip next week has no time for that. */
export const quietNow = (deadline: Deadline | undefined, today = localDate()) => Boolean(deadline?.since && deadline.date >= today && daysBetween(today, deadline.date) <= QUIET_DAYS && daysBetween(deadline.since, deadline.date) > QUIET_DAYS * 2);
export function paceOf(extension: LearningExtension, met: number, today = localDate()): Pace | null {
  const { newLimit } = extension.profile, deadline = extension.profile.deadline && settledGoal(extension.profile.deadline, met);
  if (!deadline || deadline.date < today) return null;
  const learnt = Math.max(0, met - (deadline.from ?? 0));
  const daysLeft = daysBetween(today, deadline.date), days = Math.max(1, daysLeft - (daysLeft > QUIET_DAYS * 2 ? QUIET_DAYS : 0)), left = Math.max(0, deadline.words - learnt);
  const needed = Math.ceil(left / days);
  return { daysLeft, learnt, target: deadline.words, needed, minutes: minutesFor(needed), onTrack: needed <= newLimit };
}
