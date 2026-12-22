'use client';
import { useCallback, useEffect, useState } from 'react';
import { getEvidence, getMistakes } from '@/lib/api';
import { delayedTasks, getLearningHub } from '@/lib/learning-hub';
import { localDate } from '@/lib/local-content';
import { loadModelConfig } from '@/lib/model-connection';
import { dueMistakes } from '@/lib/today-tasks';
import { emptyExtension, type LearnerProfile } from '@/lib/learning-extension';

/** Hides the bottom nav and sticky bars while the on-screen keyboard is up. */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    let fullHeight = window.innerHeight;
    const update = () => {
      const active = document.activeElement;
      const editing = active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && !['checkbox', 'file'].includes(active.type));
      const height = viewport?.height ?? window.innerHeight;
      if (!editing && height >= fullHeight - 120) fullHeight = window.innerHeight;
      setOpen(editing && fullHeight - height > 120);
    };
    viewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      viewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return open;
}

export interface Overview {
  dueDelayed: number;
  dueMistakes: number;
  pendingWords: number;
  records: number;
  mistakes: number;
  profile: LearnerProfile;
}
const EMPTY: Overview = { dueDelayed: 0, dueMistakes: 0, pendingWords: 0, records: 0, mistakes: 0, profile: emptyExtension().profile };

/** Counts behind Today and the Practice hub. Re-read on every route change so they never go stale. */
export function useOverview(routeKey: string) {
  const [overview, setOverview] = useState<Overview>(EMPTY);
  const refresh = useCallback(async () => {
    const [hub, delayed, mistakes, evidence] = await Promise.all([getLearningHub(), delayedTasks(), getMistakes(), getEvidence()]);
    const today = localDate();
    setOverview({
      dueDelayed: delayed.filter((task) => task.ready).length,
      dueMistakes: dueMistakes(mistakes, hub.extension.events, today).length,
      pendingWords: hub.extension.catalog.filter((word) => !word.reviewed).length,
      records: evidence.reduce((sum, item) => sum + item.objective_attempts, 0),
      mistakes: mistakes.length,
      profile: hub.extension.profile,
    });
  }, []);
  useEffect(() => { refresh().catch(() => {}); }, [routeKey, refresh]);
  return { overview, refreshOverview: refresh };
}

/** Whether online AI is configured, so AI entry points can offer setup instead of failing on tap. */
export function useAiEnabled() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    loadModelConfig().then((config) => { if (live) setEnabled(config.enabled); }).catch(() => { if (live) setEnabled(false); });
    return () => { live = false; };
  }, []);
  return enabled;
}
