'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { explainReadingSelection, getReadingPassages, submitReadingRetelling } from '@/lib/api';
import { getLearningHub, savePractice } from '@/lib/learning-hub';
import type { ReadingMaterial } from '@/lib/learning-extension';
import type { ReadingAnswer, ReadingPassage } from '@/lib/types';
import { AiAssistantPanel } from '../AiAssistantPanel';
import { useArticleRead, useTip } from '../app/hooks';
import { builtInArticles } from '@/lib/articles';
import { finishStep } from '@/lib/daily-lesson';
import { markArticleRead } from '@/lib/learning-review';
import { loadDictionary, wordsIn } from '@/lib/lookup';
import { OWN_TEXT } from '@/lib/material';
import { AppIcon } from '../AppIcon';
import { LessonNext } from '../LessonNext';
import { SentenceFeedback } from '../practice/SentenceFeedback';
import { useReadAloud } from '../practice/audio';
import type { LessonState } from '../app/useLesson';
import type { Router } from '../app/router';
import { useLookupScope } from '../lookup/LookupLayer';
import { useActiveClock } from '../useActiveClock';

const GESTURE_HINT = '点一下单词看释义，双击句子看翻译。';
export interface ReaderContext { lesson: LessonState; router: Router; aiEnabled: boolean; onSaved: () => void; }

/** Words being learnt, found in any regular form, so that the text shows which ones it brings back. */
function useLearning() {
  const [forms, setForms] = useState<Map<string, string>>(new Map());
  const [learning, setLearning] = useState<Set<string>>(new Set());
  useEffect(() => {
    getLearningHub().then((hub) => setLearning(new Set([...Object.values(hub.progress).map((item) => item.word), ...hub.words.map((card) => card.word)].filter((word) => !Object.hasOwn(hub.extension.known ?? {}, word))))).catch(() => {});
    loadDictionary().then((dictionary) => setForms(dictionary.forms)).catch(() => {});
  }, []);
  return (token: string) => { const word = token.toLowerCase(); return learning.has(word) || learning.has(forms.get(word) ?? ''); };
}
function Paragraphs({ paragraphs, at }: { paragraphs: string[]; /** The one being read aloud. */ at: number | null }) {
  const learning = useLearning(), row = useRef<HTMLParagraphElement>(null);
  useEffect(() => { row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [at]);
  return <>{paragraphs.map((paragraph, index) => <p className={`reading-paragraph ${at === index ? 'speaking' : ''}`} ref={at === index ? row : undefined} key={index}>{paragraph.split(/([A-Za-z]+(?:[-'’][A-Za-z]+)*)/).map((part, place) => place % 2 && learning(part) ? <mark key={place}>{part}</mark> : part)}</p>)}</>;
}
function ReadAloud({ paragraphs, onError, voice }: { paragraphs: string[]; onError: (message: string) => void; voice: ReturnType<typeof useReadAloud> }) {
  return <button className="secondary-button read-aloud" onClick={() => { onError(''); if (voice.at === null) voice.play(); else voice.stop(); }}><AppIcon name={voice.at === null ? 'volume' : 'close'} size={18} />{voice.at === null ? '读给我听' : '停下'}</button>;
}
/** The end of an article: it counts as read, and there is a next thing to do. */
function Done({ id, text, title, context, read }: { id: string; text: string; title: string; context: ReaderContext; read: () => void }) {
  const [done, setDone] = useState(false);
  if (!done) return <button className="primary-button big center" onClick={() => markArticleRead(id).then(() => finishStep('read')).catch(() => {}).then(() => { setDone(true); read(); context.onSaved(); })}>读完了</button>;
  return <div className="panel stack">
    <h2>读了 {wordsIn(text).length} 个词</h2>
    {context.aiEnabled ? <button className="secondary-button" onClick={() => context.router.replace({ name: 'conversation', scene: `聊聊《${title}》`.slice(0, 200), about: text })}>聊聊这篇</button> : null}
    <LessonNext lesson={context.lesson} router={context.router} after="read" />
  </div>;
}

/** Built-in passage. Words and sentences use the app-wide lookup; a sentence can also be taken into the offline retelling. */
function PassageReader({ id, context }: { id: string; context: ReaderContext }) {
  const [voiceError, setVoiceError] = useState('');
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
  const tip = useTip('read', 3, true, id);
  const end = useArticleRead(id, answer ? undefined : passage?.paragraphs.join(' '));
  const voice = useReadAloud(passage?.paragraphs ?? [], setVoiceError);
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
    <button className="text-button reader-back" onClick={() => { setAnswer(null); window.scrollTo({ top: 0, behavior: 'instant' }); }}>回到文章</button>
    <div className="panel stack">
      <p className="selected-quote">{answer.selected_text}</p>
      <p>{answer.explanation_zh}</p>
      <div className="badge-row">{answer.useful_patterns.map((pattern) => <span className="badge" key={pattern}>{pattern}</span>)}</div>
    </div>
    <div className="panel stack">
      <label>用自己的英语再说一遍<textarea rows={4} maxLength={500} disabled={saved || pending} value={retelling} onChange={(event) => setRetelling(event.target.value)} placeholder="In my own words…" /></label>
      <button className="primary-button" disabled={!retelling.trim() || saved || pending} onClick={save}>{saved ? '复述已保存' : pending ? '保存中' : '保存复述'}</button>
    </div>
    {error ? <div className="error" role="alert">{error}</div> : null}
    {context.aiEnabled ? <details className="fold"><summary>让 AI 帮忙</summary><div><AiAssistantPanel key={answer.selected_text} selectedText={answer.selected_text} /></div></details> : null}
  </section>;
  return <section className="reader-layout">
    <article className="reader-card reader-text" ref={article}>
      <h2>{passage.title}</h2>
      {tip ? <p className="tip">{GESTURE_HINT}</p> : null}
      <ReadAloud paragraphs={passage.paragraphs} voice={voice} onError={setVoiceError} />
      <Paragraphs paragraphs={passage.paragraphs} at={voice.at} />
      <div ref={end} />
    </article>
    <Done id={id} text={passage.paragraphs.join(' ')} title={passage.title} context={context} read={voice.stop} />
    {voiceError ? <p className="hook-box" role="status">{voiceError}</p> : null}
    {error ? <div className="error" role="alert">{error}</div> : null}
  </section>;
}

/** The bundled articles read like the learner's own; the oldest passage keeps its sentence-by-sentence retelling. */
export function BuiltInReader({ id, context }: { id: string; context: ReaderContext }) {
  const [article, setArticle] = useState<ReadingMaterial | null | undefined>(undefined);
  useEffect(() => { builtInArticles().then((list) => setArticle(list.find((item) => item.id === id) ?? null)).catch(() => setArticle(null)); }, [id]);
  return article === undefined ? <p className="loading" role="status">正在打开文章…</p> : article ? <PersonalReader id={id} given={article} context={context} /> : <PassageReader id={id} context={context} />;
}

/** Any article: read or listen, answer, retell. Looking a word up or peeking counts as a hint. */
export function PersonalReader({ id, given, context }: { id: string; given?: ReadingMaterial; context: ReaderContext }) {
  const { onSaved, aiEnabled } = context;
  const [active, setActive] = useState<ReadingMaterial | null>(given ?? null);
  const [loaded, setLoaded] = useState(Boolean(given));
  const [hidden, setHidden] = useState(false);
  const [hint, setHint] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [showAnswers, setShowAnswers] = useState(false);
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const clock = useActiveClock(id);
  const tip = useTip('read', 3, true, id);
  const end = useArticleRead(id, active?.text);
  const article = useLookupScope({ onLookup: () => setHint(true) });
  const paragraphs = useMemo(() => active?.text.split(/\n+/).filter((line) => line.trim()) ?? [], [active]);
  const voice = useReadAloud(paragraphs, setMessage);

  useEffect(() => {
    if (given) return;
    getLearningHub().then((hub) => {
      setActive((hub.extension.readings ?? []).find((item) => item.id === id) ?? null);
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
        note: '来源 ' + active.source_url + ' · ' + active.version,
      });
      setMessage('已保存');
      onSaved();
    } catch {
      setMessage('保存失败，请重试');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!active) return <p className="loading" role="status">{loaded ? message || '这篇文章已不在本机。' : '正在打开文章…'}</p>;
  return <section className="stack">
    <article className="reader-card reader-text">
      <h2>{active.title}</h2>
      {hidden ? <p className="tip">原文先收起来了。</p> : <div ref={article}>
        {tip ? <p className="tip">{GESTURE_HINT}</p> : null}
        <ReadAloud paragraphs={paragraphs} voice={voice} onError={setMessage} />
        <Paragraphs paragraphs={paragraphs} at={voice.at} />
      </div>}
      <div ref={end} />
    </article>
    {active.generation ? <details className="fold"><summary>读懂了吗？</summary><div className="stack">
      {active.generation.questions.map((question, index) => <label key={index}>{question.question}
        <textarea maxLength={1000} value={answers[index] ?? ''} onChange={(event) => setAnswers({ ...answers, [index]: event.target.value })} />
        {showAnswers ? <span className="hook-box">参考：{question.answer}<br />原文：{question.evidence_quote}</span> : null}
      </label>)}
      <button className="secondary-button" onClick={() => { setShowAnswers(true); setHint(true); }}>看参考答案</button>
    </div></details> : null}
    <details className="fold"><summary>用自己的话说一遍</summary><div className="stack">
      {active.generation ? <><p>{active.generation.retell_task}</p><p>{active.generation.transfer_task}</p></> : null}
      <button className="secondary-button" onClick={() => { if (hidden) setHint(true); setHidden(!hidden); }}>{hidden ? '看一眼原文' : '把原文收起来'}</button>
      <label>你的回答<textarea maxLength={12000} rows={5} value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
      {aiEnabled && answer.trim() ? <SentenceFeedback sentence={answer.trim().slice(0, 2000)} source="reading" prompt={active.generation?.retell_task ?? `说说《${active.title}》`} /> : null}
      <small>查过词、看过原文或参考答案，会记为看过提示。</small>
      <button className="primary-button" disabled={busy || !answer.trim()} onClick={save}>保存</button>
    </div></details>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    <Done id={id} text={active.text} title={active.title} context={context} read={voice.stop} />
    <p className="tip center">{active.generation ? `AI 写的（${active.generation.model}），没有人工核对${active.generation.check ? `。写完自查过：你可能不认识的词约占 ${Math.round(active.generation.check.share * 100)}%${active.generation.check.rewritten ? '，重写过一次' : ''}` : ''}` : active.source_url === OWN_TEXT ? '我添加的文章' : `来源：${active.source_url}`}</p>
  </section>;
}
