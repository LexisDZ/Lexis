'use client';
import { useEffect, useRef, useState } from 'react';
import type { AgentResult, AgentStep, VocabularyRequest } from '@/lib/ai-vocabulary';
import type { LearnerProfile } from '@/lib/learning-extension';
import { START_LEVELS } from '@/lib/word-screening';
import { autoWordsEnabled, chooseWordsNow, setAutoWords } from '@/lib/word-top-up';

const STEPS: Record<AgentStep, string> = { propose: 'AI 正在选词…', write: '正在写释义和例句…', save: '正在加入…' };

function report({ added, dropped, ungrounded }: AgentResult): string {
  if (!added.length) return '这次没有选到合适的词，换个主题再试试。';
  const reasons = [[dropped.known, '已在词库或太基础'], [dropped.unlisted, '词典里没有'], [dropped.confusable, '要等相近的词先记牢'], [ungrounded, '没有适合的义项或词条不完整']] as const;
  const skipped = reasons.filter(([count]) => count).map(([count, text]) => `${text} ${count} 个`);
  return `已加入 ${added.length} 个词：${added.join('、')}。` + (skipped.length ? `没加的：${skipped.join('，')}。` : '');
}

/** One tap: the agent proposes, screens, writes and adds words; nothing waits for approval. */
export function AiVocabularyPanel({ profile, onSaved }: { profile: LearnerProfile; onSaved: (message: string) => Promise<void> }) {
  const [request, setRequest] = useState<VocabularyRequest>({ goal: profile.goal || '日常交流', topic: profile.interests.slice(0, 200) || '日常生活', level: profile.level || '未诊断', count: 6 });
  const [step, setStep] = useState<AgentStep | null>(null);
  const [message, setMessage] = useState('');
  const [auto, setAuto] = useState(false);
  const lock = useRef(false);
  const busy = step !== null;
  useEffect(() => setAuto(autoWordsEnabled()), []);

  async function run() {
    if (lock.current) return;
    lock.current = true;
    setMessage('');
    setStep('propose');
    try {
      const result = await chooseWordsNow(request, setStep);
      if (result.added.length) await onSaved(report(result));
      else setMessage(report(result));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '选词失败，请检查模型设置。');
    } finally {
      lock.current = false;
      setStep(null);
    }
  }

  return <section className="panel stack ai-vocabulary">
    <h2>让 AI 选词</h2>
    <label>目标<input maxLength={200} value={request.goal} disabled={busy} onChange={(event) => setRequest({ ...request, goal: event.target.value })} /></label>
    <label>主题<input maxLength={200} value={request.topic} disabled={busy} onChange={(event) => setRequest({ ...request, topic: event.target.value })} /></label>
    <div className="segmented" role="group" aria-label="选几个词">{[3, 6, 9, 12].map((count) => <button key={count} aria-pressed={request.count === count} disabled={busy} onClick={() => setRequest({ ...request, count })}>{count} 个</button>)}</div>
    <button className="primary-button" disabled={busy || !request.goal.trim() || !request.topic.trim()} onClick={run}>{busy ? '正在选词…' : '选词'}</button>
    <small>会把目标、主题、程度和已有的词发给你连接的 AI。</small>
    {busy || message ? <p role="status">{step ? STEPS[step] : message}</p> : null}
    <details className="fold nested-fold"><summary>更多</summary><div className="more-list">
      <label>现在的程度<select aria-label="现在的程度" value={request.level} disabled={busy} onChange={(event) => setRequest({ ...request, level: event.target.value })}>{[...new Set([...START_LEVELS, request.level])].map((level) => <option key={level}>{level}</option>)}</select></label>
      <label><input type="checkbox" checked={auto} onChange={(event) => { setAuto(event.target.checked); setAutoWords(event.target.checked); }} />新词快用完时自动补，每天最多一次</label>
      <p>AI 先提一批词，手机再按词典、词频和易混词筛一遍，合适的直接加入。</p>
      <p>例句由 AI 写，没有人工核对，发现问题可以在词库里改。</p>
    </div></details>
  </section>;
}
