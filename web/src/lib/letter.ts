/**
 * Once a week, one page about the week that ended: what stuck, what was hard, what comes next. Everything in it is
 * counted on the device, so it needs no model and promises nothing.
 */
import type { LearningExtension } from './learning-extension';
import { activeDays, learntWords, paceOf } from './habits';
import { activeNotes } from './learner-memory';
import { localDate } from './local-content';
import type { AttemptRecord, MistakeRecord, WordProgress } from './types';

type Records = { attempts: AttemptRecord[]; extension: LearningExtension };
const SEEN = 'lexis-letter-seen';
const shift = (day: string, by: number) => { const date = new Date(day + 'T12:00:00'); date.setDate(date.getDate() + by); return localDate(date); };
/** The Monday of a day's week. */
export const weekStart = (day: string) => shift(day, -((new Date(day + 'T12:00:00').getDay() + 6) % 7));

export interface Letter {
  from: string; to: string; days: number;
  /** Words met for the first time, and those of them still there on a later day. */
  learnt: string[]; held: string[];
  /** Recalled after a day or more, this week and the one before. */
  kept: { tries: number; share: number }; before: { tries: number; share: number };
  /** Missed at least twice after a gap. */
  hard: string[]; articles: number; talks: number; corrections: number;
  next: { due: number; newWords: number; minutes: number; focus: string[]; deadline?: { label: string; daysLeft: number; learnt: number; target: number } };
}
export function letterOf({ attempts, extension, mistakes, progress }: Records & { mistakes: MistakeRecord[]; progress: Record<string, WordProgress> }, today = localDate()): Letter {
  const to = shift(weekStart(today), -1), from = shift(to, -6), day = (at: string) => localDate(new Date(at)), inside = (at: string, start = from, end = to) => day(at) >= start && day(at) <= end;
  const first = new Map<string, string>(), asked = attempts.filter((a) => a.phase !== 'reconstruction' && a.task_type !== 'reading_retelling');
  for (const a of asked) if (!first.has(a.word)) first.set(a.word, day(a.created_at));
  const learnt = [...first].filter(([, at]) => at >= from && at <= to).map(([word]) => word), passed = (a: AttemptRecord) => a.rating !== 'again' && a.correctness !== 'incorrect' && !a.hints_used;
  const spaced = (start: string, end: string) => asked.filter((a) => a.gap_days && a.task_type !== 'collocation' && inside(a.created_at, start, end)), share = (list: AttemptRecord[]) => ({ tries: list.length, share: list.length ? list.filter(passed).length / list.length : 0 });
  const week = spaced(from, to), held = new Set(week.filter(passed).map((a) => a.word)), missed = new Map<string, number>();
  for (const a of week) if (!passed(a) && !a.hints_used) missed.set(a.word, (missed.get(a.word) ?? 0) + 1);
  const talks = new Set((extension.tutor ?? []).filter((item) => item.agent === 'conversation_tutor' && inside(item.created_at)).map((item) => day(item.created_at))), { deadline } = extension.profile, pace = paceOf(extension, learntWords(progress), today), sunday = shift(weekStart(today), 6);
  return {
    from, to, days: [...activeDays({ attempts, extension })].filter((at) => at >= from && at <= to).length,
    learnt, held: learnt.filter((word) => held.has(word)), kept: share(week), before: share(spaced(shift(from, -7), shift(from, -1))),
    hard: [...missed].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).map(([word]) => word).slice(0, 6),
    articles: Object.values(extension.memory?.read ?? {}).filter((at) => inside(at)).length, talks: talks.size, corrections: mistakes.filter((item) => inside(item.created_at)).length,
    next: { due: new Set(Object.values(progress).filter((item) => item.due_at <= sunday && !Object.hasOwn(extension.known ?? {}, item.word)).map((item) => item.word)).size, newWords: extension.profile.newLimit, minutes: extension.profile.dailyMinutes, focus: activeNotes(extension.memory).map((note) => note.title), ...(deadline && pace ? { deadline: { label: deadline.label, daysLeft: pace.daysLeft, learnt: pace.learnt, target: pace.target } } : {}) },
  };
}
/** From Monday on, for a week in which anything was practised, until it was opened. */
export function letterWaiting(records: Records, today = localDate()): boolean {
  try { if (localStorage.getItem(SEEN) === weekStart(today)) return false; } catch { return false; }
  const to = shift(weekStart(today), -1), from = shift(to, -6);
  return [...activeDays(records)].filter((at) => at >= from && at <= to).length >= 2;
}
export function letterSeen(today = localDate()): void { try { localStorage.setItem(SEEN, weekStart(today)); } catch {} }
