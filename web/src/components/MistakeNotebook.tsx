'use client';
import { useRef, useState } from 'react';
import type { MistakeRecord } from '@/lib/types';
import { AppIcon } from './AppIcon';
import { MistakeRetry } from './MistakeRetry';
type Draft = { source: string; prompt: string; user_answer: string; expected_answer?: string; context?: string };
export function MistakeNotebook({ mistakes, dueIds, onSave, onRetried }: { mistakes: MistakeRecord[]; dueIds: Set<string>; onSave: (draft: Draft) => Promise<void>; onRetried: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ source: 'learner_note', prompt: '', user_answer: '', expected_answer: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !draft.prompt.trim() || !draft.user_answer.trim()) return;
    lock.current = true; setBusy(true); setError('');
    try { await onSave({ ...draft, prompt: draft.prompt.trim(), user_answer: draft.user_answer.trim(), expected_answer: draft.expected_answer?.trim() || undefined }); setEditing(false); setDraft({ source: 'learner_note', prompt: '', user_answer: '', expected_answer: '' }); }
    catch { setError('记录暂时没有保存，请重试。'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="mistake-grid">
    <div className="session-top"><span>{mistakes.length} 条记录{dueIds.size ? ` · ${dueIds.size} 条今天该重做` : ''}</span><button className="text-button" onClick={() => setEditing(!editing)}>{editing ? '收起' : '＋ 记一条'}</button></div>
    {editing ? <form className="panel stack" onSubmit={save}><h2>记录这次卡住的地方</h2><label>题目或想表达的意思<textarea required maxLength={2000} rows={2} aria-label="错题题目" value={draft.prompt} disabled={busy} onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} /></label><label>你的原回答<textarea required maxLength={2000} rows={2} aria-label="错题原回答" value={draft.user_answer} disabled={busy} onChange={(event) => setDraft({ ...draft, user_answer: event.target.value })} /></label><label>参考表达（可选）<textarea maxLength={2000} rows={2} aria-label="错题参考表达" value={draft.expected_answer} disabled={busy} onChange={(event) => setDraft({ ...draft, expected_answer: event.target.value })} /></label><button className="primary-button" disabled={busy || !draft.prompt.trim() || !draft.user_answer.trim()}>{busy ? '保存中…' : '保存错题'}</button>{error ? <p role="alert">{error}</p> : null}</form> : null}
    {!mistakes.length && !editing ? <div className="panel empty-state"><AppIcon name="note" /><h2>把卡住的地方留下来</h2><p>写下一次表达和它的修正，<br />下次就有了新的练习方向。</p><button className="primary-button" onClick={() => setEditing(true)}>记录第一条错题</button></div> : null}
    {mistakes.map((item, index) => <article className="mistake-card" key={item.id}><div className="session-top" style={{ margin: 0 }}><span>记录 {String(mistakes.length - index).padStart(2, '0')}</span>{dueIds.has(item.id) ? <span className="count-badge">今天重做</span> : <span>{item.next_review} 再练</span>}</div><h3>{item.prompt}</h3><details className="fold"><summary>原回答与参考</summary><div><p className="mistake-answer">{item.user_answer}</p><p className="mistake-correction">{item.correction}</p></div></details><MistakeRetry item={item} onSaved={onRetried} /><details className="fold"><summary>怎样再练一次</summary><div><ul>{item.micro_drills.map((drill) => <li key={drill}>{drill}</li>)}</ul></div></details></article>)}
  </section>;
}
