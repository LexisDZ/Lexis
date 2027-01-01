/**
 * When the agent speaks first: at most one line a day on the home screen, for a reason the device can see in the
 * records. The words are written here, so it needs no model and claims nothing that was not counted.
 */
import type { StepKind } from './learning-extension';
import { activeDays, quietNow } from './habits';
import { isCurrent } from './learner-memory';
import { daysBetween, localDate } from './local-content';
import type { LocalState } from './local-store';

type Records = Pick<LocalState, 'attempts' | 'extension'>;

export interface Nudge { id: string; text: string; /** What tapping leads to: something said to the agent, or a part of the app. */ reply: { label: string; ask?: string; step?: StepKind | 'plan' | 'about' }; }
const OFF = 'lexis-nudge-off', SEEN = 'lexis-nudge-seen';
/** The last days before an exam are worth a word of their own. */
const CLOSE = 10, WEEKS = 14, MISSES = 3;

/** The most useful thing to say today, or nothing. `seen` holds what was put away. */
export function nudgeOf(state: Records, seen: Set<string> = new Set(), today = localDate(), hour = new Date().getHours()): Nudge | null {
  const { extension } = state, found: Nudge[] = [];
  if (!extension) return null;
  const { deadline } = extension.profile;
  if (deadline && deadline.date < today) found.push({ id: 'goal-over:' + deadline.date, text: `“${deadline.label}”的日子过了，怎么样？接下来想学什么？`, reply: { label: '说说接下来', ask: `“${deadline.label}”已经结束了，帮我定一个新目标。` } });
  const past = extension.memory?.facts?.find((fact) => !isCurrent(fact, today));
  if (past) found.push({ id: 'fact-over:' + past.id, text: `我还记着“${past.text}”，应该已经过了。要忘掉吗？`, reply: { label: '去看看', step: 'about' } });
  // Not on the day the learner said so themself.
  if (deadline && deadline.date >= today && deadline.since !== today) { const left = daysBetween(today, deadline.date); if (left <= CLOSE && left > 0) found.push({ id: `goal-near:${deadline.date}:${quietNow(deadline, today)}`, text: `离“${deadline.label}”还有 ${left} 天。${quietNow(deadline, today) ? '这几天只复习，不加新词。' : ''}`, reply: { label: '看看计划', step: 'plan' } }); }
  // One word missed again and again: the learner may not have noticed that it is the same one.
  const since = Date.now() - WEEKS * 86400000, missed = new Map<string, number>(), latest = new Map<string, string>();
  for (let at = state.attempts.length - 1; at >= 0 && Date.parse(state.attempts[at].created_at) >= since; at--) { const a = state.attempts[at]; if (a.phase !== 'reconstruction' && a.gap_days && (a.rating === 'again' || a.correctness === 'incorrect')) { missed.set(a.word, (missed.get(a.word) ?? 0) + 1); if (!latest.has(a.word)) latest.set(a.word, a.created_at); } }
  const worst = [...missed].filter(([word, count]) => count >= MISSES && !Object.hasOwn(extension.known ?? {}, word)).sort((a, b) => b[1] - a[1])[0];
  if (worst) found.push({ id: `missed:${worst[0]}:${latest.get(worst[0])}`, text: `${worst[0]} 这两周忘了 ${worst[1]} 次。要不要换个办法记？`, reply: { label: '换个办法', ask: `${worst[0]} 我这两周忘了 ${worst[1]} 次，教我一个记住它的办法，再给两个例句。` } });
  // Evening, a row of days, and nothing done yet.
  const days = activeDays({ attempts: state.attempts.slice(-400), extension }), before = (back: number) => { const date = new Date(today + 'T12:00:00'); date.setDate(date.getDate() - back); return localDate(date); };
  if (hour >= 20 && !days.has(today) && !Object.values(extension.memory?.read ?? {}).some((at) => localDate(new Date(at)) === today) && [1, 2, 3].every((back) => days.has(before(back)))) found.push({ id: 'row:' + today, text: '今天还没学。五分钟背几个词，连着的天数就不会断。', reply: { label: '背五分钟', step: 'words' } });
  return found.find((item) => !seen.has(item.id)) ?? null;
}
const read = (): string[] => { try { const list = JSON.parse(localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(list) ? list : []; } catch { return []; } };
export const nudgesOn = () => { try { return localStorage.getItem(OFF) !== '1'; } catch { return true; } };
export function setNudges(on: boolean): void { try { localStorage.setItem(OFF, on ? '0' : '1'); } catch {} }
/** One a day: after one was put away or followed, the next waits for tomorrow. */
export function todaysNudge(state: Records): Nudge | null {
  if (!nudgesOn()) return null;
  const list = read();
  return list.includes('day:' + localDate()) ? null : nudgeOf(state, new Set(list));
}
export function nudgeSeen(id: string): void { try { localStorage.setItem(SEEN, JSON.stringify([...read().filter((item) => !item.startsWith('day:')), id, 'day:' + localDate()].slice(-200))); } catch {} }
