'use client';
import { skipStep } from '@/lib/daily-lesson';
import type { LessonState } from './app/useLesson';
import type { Router } from './app/router';
import type { StepKind } from '@/lib/learning-extension';

/** After one part of the lesson: straight on to the next, or stop for today. `after` is the part just finished, whose record may still be on its way. */
export function LessonNext({ lesson, router, after }: { lesson: LessonState; router: Router; after?: StepKind }) {
  const next = lesson.steps.find((step) => !step.done && !step.skipped && (step.kind !== after || (after === 'read' && (step.count ?? 1) > 1 && step.route.name === 'reader' && !lessonOpen(router, step.route))));
  return <div className="finish-actions">
    {next ? <><button className="primary-button" onClick={() => router.replace(next.route)}>下一步：{next.kind === after ? '再读一篇' : next.title}</button>
      <button className="text-button" onClick={router.home}>今天先到这</button></>
      : <><p className="tip center">今天的课上完了。</p><button className="primary-button" onClick={router.home}>完成</button></>}
  </div>;
}
/** The article just finished is not the next one, even while its record is on its way. */
const lessonOpen = (router: Router, route: { name: 'reader'; id: string }) => router.route.name === 'reader' && router.route.id === route.id;

/** "Not today", for a part that does not fit right now. */
export function SkipStep({ kind, title, onChanged }: { kind: StepKind; title: string; onChanged: () => void }) {
  return <button className="text-button skip-step" onClick={() => skipStep(kind).then(onChanged)}>今天跳过“{title}”</button>;
}
