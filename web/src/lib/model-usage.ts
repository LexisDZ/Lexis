/** What the connected service counted, by day. Only on this device, not part of a backup. */
import { localDate } from './local-content';
import type { Usage } from './model-router';

const KEY = 'lexis-ai-usage', PRICE = 'lexis-ai-price', KEEP = 62;
export interface DayUsage extends Usage { calls: number; }
type Days = Record<string, DayUsage>;
function read(): Days {
  try { const days = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return days && typeof days === 'object' ? days : {}; } catch { return {}; }
}
export function countUsage(usage: Usage | null): void {
  try {
    const days = read(), day = days[localDate()] ??= { calls: 0, input: 0, output: 0 };
    day.calls++; day.input += usage?.input ?? 0; day.output += usage?.output ?? 0;
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(days).sort(([a], [b]) => b.localeCompare(a)).slice(0, KEEP))));
  } catch { /* Only a counter. */ }
}
function sum(days: DayUsage[]): DayUsage {
  return days.reduce((all, day) => ({ calls: all.calls + day.calls, input: all.input + day.input, output: all.output + day.output }), { calls: 0, input: 0, output: 0 });
}
export function usageSummary(): { today: DayUsage; month: DayUsage } {
  const days = read(), today = localDate();
  return { today: sum([days[today]].filter(Boolean)), month: sum(Object.entries(days).filter(([day]) => day.startsWith(today.slice(0, 7))).map(([, day]) => day)) };
}
/** Price per million tokens, typed in by the learner from the service's own page; the app knows no prices. */
export interface Price { input: number; output: number; }
export function loadPrice(): Price {
  try { const price = JSON.parse(localStorage.getItem(PRICE) ?? 'null'); if (Number.isFinite(price?.input) && Number.isFinite(price?.output)) return price; } catch {}
  return { input: 0, output: 0 };
}
export function savePrice(price: Price): void { try { localStorage.setItem(PRICE, JSON.stringify(price)); } catch {} }
export const costOf = (usage: Usage, price: Price) => (usage.input * price.input + usage.output * price.output) / 1_000_000;
