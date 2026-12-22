'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createMistake, getMistakes } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { dueMistakes } from '@/lib/today-tasks';
import type { MistakeRecord } from '@/lib/types';
import { MistakeNotebook } from '../MistakeNotebook';
import { LessonNext } from '../LessonNext';
import type { LessonState } from '../app/useLesson';
import type { Router } from '../app/router';

/** The notebook, with whatever is due today listed first. */
export function MistakesScreen({ onChanged, aiEnabled, lesson, router }: { onChanged: () => void; aiEnabled: boolean; lesson: LessonState; router: Router }) {
  const [done, setDone] = useState(false);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [dueIds, setDueIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const [list, hub] = await Promise.all([getMistakes(), getLearningHub()]);
    setMistakes(list);
    setDueIds(new Set(dueMistakes(list, hub.extension.events).map((item) => item.id)));
  }, []);
  useEffect(() => { refresh().catch(() => setError('读取错题失败。')); }, [refresh]);

  const ordered = useMemo(() => [...mistakes].sort((left, right) => (
    Number(dueIds.has(right.id)) - Number(dueIds.has(left.id)) || right.created_at.localeCompare(left.created_at)
  )), [mistakes, dueIds]);

  return <>
    {error ? <div className="error" role="alert">{error}</div> : null}
    <MistakeNotebook
      mistakes={ordered}
      dueIds={dueIds}
      onSave={async (draft) => { await createMistake(draft); await refresh(); onChanged(); }}
      onRetried={() => { refresh().catch(() => {}); setDone(true); onChanged(); }}
      aiEnabled={aiEnabled}
    />
    {done && !dueIds.size ? <LessonNext lesson={lesson} router={router} after="mistake" /> : null}
  </>;
}
