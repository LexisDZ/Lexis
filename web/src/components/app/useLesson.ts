'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isNewWord } from '@/lib/agent-learning-contracts';
import { arrangeLesson, layOut, needsLayout, plainReason, saveLesson } from '@/lib/daily-lesson';
import { localDate } from '@/lib/local-content';
import type { LessonStep, StepKind } from '@/lib/learning-extension';
import { ACTIVITY_LABELS } from '../practice/activities';
import type { WordSessionState } from '../session/useWordSession';
import type { Overview } from './hooks';
import type { Route } from './router';

export interface Step extends LessonStep { title: string; detail: string; done: boolean; /** Left out today, by choice or because it needs the network. */ skipped: boolean; route: Route; }

const watchNetwork = (changed: () => void) => { window.addEventListener('online', changed); window.addEventListener('offline', changed); return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed); }; };
export const useOnline = () => useSyncExternalStore(watchNetwork, () => navigator.onLine, () => true);

/** Today's lesson as the home screen and the "next" buttons show it. The steps are fixed once a day; what is done comes from the records. */
export function useLesson(session: WordSessionState, overview: Overview, active: boolean, refresh: () => void) {
  const { lesson, aiEnabled, done, counts } = overview, planned = session.minutes, online = useOnline();
  const ready = active && overview.loaded && !session.loading && Boolean(session.queue);
  const wordsLeft = session.remaining, wordsDone = !wordsLeft && overview.recalledToday;
  // Words done since the day was laid out still took their share of it.
  const laidWords = lesson?.minutes === planned ? lesson.steps.find((step) => step.kind === 'words')?.minutes ?? 0 : 0;
  const fresh = () => arrangeLesson({ planned, words: wordsLeft ? Math.max(session.remainingMinutes, laidWords) : wordsDone ? laidWords || 1 : 0, met: overview.met + session.remainingNew, ai: aiEnabled, dueMistakes: overview.dueMistakes, dueDelayed: overview.dueDelayed, last: overview.last, speeds: overview.speeds, article: overview.article?.words });
  // Another plan, or a model connected since this morning, is a reason to lay the day out again. Nothing else is.
  const outdated = ready && needsLayout(lesson, planned, aiEnabled, fresh);
  const saving = useRef(false);
  useEffect(() => {
    if (!outdated || saving.current) return;
    saving.current = true;
    layOut(planned, fresh(), aiEnabled).then((stored) => stored ? refresh() : undefined).catch(() => {}).finally(() => { saving.current = false; });
  }, [outdated, planned]);
  // A model joined, and the plan stays as it is: asked and answered for today.
  const settled = ready && !outdated && aiEnabled && Boolean(lesson) && !lesson?.with_model;
  useEffect(() => { if (settled) saveLesson({ day: localDate(), with_model: true }).then(refresh).catch(() => {}); }, [settled]);

  const base = outdated || !lesson ? ready ? fresh() : [] : lesson.steps;
  // Words that turned up after the day was laid out still come first.
  const laid: LessonStep[] = wordsLeft && !base.some((step) => step.kind === 'words') ? [{ kind: 'words', minutes: session.remainingMinutes }, ...base] : base;
  const steps = laid.map((step): Step => {
    // Before the round is there, nobody knows whether the words are done.
    const { kind } = step, finished = kind === 'words' ? ready && !wordsLeft : done.has(kind);
    // What is already done of a part takes its share of the minutes with it.
    const had = kind === 'words' || !step.count ? 0 : Math.min(step.count, counts[kind]), rest = (step.count ?? 1) - had;
    const minutes = kind === 'words' ? ready ? session.remainingMinutes : step.minutes : Math.max(1, Math.round(step.minutes * rest / (step.count ?? 1)));
    const alone = kind === 'talk' && !aiEnabled && !finished, offline = kind === 'talk' && !online && !finished, seen = kind === 'delayed' && !finished && !overview.readyDelayed, skipped = !finished && (alone || offline || seen || Boolean(lesson?.skipped?.includes(kind)));
    const all = { ...step, minutes, done: finished, skipped }, away = alone ? '要先连接 AI' : offline ? '要联网，连上再聊' : seen ? '今天刚背过，明天再抽查' : '今天跳过了';
    switch (kind) {
      case 'words': return { ...all, title: '背词', detail: finished ? '背完了' : [session.remainingReviews ? `复习 ${session.remainingReviews}` : '', session.remainingNew ? `新词 ${session.remainingNew}` : ''].filter(Boolean).join(' · '), route: { name: 'session' } };
      case 'read': return { ...all, title: (step.count ?? 1) > 1 ? `读 ${step.count} 篇` : '读一篇', detail: finished ? '读完了' : skipped ? away : (had ? `还有 ${rest} 篇：` : '') + (overview.article?.title ?? '挑一篇文章'), route: overview.article ? { name: 'reader', source: overview.article.source, id: overview.article.id } : { name: 'reading' } };
      case 'talk': return { ...all, title: '聊几句', detail: finished ? '聊过了' : skipped ? away : lesson?.scene ?? '它先开口，用今天的词', route: { name: 'conversation', scene: lesson?.scene } };
      case 'mistake': return { ...all, title: '再说一次', detail: finished ? '说过了' : skipped ? away : `上次说错的 ${Math.min(rest, overview.dueMistakes)} 句`, route: { name: 'mistakes' } };
      default: return { ...all, title: ACTIVITY_LABELS[kind], detail: finished ? '练过了' : skipped ? away : { delayed: `${rest} 个旧词还记得吗`, listening: `听发音，写 ${rest} 个词`, speaking: `跟着读 ${rest} 句`, writing: rest > 1 ? `用学过的词写 ${rest} 段` : '用学过的词写几句' }[kind], route: { name: 'activity', activity: kind } };
    }
  });
  const left = steps.filter((step) => !step.done && !step.skipped), counted = steps.filter((step) => !step.skipped), total = laid.reduce((sum, step) => sum + (counted.some((item) => item.kind === step.kind) ? step.minutes : 0), 0), minutesLeft = left.reduce((sum, step) => sum + step.minutes, 0);
  const back = session.comeback;
  return {
    ready, steps, next: left[0] ?? null, minutesLeft, passed: ready && total ? Math.min(1, Math.max(counted.filter((step) => step.done).length / Math.max(1, counted.length), 1 - minutesLeft / total)) : 0,
    theme: lesson?.theme ?? '', byAgent: Boolean(lesson?.theme),
    why: back && wordsLeft ? `${back.away} 天没来，积了 ${back.due} 个要复习的词。今天先补 ${back.today} 个，剩下的分 ${back.days} 天补完。`
      : lesson?.theme && lesson.why ? lesson.why : plainReason(left, session.remainingReviews, session.remainingNew, Boolean(session.item && isNewWord(session.item))),
  };
}
export type LessonState = ReturnType<typeof useLesson>;
