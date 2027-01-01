/**
 * How long a part of the lesson takes this learner. The home screen promises minutes, so they are counted from what
 * the part holds (articles, exchanges, words) and the learner's own pace, and from product estimates until that is known.
 */
import type { LearningExtension, StepKind } from './learning-extension';
import { localDate } from './local-content';

type Counted = Exclude<StepKind, 'words' | 'read'>;
export interface Speeds { /** Words read in a minute, with the odd look-up. */ wpm: number; /** Seconds for one of each. */ seconds: Record<Counted, number>; }
const TYPICAL: Speeds = { wpm: 90, seconds: { talk: 35, listening: 14, speaking: 30, writing: 110, delayed: 14, mistake: 45 } };
/** Reading the answer and moving on, which the recorded time does not hold. */
const AFTER = 4, ENOUGH = 5, RECENT = 30;
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

export function speedsOf(extension: Pick<LearningExtension, 'events' | 'tutor' | 'speed'>): Speeds {
  const seconds = { ...TYPICAL.seconds };
  for (const kind of ['listening', 'speaking', 'writing', 'delayed', 'mistake'] as const) {
    const times = extension.events.filter((event) => event.activity === kind && event.duration_ms > 0).slice(-RECENT).map((event) => event.duration_ms / 1000);
    if (times.length >= ENOUGH) seconds[kind] = Math.round(within(middle(times) + AFTER, TYPICAL.seconds[kind] / 3, TYPICAL.seconds[kind] * 4));
  }
  // An exchange is timed from one answer to the next; a longer silence was a break.
  const said = (extension.tutor ?? []).filter((item) => item.agent === 'conversation_tutor').slice(-RECENT).map((item) => Date.parse(item.created_at));
  const gaps = said.slice(1).map((at, index) => (at - said[index]) / 1000).filter((gap) => gap > 0 && gap < 240);
  if (gaps.length >= ENOUGH) seconds.talk = Math.round(within(middle(gaps), 12, 120));
  const speed = extension.speed ?? [];
  return { wpm: speed.length >= 2 ? Math.round(within(middle(speed), 40, 260)) : TYPICAL.wpm, seconds };
}
/** Half a minute on top for the question at the end. */
export const readingMinutes = (words: number, wpm: number) => words / wpm + 0.5;
/** Adds one reading; a page left open or scrolled through says nothing. */
export function withReading(speed: number[] | undefined, words: number, ms: number): number[] | undefined {
  const wpm = Math.round(words / (ms / 60000));
  return words >= 50 && wpm >= 20 && wpm <= 400 ? [...speed ?? [], wpm].slice(-10) : speed;
}

/** When each part last had its turn before today: done, or on the list and left out. */
export function lastDone(extension: LearningExtension, today = localDate()): Partial<Record<StepKind, string>> {
  const last: Partial<Record<StepKind, string>> = {}, note = (kind: StepKind, at: string) => { if (localDate(new Date(at)) < today && at > (last[kind] ?? '')) last[kind] = at; };
  for (const at of Object.values(extension.memory?.read ?? {})) note('read', at);
  for (const event of extension.events) note(event.activity === 'reading' ? 'read' : event.activity as StepKind, event.created_at);
  for (const item of extension.tutor ?? []) if (item.agent === 'conversation_tutor') note('talk', item.created_at);
  const { lesson } = extension, turn = (kind: StepKind, day: string) => { if (day < today && day > (last[kind] ?? '').slice(0, 10)) last[kind] = day; };
  for (const [kind, day] of Object.entries(lesson?.turns ?? {})) turn(kind as StepKind, day);
  if (lesson && lesson.day < today) for (const step of lesson.steps) turn(step.kind, lesson.day);
  return last;
}
