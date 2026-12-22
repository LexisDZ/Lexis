'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createMistake, getMistakes } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { dueMistakes } from '@/lib/today-tasks';
import type { MistakeRecord } from '@/lib/types';
import { MistakeNotebook } from '../MistakeNotebook';

/** The notebook, with whatever is due today listed first. */
export function MistakesScreen({ onChanged }: { onChanged: () => void }) {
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
      onRetried={() => { refresh().catch(() => {}); onChanged(); }}
    />
  </>;
}
