'use client';
import { useEffect, useRef, useState } from 'react';
import { delayedTasks, getLearningHub, savePractice } from '@/lib/learning-hub';
import { focusWords } from '@/lib/learner-memory';
import { localDate } from '@/lib/local-content';
import type { PracticeEvent } from '@/lib/learning-extension';
import { PRACTICE_PATH, practicePathPrompt } from '@/lib/practice-path';
import { LessonNext } from '../LessonNext';
import { SentenceFeedback } from '../practice/SentenceFeedback';
import { NO_HELP } from '../session/WordSession';
import type { LessonState } from '../app/useLesson';
import type { Router } from '../app/router';
import { AppIcon } from '../AppIcon';
import { useActiveClock } from '../useActiveClock';
import { audioToDataUrl, speakText, useRecorder } from '../practice/audio';
import type { ActivityId } from '../practice/activities';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const STRAND: Partial<Record<ActivityId, PracticeEvent['strand']>> = { speaking: 'fluency', writing: 'output' };

/** One exercise type on its own screen; the activity comes from the route, not a dropdown. */
/** How many of a kind make up its part of the daily lesson. */
const PART: Record<ActivityId, number> = { listening: 5, speaking: 3, writing: 1, delayed: 5 };
export function ActivityScreen({ activity, onSaved, aiEnabled, lesson, router }: { activity: ActivityId; onSaved: () => void; aiEnabled: boolean; lesson: LessonState; router: Router }) {
  const [count, setCount] = useState(0);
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

  const livePrompt = activity === 'delayed' ? hub?.words.find((word) => word.word === pending?.word)?.meaning_zh ?? ''
    : activity === 'listening' ? '听发音，写出这个词。'
    : activity === 'speaking' ? card?.example || card?.word || ''
    : practicePathPrompt(card?.word ?? '目标词', pathStep);
  // A saved delayed check leaves the due list immediately; keep showing what was answered.
  const prompt = result?.prompt ?? livePrompt;
  // A recording is an answer by itself; writing about it is up to the learner.
  const ready = Boolean(response.trim() || (activity === 'speaking' && recorder.audio)) && (activity !== 'delayed' || Boolean(pending));

  async function submit() {
    if (!ready || lock.current) return;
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
        response: response.trim() || '（只有录音）',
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
      <p>{due.length ? (due[0].due <= today ? '今天刚背过这些词，明天再考才准。' : `下一次在 ${due[0].due}。`) : '背过的词，过 1、7、30 天会在这里再考一次。'}</p>
    </div>
  </section>;
  return <section className="stack learning-hub">
    <div className="panel stack">
      {activity === 'delayed' ? <div className="session-top"><span>{result?.delay_days ?? pending?.days} 天前背的</span><span>{result ? `还有 ${dueNow.length} 个` : `共 ${dueNow.length} 个`}</span></div>
        : activity === 'listening' ? <div className="session-top"><span>第 {hub.words.findIndex((word) => word.word === selected) + 1} 个，共 {hub.words.length} 个</span></div>
        : <select aria-label="练哪个词" disabled={recorder.recording || busy} value={selected} onChange={(event) => { setSelected(event.target.value); setPathStep(0); resetTask(); }}>
          {hub.words.map((word) => <option value={word.word} key={word.word}>{word.word}</option>)}
        </select>}
      {activity === 'writing' ? <ol className="step-list" aria-label="写作步骤">{PRACTICE_PATH.map((step, index) => <li key={step.label} className={index === pathStep ? 'current' : ''}>{step.label}</li>)}</ol> : null}
      <p className="selected-quote">{prompt}</p>
      {activity === 'listening' || activity === 'speaking' ? <button className="secondary-button" onClick={() => speakText(activity === 'listening' ? card?.word ?? '' : card?.example || card?.word || '', setMessage)}>听发音</button> : null}
      {activity === 'speaking' ? <>
        <button className="secondary-button" disabled={!!result} onClick={recorder.toggle}>{recorder.recording ? '停止录音' : recorder.audio ? '重新录音' : '录音'}</button>
        {recorder.audio ? <audio controls src={recorder.audio} /> : <small>最长 60 秒，录音只存在本机和你导出的备份里。</small>}
      </> : null}
      <label>{activity === 'speaking' ? '听完觉得怎么样（可不写）' : '你的回答'}<textarea rows={activity === 'writing' ? 4 : 2} maxLength={12000} value={response} disabled={!!result} {...(activity === 'listening' || activity === 'delayed' ? NO_HELP : {})} onChange={(event) => setResponse(event.target.value)} /></label>
      {!result ? <button className="primary-button" disabled={busy || recorder.recording || !ready} onClick={submit}>保存</button> : <>
        <p role="status">{result.correctness === 'correct' ? '对了。' : result.correctness === 'incorrect' ? `正确答案：${result.target}` : '已保存。'}</p>
        {activity === 'delayed' && !pending ? <p className="tip">今天要抽查的都考完了。</p>
          : <button className="primary-button" onClick={next}>{activity === 'writing' && pathStep < PRACTICE_PATH.length - 1 ? '下一步' : '下一个'}</button>}
      </>}
      {message ? <p role="alert">{message}</p> : null}
    </div>
    {activity === 'writing' && aiEnabled && response.trim() ? <SentenceFeedback word={card?.word} meaning={card?.meaning_zh} sentence={response.trim().slice(0, 2000)} source="writing" prompt={prompt} /> : null}
    {count >= PART[activity] && result ? <LessonNext lesson={lesson} router={router} after={activity} /> : null}
  </section>;
}
