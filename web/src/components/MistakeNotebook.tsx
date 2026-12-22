'use client';
import { useRef, useState } from 'react';
import type { MistakeRecord } from '@/lib/types';
import { AppIcon } from './AppIcon';
import { MistakeRetry } from './MistakeRetry';
type Draft = { source: string; prompt: string; user_answer: string; expected_answer?: string; context?: string };
export function MistakeNotebook({ mistakes, dueIds, onSave, onRetried, aiEnabled }: { mistakes: MistakeRecord[]; dueIds: Set<string>; onSave: (draft: Draft) => Promise<void>; onRetried: () => void; aiEnabled: boolean }) {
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
    <div className="session-top"><span>{mistakes.length} 条{dueIds.size ? `，今天重做 ${dueIds.size} 条` : ''}</span><button className="text-button" onClick={() => setEditing(!editing)}>{editing ? '收起' : '＋ 记一条'}</button></div>
    {editing ? <form className="panel stack" onSubmit={save}><label>想说什么<textarea required maxLength={2000} rows={2} aria-label="错题题目" value={draft.prompt} disabled={busy} onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} /></label><label>你当时说的<textarea required maxLength={2000} rows={2} aria-label="错题原回答" value={draft.user_answer} disabled={busy} onChange={(event) => setDraft({ ...draft, user_answer: event.target.value })} /></label><label>正确的说法（可不填）<textarea maxLength={2000} rows={2} aria-label="错题参考表达" value={draft.expected_answer} disabled={busy} onChange={(event) => setDraft({ ...draft, expected_answer: event.target.value })} /></label><button className="primary-button" disabled={busy || !draft.prompt.trim() || !draft.user_answer.trim()}>{busy ? '保存中…' : '保存错题'}</button>{error ? <p role="alert">{error}</p> : null}</form> : null}
    {!mistakes.length && !editing ? <div className="panel empty-state"><AppIcon name="note" /><h2>还没有说错的</h2><p>造句、对话和写作里被 AI 改过的句子会自动收在这里，隔天再说一次。</p></div> : null}
    {mistakes.map((item, index) => <article className="mistake-card" key={item.id}><div className="session-top" style={{ margin: 0 }}><span>第 {mistakes.length - index} 条</span>{dueIds.has(item.id) ? <span className="count-badge">今天重做</span> : <span>{item.next_review} 再做</span>}</div><h3>{item.prompt}</h3><details className="fold"><summary>看当时的回答</summary><div><p className="mistake-answer">{item.user_answer}</p><p className="mistake-correction">{item.correction}</p>{item.root_cause === '原因待核对' ? null : <p>{item.root_cause}</p>}</div></details><MistakeRetry item={item} onSaved={onRetried} aiEnabled={aiEnabled} /></article>)}
  </section>;
}
