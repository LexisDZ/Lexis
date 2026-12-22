'use client';
import type { LessonState } from './app/useLesson';
import type { Router } from './app/router';
import type { StepKind } from '@/lib/learning-extension';

/** After one part of the lesson: straight on to the next, or stop for today. `after` is the part just finished, whose record may still be on its way. */
export function LessonNext({ lesson, router, after }: { lesson: LessonState; router: Router; after?: StepKind }) {
  const next = lesson.steps.find((step) => !step.done && step.kind !== after);
  return <div className="finish-actions">
    {next ? <><button className="primary-button" onClick={() => router.replace(next.route)}>下一步：{next.title}</button>
      <button className="text-button" onClick={router.home}>今天先到这</button></>
      : <><p className="tip center">今天的课上完了。</p><button className="primary-button" onClick={router.home}>完成</button></>}
  </div>;
}
