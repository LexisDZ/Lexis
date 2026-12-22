import { Capacitor, registerPlugin } from '@capacitor/core';
import { localDate } from './local-content';
/** One alarm a day at a set time. The phone sets the next one itself and stays quiet on days already practised. */
export const nativeReminder = registerPlugin<{
  schedule(options: { at: number; daily?: boolean }): Promise<void>;
  cancel(): Promise<void>;
  status(): Promise<{ at: number; daily?: boolean }>;
  /** What the next notification should know: the last day practised and a line about the lesson. */
  note(options: { day?: string; text?: string }): Promise<void>;
}>('LearningReminder');
export const canRemind = () => Capacitor.isNativePlatform();
export function nextTime(time: string, now = new Date()): number {
  const [hour, minute] = time.split(':').map(Number), at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  if (at.getTime() <= now.getTime() + 60000) at.setDate(at.getDate() + 1);
  return at.getTime();
}
export function tellReminder(options: { studied?: boolean; text?: string }): void {
  if (canRemind()) nativeReminder.note({ ...(options.studied ? { day: localDate() } : {}), ...(options.text ? { text: options.text } : {}) }).catch(() => {});
}
