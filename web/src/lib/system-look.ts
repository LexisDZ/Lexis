import { Capacitor, registerPlugin } from '@capacitor/core';
import { localDate } from './local-content';

export const systemLook = registerPlugin<{
  apply(options: { dark: boolean }): Promise<void>;
  /** Keeps the screen lit while something plays. */
  keepOn(options: { on: boolean }): Promise<void>;
  /** What the home screen widget shows until the day is over. */
  widget(options: { day: string; minutes: number; title: string }): Promise<void>;
  /** The icon on the home screen, put on when the app is left: a character's name, or empty for the app's own. */
  icon(options: { name: string }): Promise<void>;
  /** Asks the launcher to put a second icon with this picture on the home screen. */
  pin(options: { picture: string }): Promise<{ asked: boolean }>;
}>('SystemLook');

let lock: { release(): Promise<void> } | null = null;
export async function keepAwake(on: boolean): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) { await systemLook.keepOn({ on }); return; }
    if (!on) { await lock?.release(); lock = null; return; }
    lock ??= await (navigator as unknown as { wakeLock?: { request(kind: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null;
  } catch { /* The screen goes dark as usual. */ }
}
let shown = '';
/** Tells the widget, when there is one, what is left of today. */
export function tellWidget(minutes: number, title: string): void {
  if (!Capacitor.isNativePlatform()) return;
  const next = { day: localDate(), minutes, title: title.slice(0, 40) }, key = JSON.stringify(next);
  if (key === shown) return;
  shown = key;
  systemLook.widget(next).catch(() => {});
}
let worn: string | null = null;
/** The home screen icon follows the character; in a browser the tab's icon does. */
export function wearIcon(name: string, picture: string): void {
  if (name === worn) return;
  worn = name;
  if (Capacitor.isNativePlatform()) { systemLook.icon({ name }).catch(() => { worn = null; }); return; }
  const link = document.querySelector<HTMLLinkElement>('link[rel=icon]') ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
  link.href = picture;
}
