import { Capacitor, registerPlugin } from '@capacitor/core';
/** Text handed over by another Android app, through "share" or the menu on selected text. Read once. */
const shared = registerPlugin<{ take(): Promise<{ text: string }> }>('SharedText');
export async function takeShared(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return '';
  return (await shared.take().catch(() => ({ text: '' }))).text.trim();
}
