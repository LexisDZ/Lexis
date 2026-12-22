'use client';
import { useEffect, useRef, useState } from 'react';
import { explainReadingSelection, getReadingPassages, submitReadingRetelling } from '@/lib/api';
import { isIndependentRecall } from '@/lib/local-content';
import { getLearningHub, savePractice } from '@/lib/learning-hub';
import type { ReadingMaterial } from '@/lib/learning-extension';
import { readingFeatures } from '@/lib/reading-features';
import type { ReadingAnswer, ReadingPassage } from '@/lib/types';
import { AiAssistantPanel } from '../AiAssistantPanel';
import { useLookupScope } from '../lookup/LookupLayer';
import { useActiveClock } from '../useActiveClock';

const GESTURE_HINT = '点单词看释义 · 双击句子看翻译';

/** Built-in passage. Words and sentences use the app-wide lookup; a sentence can also be taken into the offline retelling. */
export function BuiltInReader({ id }: { id: string }) {
  const [passage, setPassage] = useState<ReadingPassage | null>(null);
  const [answer, setAnswer] = useState<ReadingAnswer | null>(null);
  const [retelling, setRetelling] = useState('');
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    getReadingPassages().then((list) => setPassage(list.find((item) => item.id === id) ?? null)).catch(() => setError('读取文章失败。'));
  }, [id]);

  function explain(text: string) {
    const selected = text.trim();
    if (!passage || saving.current || !selected) return;
    setRetelling('');
    setSaved(false);
    setAnswer(null);
    setError('');
    const owner = ++request.current;
    explainReadingSelection(passage.id, selected, '请解释这段，并给出一个需要主动复述的迁移任务。')
      .then((next) => { if (owner === request.current) { setAnswer(next); window.scrollTo({ top: 0, behavior: 'instant' }); } })
      .catch(() => setError('这句话暂时不能用于复述，请换一句。'));
  }
  const article = useLookupScope({ sentenceAction: { label: '复述这句话', run: explain } });

  async function save() {
    if (!passage || !answer || !retelling.trim() || saving.current || saved) return;
    saving.current = true;
    setPending(true);
    try {
      await submitReadingRetelling({ passage_id: passage.id, selected_text: answer.selected_text, response: retelling.trim() });
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存复述失败。');
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  if (!passage) return <p className="loading" role="status">{error || '正在准备阅读材料…'}</p>;
  if (answer) return <section className="reader-layout">
    <button className="text-button reader-back" onClick={() => { setAnswer(null); window.scrollTo({ top: 0, behavior: 'instant' }); }}>← 返回文章</button>
    <div className="panel stack">
      <span className="eyebrow">选句精读</span>
      <p className="selected-quote">{answer.selected_text}</p>
      <p>{answer.explanation_zh}</p>
      <div className="badge-row">{answer.useful_patterns.map((pattern) => <span className="badge" key={pattern}>{pattern}</span>)}</div>
    </div>
    <div className="panel stack">
      <h2>换成你自己的表达</h2>
      <p>保留原意，试着用自己的英语复述。</p>
      <label>你的复述<textarea rows={4} maxLength={500} disabled={saved || pending} value={retelling} onChange={(event) => setRetelling(event.target.value)} placeholder="In my own words…" /></label>
      <button className="primary-button" disabled={!retelling.trim() || saved || pending} onClick={save}>{saved ? '复述已保存' : pending ? '保存中' : '保存复述'}</button>
    </div>
    {error ? <div className="error" role="alert">{error}</div> : null}
    <details className="fold"><summary>需要翻译或 AI 帮助？</summary><div><AiAssistantPanel key={answer.selected_text} selectedText={answer.selected_text} /></div></details>
  </section>;
  return <section className="reader-layout">
    <article className="reader-card reader-text" ref={article}>
      <span className="eyebrow">{passage.topic}</span>
      <h2>{passage.title}</h2>
      <div className="reader-meta"><span>{passage.paragraphs.length} 个段落</span><span>{GESTURE_HINT}和复述</span></div>
      {passage.paragraphs.map((paragraph) => <p className="reading-paragraph" key={paragraph}>{paragraph}</p>)}
    </article>
    {error ? <div className="error" role="alert">{error}</div> : null}
  </section>;
}

/** Saved or AI-written article: read, cover and retell, then answer. Looking a word up or peeking counts as a hint. */
export function PersonalReader({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [active, setActive] = useState<ReadingMaterial | null>(null);
  const [known, setKnown] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hint, setHint] = useState(false);
  const [familiarity, setFamiliarity] = useState('一般熟悉');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [showAnswers, setShowAnswers] = useState(false);
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const clock = useActiveClock(id);
  const article = useLookupScope({ onLookup: () => setHint(true) });

  useEffect(() => {
    getLearningHub().then((hub) => {
      setActive((hub.extension.readings ?? []).find((item) => item.id === id) ?? null);
      setKnown(hub.attempts.filter(isIndependentRecall).map((a) => a.word));
      setLoaded(true);
    }).catch(() => { setMessage('资料读取失败'); setLoaded(true); });
  }, [id]);

  async function save() {
    if (lock.current || !active || !answer.trim()) return;
    lock.current = true;
    setBusy(true);
    try {
      await savePractice({
        activity: 'reading', strand: 'input', target: active.id,
        prompt: '读完 ' + active.title + ' 后写主旨、原文证据及新语境表达。',
        response: (Object.entries(answers).map(([i, text]) => 'Q' + (Number(i) + 1) + ': ' + text).join('\n') + '\n' + answer).slice(0, 12000),
        correctness: 'unknown', hints: hint ? 1 : 0, duration_ms: clock.elapsed(),
        note: '来源 ' + active.source_url + ' · ' + active.version + ' · 主题熟悉度：' + familiarity,
      });
      setMessage('阅读产出已保存');
      onSaved();
    } catch {
      setMessage('保存失败，请重试');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!active) return <p className="loading" role="status">{loaded ? message || '这篇文章已不在本机。' : '正在打开文章…'}</p>;
  const count = active.text.match(/[a-z]+/gi)?.length ?? 0;
  const sentences = active.text.match(/[^.!?]+[.!?]?/g)?.length ?? 1;
  const features = readingFeatures(active.text, known);
  return <section className="stack">
    <article className="reader-card stack">
      <h2>{active.title}</h2>
      <small>{count} 词 · 平均句长 {Math.round(count / Math.max(1, sentences))} 词（描述特征，不是 CEFR 等级）</small>
      <button className="secondary-button" onClick={() => { if (hidden) setHint(true); setHidden(!hidden); }}>{hidden ? '重新查看原文（计为提示）' : '遮住原文，练习复述'}</button>
      {!hidden ? <div className="reader-text" ref={article}>
        <p className="task-instruction">{GESTURE_HINT}（查词会记为使用了提示）</p>
        {active.text.split(/\n+/).filter(Boolean).map((paragraph, index) => <p className="reading-paragraph" key={index}>{paragraph}</p>)}
      </div> : null}
      <small>{active.generation ? 'AI 原创候选 · ' + active.generation.model : '来源：' + active.source_url}<br />许可：{active.license} · 版本 {active.version}</small>
      <details className="fold nested-fold"><summary>阅读负荷与主题</summary><div className="stack">
        <p>{features.unique} 个不同词形 · {features.connectors} 处常见连接词 · 本机已测词形覆盖 {features.evidencedCoverage}%</p>
        <small>覆盖仅按本机无提示词形证据精确匹配，不是你的真实词汇量；连接词数不等于从句数，也不用于认证CEFR。</small>
        <label>这个主题你熟悉吗？<select value={familiarity} onChange={(event) => setFamiliarity(event.target.value)}>{['不太熟悉', '一般熟悉', '很熟悉'].map((level) => <option key={level}>{level}</option>)}</select></label>
      </div></details>
    </article>
    {active.generation ? <div className="panel stack">
      <h3>理解与迁移</h3>
      <small>{active.generation.difficulty_note}</small>
      {active.generation.questions.map((question, index) => <label key={index}>{question.question}
        <textarea maxLength={1000} value={answers[index] ?? ''} onChange={(event) => setAnswers({ ...answers, [index]: event.target.value })} />
        {showAnswers ? <span className="hook-box">参考：{question.answer}<br />原文依据：{question.evidence_quote}</span> : null}
      </label>)}
      <button className="secondary-button" onClick={() => { setShowAnswers(true); setHint(true); }}>对照参考与原文依据</button>
      <p>复述：{active.generation.retell_task}</p>
      <p>迁移：{active.generation.transfer_task}</p>
    </div> : null}
    <div className="panel stack">
      <label>主旨、原文证据与新语境表达<textarea maxLength={12000} rows={5} value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
      <button className="primary-button" disabled={busy || !answer.trim()} onClick={save}>保存阅读产出</button>
    </div>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
  </section>;
}
