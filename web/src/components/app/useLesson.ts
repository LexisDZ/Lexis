'use client';
import { useEffect, useRef } from 'react';
import { arrangeLesson, plainReason, saveLesson } from '@/lib/daily-lesson';
import { localDate } from '@/lib/local-content';
import type { LessonStep, StepKind } from '@/lib/learning-extension';
import type { IconName } from '../AppIcon';
import { ACTIVITY_LABELS } from '../practice/activities';
import type { WordSessionState } from '../session/useWordSession';
import type { Overview } from './hooks';
import type { Route } from './router';

export interface Step extends LessonStep { title: string; detail: string; icon: IconName; done: boolean; route: Route; }
const ICONS: Record<StepKind, IconName> = { words: 'cards', read: 'book', talk: 'chat', listening: 'headphones', speaking: 'mic', writing: 'note', delayed: 'clock', mistake: 'target' };

/** Today's lesson as the home screen and the "next" buttons show it. The steps are fixed once a day; what is done comes from the records. */
export function useLesson(session: WordSessionState, overview: Overview, active: boolean, refresh: () => void) {
  const { lesson, aiEnabled, done } = overview, planned = session.minutes;
  const ready = active && overview.loaded && !session.loading && Boolean(session.queue);
  const wordsLeft = session.remaining, wordsDone = !wordsLeft && overview.recalledToday;
  const fresh = () => arrangeLesson({ planned, words: wordsLeft ? session.remainingMinutes : wordsDone ? 1 : 0, ai: aiEnabled, dueMistakes: overview.dueMistakes, dueDelayed: overview.dueDelayed, events: overview.events });
  // Another plan, or a model connected since this morning, is a reason to lay the day out again. Nothing else is.
  const outdated = ready && (!lesson?.steps.length || lesson.minutes !== planned || (aiEnabled && !lesson.steps.some((step) => step.kind === 'talk') && fresh().some((step) => step.kind === 'talk')));
  const saving = useRef(false);
  useEffect(() => {
    if (!outdated || saving.current) return;
    saving.current = true;
    saveLesson({ day: localDate(), minutes: planned, steps: fresh() }).then(refresh).catch(() => {}).finally(() => { saving.current = false; });
  }, [outdated, planned]);

  const base = outdated || !lesson ? ready ? fresh() : [] : lesson.steps;
  // Words that turned up after the day was laid out still come first.
  const laid: LessonStep[] = wordsLeft && !base.some((step) => step.kind === 'words') ? [{ kind: 'words', minutes: session.remainingMinutes }, ...base] : base;
  const steps = laid.map((step): Step => {
    const { kind } = step, finished = kind === 'words' ? !wordsLeft : done.has(kind);
    const minutes = kind === 'words' ? session.remainingMinutes : step.minutes;
    switch (kind) {
      case 'words': return { ...step, minutes, done: finished, icon: ICONS.words, title: '背词', detail: finished ? '背完了' : [session.remainingReviews ? `复习 ${session.remainingReviews}` : '', session.remainingNew ? `新词 ${session.remainingNew}` : ''].filter(Boolean).join(' · '), route: { name: 'session' } };
      case 'read': return { ...step, minutes, done: finished, icon: ICONS.read, title: '读一篇', detail: finished ? '读完了' : overview.article?.title ?? '挑一篇文章', route: overview.article ? { name: 'reader', source: overview.article.source, id: overview.article.id } : { name: 'reading' } };
      case 'talk': return { ...step, minutes, done: finished, icon: ICONS.talk, title: '聊几句', detail: finished ? '聊过了' : lesson?.scene ?? '它先开口，用今天的词', route: { name: 'conversation', scene: lesson?.scene } };
      case 'mistake': return { ...step, minutes, done: finished, icon: ICONS.mistake, title: '再说一次', detail: finished ? '说过了' : `上次说错的 ${overview.dueMistakes} 句`, route: { name: 'mistakes' } };
      default: return { ...step, minutes, done: finished, icon: ICONS[kind], title: ACTIVITY_LABELS[kind], detail: finished ? '练过了' : { delayed: '隔了几天还记得吗', listening: '听发音，写单词', speaking: '跟着读，录下来听', writing: '用学过的词写几句' }[kind], route: { name: 'activity', activity: kind } };
    }
  });
  const left = steps.filter((step) => !step.done), total = laid.reduce((sum, step) => sum + step.minutes, 0), minutesLeft = left.reduce((sum, step) => sum + step.minutes, 0);
  return {
    ready, steps, next: left[0] ?? null, minutesLeft, passed: total ? Math.min(1, Math.max(steps.filter((step) => step.done).length / steps.length, 1 - minutesLeft / total)) : 0,
    theme: lesson?.theme ?? '', why: lesson?.theme && lesson.why ? lesson.why : plainReason(steps.filter((step) => !step.done), session.remainingReviews, session.remainingNew), byAgent: Boolean(lesson?.theme),
  };
}
export type LessonState = ReturnType<typeof useLesson>;
