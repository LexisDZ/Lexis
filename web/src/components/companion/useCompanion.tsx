'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { activeCompanion, avatarUrl, loadCompanion, pictureUrl, saveCompanion, type ActiveCompanion, type CompanionChoice, type CompanionId, type Form } from '@/lib/companions';
import type { Looking } from '@/lib/coach';
import { wearIcon } from '@/lib/system-look';

/** The first paint reads this copy, before the records are open; `layout.tsx` does the same. */
const LOOK = 'lexis-companion';
let active: ActiveCompanion | null = null, chosen: CompanionChoice | undefined, asked = false;
const listeners = new Set<() => void>();

/** Everywhere at once: colours, the figure and the agent's screen follow the same choice. */
export function showCompanion(choice: CompanionChoice | undefined): void {
  chosen = choice;
  active = activeCompanion({ companion: choice });
  const id = active?.companion.id;
  if (id) document.documentElement.dataset.companion = id; else delete document.documentElement.dataset.companion;
  try { if (id) localStorage.setItem(LOOK, id); else localStorage.removeItem(LOOK); } catch {}
  const worn = active && !active.keepLauncher ? active.companion.id : '';
  wearIcon(worn, worn ? avatarUrl(worn) : '/icon.svg');
  listeners.forEach((listener) => listener());
}
/** Shown at once and stored behind it; what could not be stored goes back to how it was. */
export async function changeCompanion(patch: Partial<CompanionChoice>): Promise<void> {
  const before = chosen;
  showCompanion({ id: '', ...before, ...patch });
  try { showCompanion(await saveCompanion(patch)); } catch (reason) { showCompanion(before); throw reason; }
}
export function useCompanion(): ActiveCompanion | null {
  useEffect(() => { if (!asked) { asked = true; loadCompanion().then(showCompanion).catch(() => { asked = false; }); } }, []);
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => active, () => null);
}

/** One picture of a character. The next one is loaded before it takes the place of the last, so nothing flickers. */
export function Figure({ id, form, pose, className = '' }: { id: CompanionId; form: Form; pose: string; className?: string }) {
  const url = pictureUrl(id, form, pose), [shown, setShown] = useState(url);
  useEffect(() => {
    let live = true;
    const image = new Image();
    image.src = url;
    image.decode().catch(() => {}).then(() => { if (live) setShown(url); });
    return () => { live = false; };
  }, [url]);
  return <img className={`figure ${form} ${className}`} src={shown} alt="" draggable={false} data-pose={pose} />;
}

let inView: Looking | null = null;
/** Tells the figure what the learner has in front of them, so that a tap can ask about it. Nothing while a question is open. */
export function useLookingAt(looking: Looking | null): void {
  useEffect(() => { inView = looking; return () => { if (inView === looking) inView = null; }; });
}
export const lookingNow = (): Looking | undefined => inView ?? undefined;
