'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getEvidence, getMistakes } from '@/lib/api';
import { delayedTasks, getLearningHub } from '@/lib/learning-hub';
import { localDate } from '@/lib/local-content';
import { markArticleRead, reviewStatus } from '@/lib/learning-review';
import { loadModelConfig } from '@/lib/model-connection';
import { reviewSeen } from '@/lib/review-trigger';
import { dueMistakes } from '@/lib/today-tasks';
import type { AttemptRecord } from '@/lib/types';
import { emptyExtension, type LearnerProfile, type Lesson, type PracticeEvent, type StepKind } from '@/lib/learning-extension';
import { builtInArticles, difficultyFor, nextArticle } from '@/lib/articles';
import { doneCounts, doneToday } from '@/lib/daily-lesson';
import { backupDue } from '@/lib/auto-backup';
import { letterWaiting } from '@/lib/letter';
import { todaysNudge, type Nudge } from '@/lib/nudge';
import { wordsIn } from '@/lib/lookup';
import { packOrder } from '@/lib/word-packs';
import { lastDone, speedsOf, type Speeds } from '@/lib/timing';
import { loadNotice, type Notice } from '@/lib/day-agent';
import { activeDays, learntWords, paceOf, streak, type Pace } from '@/lib/habits';
import { useActiveClock } from '../useActiveClock';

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
  /** False until the first read, so nothing is decided about a new learner from placeholder zeros. */
  loaded: boolean;
  /** Why the first read did not work; the way to a backup must stay open then. */
  failed: string;
  dueDelayed: number;
  /** Checks that could be done right now, words of today's round included. */
  readyDelayed: number;
  dueMistakes: number;
  pendingWords: number;
  records: number;
  mistakes: number;
  /** Enough was learnt since the last review for the agent to start one. */
  reviewReady: boolean;
  /** A finished review the learner has not opened yet. */
  newReview: boolean;
  profile: LearnerProfile;
  aiEnabled: boolean;
  lesson: Lesson | null;
  /** Parts of today's lesson with a record from today. */
  done: Set<StepKind>;
  /** How many of each part were done today. */
  counts: ReturnType<typeof doneCounts>;
  /** A word was asked today. */
  recalledToday: boolean;
  events: PracticeEvent[];
  /** Different words asked so far, without those the learner marked as known. */
  met: number;
  /** When each part of a lesson was last done, and how long one of each takes this learner. */
  last: Partial<Record<StepKind, string>>;
  speeds: Speeds;
  streak: number;
  /** The last seven days, oldest first: whether anything was practised. */
  week: boolean[];
  pace: Pace | null;
  article: { source: 'builtin' | 'personal'; id: string; title: string; words: number } | null;
  notice: Notice | null;
  /** One thing the agent says first today. */
  nudge: Nudge | null;
  /** Last week's letter, until it was opened. */
  letter: boolean;
  /** A long history without a copy anywhere else. */
  backupDue: boolean;
  chatted: boolean;
  /** New words met today; they count against the daily number. */
  learntToday: number;
  /** Words first met today, for a talk after the round is over. */
  metToday: string[];
  /** Words the schedule brings back by tomorrow. */
  dueTomorrow: number;
  /** New words still in store. */
  stock: number;
}
const EMPTY: Overview = { loaded: false, failed: '', dueDelayed: 0, readyDelayed: 0, dueMistakes: 0, pendingWords: 0, records: 0, mistakes: 0, reviewReady: false, newReview: false, profile: emptyExtension().profile, aiEnabled: false, lesson: null, done: new Set(), counts: doneCounts(emptyExtension()), recalledToday: false, events: [], met: 0, last: {}, speeds: speedsOf({ events: [] }), streak: 0, week: [], pace: null, article: null, notice: null, nudge: null, letter: false, backupDue: false, chatted: false, learntToday: 0, metToday: [], dueTomorrow: 0, stock: 0 };

/** Words asked today for the first time; on a day without new ones, the last words that were asked. */
function metOn(attempts: AttemptRecord[], today: string): string[] {
  const first = new Map<string, string>();
  for (const attempt of attempts) if (attempt.phase !== 'reading_retelling' && !first.has(attempt.word)) first.set(attempt.word, localDate(new Date(attempt.created_at)));
  return [...first].filter(([, day]) => day === today).map(([word]) => word);
}
function firstMet(attempts: AttemptRecord[], today: string): string[] {
  const met = metOn(attempts, today);
  return met.length ? met : [...new Set(attempts.slice(-12).filter((attempt) => attempt.phase !== 'reading_retelling').map((attempt) => attempt.word))].slice(0, 5);
}
/** Counts behind Today and the practice list. Re-read on every route change so they never go stale. */
export function useOverview(routeKey: string) {
  const [overview, setOverview] = useState<Overview>(EMPTY);
  const refresh = useCallback(async () => {
    const [hub, delayed, mistakes, evidence, config, articles] = await Promise.all([getLearningHub(), delayedTasks(), getMistakes(), getEvidence(), loadModelConfig().catch(() => null), builtInArticles().catch(() => [])]);
    const today = localDate(), review = hub.extension.memory?.reviews.at(-1), { extension } = hub, days = activeDays(hub), lesson = extension.lesson?.day === today ? extension.lesson : null;
    const read = extension.memory?.read ?? {}, // Today's own article first, then others not read yet. A long text of the learner's own waits in the reading tab: it is no part of a lesson.
      unread = (extension.readings ?? []).filter((item) => !Object.hasOwn(read, item.id)), own = unread.find((item) => item.id === lesson?.article) ?? unread.find((item) => item.generation || wordsIn(item.text).length <= 500), ready = own ?? nextArticle(articles, extension.packs?.length ? extension.packs : packOrder(extension.profile.goal, extension.profile.level), read, difficultyFor(extension.profile.level, extension.placement?.words));
    const dueToday = new Set(Object.values(hub.progress).filter((item) => item.due_at <= today).map((item) => item.word));
    const daysAgo = (count: number) => { const date = new Date(); date.setDate(date.getDate() - count); return localDate(date); };
    setOverview({
      loaded: true, failed: '',
      // A word of today's round is shown there, so it cannot be checked today; one word is asked once.
      dueDelayed: new Set(delayed.filter((task) => task.ready && !dueToday.has(task.word)).map((task) => task.word)).size, readyDelayed: delayed.filter((task) => task.ready).length,
      dueMistakes: dueMistakes(mistakes, hub.extension.events, today).length,
      // The thousand-word list waits in the library; only words the learner went and got ask for attention here.
      pendingWords: hub.extension.catalog.filter((word) => !word.reviewed && !word.frequency_rank).length,
      records: evidence.reduce((sum, item) => sum + item.objective_attempts, 0),
      mistakes: mistakes.length,
      reviewReady: reviewStatus(hub).ready,
      newReview: Boolean(review && !reviewSeen(review.id)),
      profile: hub.extension.profile,
      aiEnabled: Boolean(config?.enabled), lesson, done: doneToday(extension, today), counts: doneCounts(extension, today), recalledToday: hub.attempts.some((attempt) => localDate(new Date(attempt.created_at)) === today && attempt.phase !== 'reading_retelling'), events: extension.events, met: new Set(hub.attempts.filter((attempt) => attempt.phase !== 'reading_retelling' && !Object.hasOwn(extension.known ?? {}, attempt.word)).map((attempt) => attempt.word)).size, last: lastDone(extension, today), speeds: speedsOf(extension),
      streak: streak(days, today), week: [6, 5, 4, 3, 2, 1, 0].map((count) => days.has(daysAgo(count))), pace: paceOf(extension, learntWords(hub.progress), today),
      article: ready ? { source: own ? 'personal' : 'builtin', id: ready.id, title: ready.title, words: wordsIn(ready.text).length } : null, notice: loadNotice(), nudge: todaysNudge(hub), letter: letterWaiting(hub, today), backupDue: backupDue(hub.attempts.length), chatted: Boolean(extension.chat?.length), learntToday: metOn(hub.attempts, today).length, metToday: firstMet(hub.attempts, today), stock: hub.waiting.length, dueTomorrow: new Set(Object.values(hub.progress).filter((item) => item.due_at <= daysAgo(-1) && !Object.hasOwn(extension.known ?? {}, item.word)).map((item) => item.word)).size,
    });
  }, []);
  useEffect(() => { refresh().catch((error) => setOverview((now) => now.loaded ? now : { ...now, failed: error instanceof Error ? error.message : '本机学习记录无法读取。' })); }, [routeKey, refresh]);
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

/**
 * Counts an article as read once its end was on screen and enough time was spent on it: opening it is not reading.
 * Put the returned ref on an element after the last paragraph.
 */
export function useArticleRead(id: string, text: string | undefined) {
  const end = useRef<HTMLDivElement>(null), clock = useActiveClock(id);
  useEffect(() => {
    if (!text || !end.current) return;
    // 400 words a minute, faster than a learner reads.
    const needed = Math.max(15000, text.split(/\s+/).length * 150);
    let reached = false;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) reached = true; });
    observer.observe(end.current);
    const timer = setInterval(() => {
      if (!reached || clock.elapsed() < needed) return;
      stop();
      markArticleRead(id).catch(() => { /* Only a count towards the next review. */ });
    }, 1000);
    const stop = () => { clearInterval(timer); observer.disconnect(); };
    return stop;
  }, [id, text]);
  return end;
}

/** Teaches by showing: a tip appears the first few times it applies, then never again. `key` names the occasion. */
export function useTip(id: string, times: number, when: boolean, key: unknown) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!when) { setShow(false); return; }
    try {
      const seen = Number(localStorage.getItem('lexis-tip-' + id) ?? 0);
      if (seen < times) localStorage.setItem('lexis-tip-' + id, String(seen + 1));
      setShow(seen < times);
    } catch { setShow(true); }
  }, [id, times, when, key]);
  return show;
}
