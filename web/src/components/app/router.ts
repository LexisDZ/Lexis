'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Looking } from '@/lib/coach';
import type { ActivityId } from '../practice/activities';
import { onBack } from './back';

export type Tab = 'today' | 'reading' | 'library';
export type Route =
  | { name: Tab }
  | { name: 'session' }
  | { name: 'practice' }
  | { name: 'activity'; activity: ActivityId }
  | { name: 'conversation'; scene?: string; about?: string }
  | { name: 'listen' } | { name: 'letter' }
  | { name: 'assistant'; ask?: string; looking?: Looking }
  | { name: 'about' }
  | { name: 'material'; text?: string }
  | { name: 'placement' }
  | { name: 'mistakes' }
  | { name: 'reader'; source: 'builtin' | 'personal'; id: string }
  | { name: 'add-words' } | { name: 'review-words' }
  | { name: 'settings' } | { name: 'companion' } | { name: 'icons' } | { name: 'voice' } | { name: 'plan' } | { name: 'records' } | { name: 'review' } | { name: 'models' } | { name: 'data' } | { name: 'help' };

export const TAB_ROOTS: ReadonlyArray<Route['name']> = ['today', 'reading', 'library'];

const HOME: Route = { name: 'today' };

/**
 * Navigation backed by the real history stack, so the top-bar back button, the
 * browser and Android's system back all agree. Depth 0 is always Today, and a tab
 * root always sits at depth 1, so back from any tab lands on Today before leaving.
 */
export function useRouter() {
  const [route, setRoute] = useState<Route>(HOME);
  const depth = useRef(0);
  const pendingTab = useRef<Route | null>(null);
  const scroll = useRef(new Map<number, number>());

  const write = useCallback((mode: 'push' | 'replace', next: Route, nextDepth: number) => {
    const state = { ...window.history.state, lexis: { route: next, depth: nextDepth } };
    if (mode === 'push') window.history.pushState(state, '');
    else window.history.replaceState(state, '');
    depth.current = nextDepth;
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    // A reload always restarts at Today: in-memory screen state does not survive it.
    write('replace', HOME, 0);
    const onPop = (event: PopStateEvent) => {
      const saved = event.state?.lexis as { route: Route; depth: number } | undefined;
      if (pendingTab.current) {
        const tab = pendingTab.current;
        pendingTab.current = null;
        write('replace', tab, saved?.depth ?? 1);
        return;
      }
      const nextDepth = saved?.depth ?? 0;
      depth.current = nextDepth;
      setRoute(saved?.route ?? HOME);
      const top = scroll.current.get(nextDepth) ?? 0;
      requestAnimationFrame(() => window.scrollTo({ top, behavior: 'instant' }));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [write]);

  const push = useCallback((next: Route) => {
    scroll.current.set(depth.current, window.scrollY);
    write('push', next, depth.current + 1);
  }, [write]);

  const back = useCallback(() => {
    if (depth.current > 0) window.history.back();
  }, []);

  useEffect(() => onBack(() => { if (!depth.current) return false; window.history.back(); return true; }), []);

  /** The next part of a lesson takes the place of the last one, so that back always leads home. */
  const replace = useCallback((next: Route) => { if (depth.current) write('replace', next, depth.current); else write('push', next, 1); }, [write]);
  const home = useCallback(() => { if (depth.current) window.history.go(-depth.current); }, []);

  const switchTab = useCallback((tab: Tab) => {
    const target = { name: tab } as Route;
    scroll.current.clear();
    if (tab === 'today') {
      if (depth.current > 0) window.history.go(-depth.current);
      else window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (depth.current === 0) {
      write('push', target, 1);
    } else if (depth.current === 1) {
      write('replace', target, 1);
    } else {
      // Unwind to the tab-root slot first; onPop finishes the switch.
      pendingTab.current = target;
      window.history.go(-(depth.current - 1));
    }
  }, [write]);

  return { route, push, replace, back, home, switchTab };
}
export type Router = ReturnType<typeof useRouter>;
