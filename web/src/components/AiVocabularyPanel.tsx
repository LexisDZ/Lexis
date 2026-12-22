'use client';
import { useEffect, useRef, useState } from 'react';
import type { AgentResult, AgentStep, VocabularyRequest } from '@/lib/ai-vocabulary';
import type { LearnerProfile } from '@/lib/learning-extension';
import { START_LEVELS } from '@/lib/word-screening';
import { autoWordsEnabled, chooseWordsNow, setAutoWords } from '@/lib/word-top-up';

const STEPS: Record<AgentStep, string> = { propose: 'AI 正在提候选词，本机随后筛选…', write: '正在为选中的词写释义和例句…', save: '正在加入学习…' };

function report({ added, dropped, ungrounded }: AgentResult): string {
  if (!added.length) return '候选词在词典里都没有适合这个主题的义项，没有加入任何词。可以换个主题再试。';
  const reasons = [[dropped.known, '已在词库或太基础'], [dropped.unlisted, '词典里没有'], [dropped.confusable, '要等相近的词先记牢'], [ungrounded, '没有适合的义项或词条不完整']] as const;
  const skipped = reasons.filter(([count]) => count).map(([count, text]) => `${text} ${count} 个`);
  return `已加入学习 ${added.length} 个词：${added.join('、')}。` + (skipped.length ? `筛掉：${skipped.join('，')}。` : '');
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
    <h3>让 AI 选词</h3>
    <p>AI 按你的目标提候选，本机按词频、词库和易混词筛选，释义须与词典一致，然后直接加入学习。</p>
    <label>学习目标<input maxLength={200} value={request.goal} disabled={busy} onChange={(event) => setRequest({ ...request, goal: event.target.value })} /></label>
    <label>本批主题<input maxLength={200} value={request.topic} disabled={busy} onChange={(event) => setRequest({ ...request, topic: event.target.value })} /></label>
    <label>当前程度<select aria-label="当前程度" value={request.level} disabled={busy} onChange={(event) => setRequest({ ...request, level: event.target.value })}>{[...new Set([...START_LEVELS, request.level])].map((level) => <option key={level}>{level}</option>)}</select></label>
    <label>选词数量<select aria-label="选词数量" value={request.count} disabled={busy} onChange={(event) => setRequest({ ...request, count: Number(event.target.value) })}>{[3, 6, 9, 12].map((count) => <option key={count} value={count}>{count} 个</option>)}</select></label>
    <button className="primary-button" disabled={busy || !request.goal.trim() || !request.topic.trim()} onClick={run}>{busy ? '正在选词…' : '选词并加入学习'}</button>
    {busy || message ? <p role="status">{step ? STEPS[step] : message}</p> : null}
    <label><input type="checkbox" checked={auto} onChange={(event) => { setAuto(event.target.checked); setAutoWords(event.target.checked); }} />进入练习时自动处理查词加入的词，并在新词快用完时补充（每天最多一次）</label>
    <small>会发送上面的目标、主题、程度和最多 300 个已有词。例句由 AI 编写，未经人工核对；发现问题可在“学习中”修订。</small>
  </section>;
}
