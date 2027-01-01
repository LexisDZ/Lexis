'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { delayedTasks, getLearningHub, savePractice } from '@/lib/learning-hub';
import { focusWords } from '@/lib/learner-memory';
import { localDate } from '@/lib/local-content';
import type { PracticeEvent } from '@/lib/learning-extension';
import { PRACTICE_PATH, practicePathPrompt } from '@/lib/practice-path';
import { compareSpoken } from '@/lib/say-compare';
import { writingTask } from '@/lib/word-packs';
import { briefMeaning } from '@/lib/lookup';
import { dueLabel } from '@/lib/local-content';
import { LessonNext } from '../LessonNext';
import { SentenceFeedback } from '../practice/SentenceFeedback';
import { NO_HELP } from '../session/WordSession';
import type { LessonState } from '../app/useLesson';
import type { Router } from '../app/router';
import { AppIcon } from '../AppIcon';
import { useActiveClock } from '../useActiveClock';
import { audioToDataUrl, canListen, listenOnce, speakText, useRecorder } from '../practice/audio';
import type { ActivityId } from '../practice/activities';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const STRAND: Partial<Record<ActivityId, PracticeEvent['strand']>> = { speaking: 'fluency', writing: 'output' };

/** The sentence with what was not heard marked. Tapping a word gives its meaning as everywhere. */
function SaidLine({ sentence, heard }: { sentence: string; heard: string }) {
  const words = compareSpoken(sentence, heard), missed = words.filter((word) => !word.heard);
  return <div className="said-line" role="status"><p>{words.map((word, at) => <span key={at} className={word.heard ? '' : 'missed'}>{word.text} </span>)}</p>
    <p className="tip">{!missed.length ? '每个词都听清了。' : missed.length === words.length ? '没听出这一句。靠近一点，慢慢读。' : `划线的 ${missed.length} 个词没听清，可能没读准，也可能是环境太吵。`}</p></div>;
}
/** The recorder: the main thing where the phone cannot listen, an extra where it can. */
const Recording = ({ fold, children }: { fold: boolean; children: ReactNode }) => fold ? <details className="fold nested-fold"><summary>录下来自己听</summary><div className="stack">{children}</div></details> : <>{children}</>;

/** One exercise type on its own screen; the activity comes from the route, not a dropdown. */
/** How many of a kind make up its part when today's lesson does not say. */
const PART: Record<ActivityId, number> = { listening: 5, speaking: 3, writing: 1, delayed: 5 };
export function ActivityScreen({ activity, onSaved, aiEnabled, doneBefore, lesson, router }: { /** How many of these were done today already. */ doneBefore: number; activity: ActivityId; onSaved: () => void; aiEnabled: boolean; lesson: LessonState; router: Router }) {
  const [count, setCount] = useState(0);
  const step = lesson.steps.find((item) => item.kind === activity), had = useRef(-1), wanted = step?.count ?? PART[activity];
  // What was done of it before this screen opened counts as well.
  if (had.current < 0 && lesson.ready) had.current = doneBefore;
  const [task, setTask] = useState('');
  /** What the phone understood of the sentence just read. */
  const [heard, setHeard] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [hub, setHub] = useState<Hub | null>(null);
  const [due, setDue] = useState<Awaited<ReturnType<typeof delayedTasks>>>([]);
  const [selected, setSelected] = useState('');
  const [pathStep, setPathStep] = useState(0);
  const [response, setResponse] = useState('');
  const [result, setResult] = useState<PracticeEvent | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const recorder = useRecorder(setMessage);

  async function refresh() {
    const next = await getLearningHub();
    // Words the last review named come first, then the usual order.
    const weak = focusWords(next.extension.memory, activity === 'listening' ? ['listen', 'spell'] : ['context', 'write']), place = (word: string) => { const at = weak.indexOf(word); return at < 0 ? weak.length : at; };
    // Words met so far, the latest first: dictation of a word never seen is a guess.
    const met = [...new Set(next.attempts.map((attempt) => attempt.word))].reverse(), seen = (word: string) => { const at = met.indexOf(word); return at < 0 ? met.length : at; }, known = next.extension.known ?? {};
    next.words = next.words.filter((word) => !Object.hasOwn(known, word.word) && (!met.length || met.includes(word.word))).sort((a, b) => place(a.word) - place(b.word) || seen(a.word) - seen(b.word));
    setHub(next);
    setDue(await delayedTasks());
    setSelected((value) => value || next.words[0]?.word || '');
  }
  useEffect(() => { refresh().catch(() => setMessage('学习资料暂时无法读取。')); }, []);

  const today = localDate();
  const dueNow = due.filter((task) => task.ready);
  const pending = activity === 'delayed' ? dueNow[0] : undefined;
  const clock = useActiveClock(`${activity}:${selected}:${pending ? pending.source + pending.days : ''}:${pathStep}`, !result);
  const card = hub?.words.find((word) => word.word === selected);
  useEffect(() => { setTask(''); if (activity !== 'writing' || !selected) return; let live = true; writingTask(selected).then((text) => { if (live) setTask(text); }); return () => { live = false; }; }, [activity, selected]);

  const livePrompt = activity === 'delayed' ? briefMeaning(hub?.words.find((word) => word.word === pending?.word)?.meaning_zh ?? '')
    : activity === 'listening' ? '听发音，写出这个词。'
    : activity === 'speaking' ? card?.example || card?.word || ''
    : practicePathPrompt(card?.word ?? '目标词', pathStep, task, card?.collocations[0]);
  // A saved delayed check leaves the due list immediately; keep showing what was answered.
  const prompt = result?.prompt ?? livePrompt;
  // A recording is an answer by itself; writing about it is up to the learner.
  const ready = Boolean(response.trim() || (activity === 'speaking' && recorder.audio)) && (activity !== 'delayed' || Boolean(pending));

  /** Reading aloud with the phone listening: the first go is the record, more goes are practice. */
  async function readAloud() {
    if (listening || lock.current) return;
    setListening(true);
    setMessage('');
    try {
      const text = await listenOnce();
      setHeard(text);
      if (!result) { setResponse(text); await submit(text); }
    } catch (error) { setMessage(error instanceof Error ? error.message : '没有听清，再读一次。'); } finally { setListening(false); }
  }
  async function submit(said?: string) {
    if ((!ready && !said) || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const target = pending ? pending.word : selected;
      const audioData = activity === 'speaking' && recorder.audio ? await audioToDataUrl(recorder.audio) : undefined;
      const saved = await savePractice({
        ...(audioData ? { audio_data: audioData } : {}),
        activity,
        strand: STRAND[activity] ?? 'focus',
        target,
        prompt: livePrompt,
        response: said ?? (response.trim() || '（只有录音）'),
        correctness: activity === 'listening' ? (response.trim().toLowerCase() === target ? 'correct' : 'incorrect') : 'unknown',
        hints: 0,
        duration_ms: clock.elapsed(),
        ...(pending ? { delay_days: pending.days, source_attempt: pending.source } : {}),
        note: activity === 'writing' ? 'task-path-v1 step ' + pathStep : 'practice-v1',
      });
      setResult(saved);
      setCount((value) => value + 1);
      await refresh();
      onSaved();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function resetTask() {
    setHeard(null);
    clock.reset();
    recorder.clear();
    setResponse('');
    setResult(null);
    setMessage('');
  }

  /** Writing walks the three-step path on one word; everything else moves on to the next word. */
  function next() {
    if (activity === 'writing' && pathStep < PRACTICE_PATH.length - 1) {
      setPathStep(pathStep + 1);
    } else {
      setPathStep(0);
      if (hub?.words.length && activity !== 'delayed') {
        const position = hub.words.findIndex((word) => word.word === selected);
        setSelected(hub.words[(position + 1) % hub.words.length].word);
      }
    }
    resetTask();
  }

  if (!hub) return <p className="loading" role="status">{message || '正在读取学习资料…'}</p>;

  if (activity === 'delayed' && !pending && !result) return <section className="stack">
    <div className="panel empty-state">
      <span className="empty-icon"><AppIcon name="check" size={34} /></span>
      <h2>现在没有要抽查的</h2>
      <p>{due.length ? (due[0].due <= today ? '今天刚背过这些词，明天再考才准。' : `下一次在${dueLabel(due[0].due)}。`) : '背过的词，过 1、7、30 天会在这里再考一次。'}</p>
    </div>
    {step && !step.done ? <LessonNext lesson={lesson} router={router} after="delayed" /> : null}
  </section>;
  return <section className="stack learning-hub">
    <div className="panel stack">
      {activity === 'delayed' ? <div className="session-top"><span>{result?.delay_days ?? pending?.days} 天前背的</span><span>{result ? `还有 ${dueNow.length} 个` : `共 ${dueNow.length} 个`}</span></div>
        : activity === 'listening' ? <div className="session-top"><span>第 {hub.words.findIndex((word) => word.word === selected) + 1} 个，共 {hub.words.length} 个</span></div>
        : <select aria-label="练哪个词" disabled={recorder.recording || busy || listening} value={selected} onChange={(event) => { setSelected(event.target.value); setPathStep(0); resetTask(); }}>
          {hub.words.map((word) => <option value={word.word} key={word.word}>{word.word}</option>)}
        </select>}
      {activity === 'writing' ? <ol className="step-list" aria-label="写作步骤">{PRACTICE_PATH.map((step, index) => <li key={step.label} className={index === pathStep ? 'current' : ''}>{step.label}</li>)}</ol> : null}
      <p className="selected-quote">{prompt}</p>
      {activity === 'listening' || activity === 'speaking' ? <button className="secondary-button" onClick={() => speakText(activity === 'listening' ? card?.word ?? '' : card?.example || card?.word || '', setMessage, card?.example)}>听发音</button> : null}
      {activity === 'speaking' && canListen() ? <>
        <button className="primary-button" disabled={listening || recorder.recording || busy} onClick={readAloud}>{listening ? '正在听，读完停一下…' : heard === null ? '开始读' : '再读一遍'}</button>
        {heard === null ? <small>由手机或浏览器自带的语音识别来听，声音可能会经过它们。</small> : <SaidLine sentence={livePrompt} heard={heard} />}
      </> : null}
      {activity === 'speaking' ? <Recording fold={canListen()}>
        <button className="secondary-button" disabled={(!!result && !canListen()) || listening} onClick={recorder.toggle}>{recorder.recording ? '停止录音' : recorder.audio ? '重新录音' : '录音'}</button>
        {recorder.audio ? <audio controls src={recorder.audio} /> : <small>最长 60 秒，录音只存在本机和你导出的备份里，保留最近 60 段。</small>}
        {canListen() && recorder.audio && !result ? <button className="secondary-button" disabled={busy} onClick={() => submit()}>保存这段录音</button> : null}
      </Recording> : null}
      {activity === 'speaking' ? null : <label>你的回答<textarea rows={activity === 'writing' ? 4 : 2} maxLength={12000} value={response} disabled={!!result} {...(activity === 'listening' || activity === 'delayed' ? NO_HELP : {})} onChange={(event) => setResponse(event.target.value)} /></label>}
      {!result ? activity === 'speaking' && canListen() ? null : <button className="primary-button" disabled={busy || recorder.recording || !ready} onClick={() => submit()}>{activity === 'listening' || activity === 'delayed' ? '看对不对' : '保存'}</button> : <>
        {activity === 'speaking' && canListen() ? heard === null ? <p role="status">已保存。</p> : null : <p role="status">{result.correctness === 'correct' ? '对了。' : result.correctness === 'incorrect' ? `正确答案：${result.target}` : '已保存。'}</p>}
        {activity === 'delayed' && !pending ? <p className="tip">今天要抽查的都考完了。</p>
          : <button className={activity === 'speaking' && canListen() ? 'secondary-button' : 'primary-button'} disabled={listening} onClick={next}>{activity === 'writing' && pathStep < PRACTICE_PATH.length - 1 ? '下一步' : '下一个'}</button>}
      </>}
      {message ? <p role="alert">{message}</p> : null}
    </div>
    {activity === 'writing' && aiEnabled && response.trim() ? <SentenceFeedback word={card?.word} meaning={card?.meaning_zh} sentence={response.trim().slice(0, 2000)} source="writing" prompt={prompt} /> : null}
    {count + Math.max(0, had.current) >= wanted && result ? <LessonNext lesson={lesson} router={router} after={activity} /> : null}
  </section>;
}
