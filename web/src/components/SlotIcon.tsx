'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { tinyUrl } from '@/lib/companions';
import { ICON_PLACES, type IconPlace } from '@/lib/icons';
import { loadIcons } from '@/lib/icon-pictures';
import { AppIcon } from './AppIcon';
import { useCompanion } from './companion/useCompanion';

const NONE: Record<string, string> = {};
let own = NONE, asked = false;
const listeners = new Set<() => void>();
export function showIcons(icons: Record<string, string>): void { own = icons; listeners.forEach((listener) => listener()); }
export function useOwnIcons(): Record<string, string> {
  useEffect(() => { if (!asked) { asked = true; loadIcons().then(showIcons).catch(() => { asked = false; }); } }, []);
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => own, () => NONE);
}

/** The icon of a place: the learner's own picture, else the character's tiny figure, else the app's line icon. */
export function SlotIcon({ place, size = 23 }: { place: IconPlace; size?: number }) {
  const mine = useOwnIcons()[place], who = useCompanion(), usual = ICON_PLACES[place];
  if (mine) return <span className="slot-icon own" style={{ width: size, height: size }}><img src={mine} alt="" draggable={false} /></span>;
  if (who && !who.plainIcons) return <span className="slot-icon tiny" style={{ width: size, height: size }}><img src={tinyUrl(who.companion.id, usual.tiny)} alt="" draggable={false} /></span>;
  return <AppIcon name={usual.icon} size={size} />;
}
