'use client';
import { useEffect, useRef, useState } from 'react';
import { delayedTasks, getLearningHub, savePractice } from '@/lib/learning-hub';
import { localDate } from '@/lib/local-content';
import type { PracticeEvent } from '@/lib/learning-extension';
import { PRACTICE_PATH, practicePathPrompt } from '@/lib/practice-path';
import { AiAssistantPanel } from '../AiAssistantPanel';
import { AppIcon } from '../AppIcon';
import { ScalePicker } from '../ScalePicker';
import { useActiveClock } from '../useActiveClock';
import { audioToDataUrl, speakText, useRecorder } from '../practice/audio';
import type { ActivityId } from '../practice/activities';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const RUBRIC_LEVELS = ['尚未做到', '需要较多帮助', '基本做到', '能够独立做到'];
const RUBRIC_ITEMS = [['task', '完成表达目的'], ['clarity', '清楚可理解'], ['accuracy', '形式与用词准确']] as const;
type RubricKey = typeof RUBRIC_ITEMS[number][0];
const STRAND: Partial<Record<ActivityId, PracticeEvent['strand']>> = { reading: 'input', speaking: 'fluency', writing: 'output' };
const SELF_RATED: ActivityId[] = ['writing', 'speaking', 'reading'];

/** One exercise type on its own screen; the activity comes from the route, not a dropdown. */
export function ActivityScreen({ activity, onSaved }: { activity: ActivityId; onSaved: () => void }) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [due, setDue] = useState<Awaited<ReturnType<typeof delayedTasks>>>([]);
  const [selected, setSelected] = useState('');
  const [pathStep, setPathStep] = useState(0);
  const [response, setResponse] = useState('');
  const [rubric, setRubric] = useState<Partial<Record<RubricKey, number>>>({});
  const [hintUsed, setHintUsed] = useState(false);
  const [result, setResult] = useState<PracticeEvent | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const recorder = useRecorder(setMessage);

  async function refresh() {
    const next = await getLearningHub();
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
    : activity === 'listening' ? '听声音，写出你听到的词。'
    : activity === 'speaking' || activity === 'reading' ? card?.example || card?.word || ''
    : activity === 'diagnostic' ? card?.meaning_zh ?? ''
    : activity === 'reflection' ? '今天哪一步最费力？下一次想怎样练？'
    : practicePathPrompt(card?.word ?? '目标词', pathStep);
  // A saved delayed check leaves the due list immediately; keep showing what was answered.
  const prompt = result?.prompt ?? livePrompt;

  async function submit() {
    if (!response.trim() || lock.current) return;
    const rated = Object.keys(rubric).length;
    if (rated && rated < RUBRIC_ITEMS.length) { setMessage('自评请把三项都选上，或者都不选。'); return; }
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const target = pending ? pending.word : selected;
      const exact = activity === 'listening' || activity === 'diagnostic';
      const audioData = activity === 'speaking' && recorder.audio ? await audioToDataUrl(recorder.audio) : undefined;
      const saved = await savePractice({
        ...(audioData ? { audio_data: audioData } : {}),
        activity,
        strand: STRAND[activity] ?? 'focus',
        target,
        prompt: livePrompt,
        response: response.trim(),
        correctness: exact ? (response.trim().toLowerCase() === target ? 'correct' : 'incorrect') : 'unknown',
        hints: hintUsed ? 1 : 0,
        duration_ms: clock.elapsed(),
        ...(pending ? { delay_days: pending.days, source_attempt: pending.source } : {}),
        // Untouched scales are not a self-report.
        ...(SELF_RATED.includes(activity) && Object.keys(rubric).length ? { rubric: rubric as Record<RubricKey, number> } : {}),
        note: 'rubric 为自评；' + (activity === 'writing' ? 'task-path-v1 step ' + pathStep : 'practice-v1'),
      });
      setResult(saved);
      setMessage('练习已保存。');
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
    setHintUsed(false);
    setRubric({});
    setMessage('');
  }

  /** Writing walks the three-step path on one word; everything else moves on to the next word. */
  function next() {
    if (activity === 'writing' && pathStep < PRACTICE_PATH.length - 1) {
      setPathStep(pathStep + 1);
    } else {
      setPathStep(0);
      if (hub?.words.length && activity !== 'reflection' && activity !== 'delayed') {
        const position = hub.words.findIndex((word) => word.word === selected);
        setSelected(hub.words[(position + 1) % hub.words.length].word);
      }
    }
    resetTask();
  }

  if (!hub) return <p className="loading" role="status">{message || '正在读取学习资料…'}</p>;

  const blind = activity === 'listening' || activity === 'diagnostic';
  const noDelayed = activity === 'delayed' && !pending && !result;
  return <section className="stack learning-hub">
    {noDelayed ? <div className="panel empty-state">
      <span className="empty-icon"><AppIcon name="check" size={28} /></span>
      <h2>现在没有到期的复测</h2>
      <p>{due.length ? (due[0].due <= today ? '今天已经练过这些词，明天再测才准。' : `下一次在 ${due[0].due}。`) : '先做几次单词练习，之后这里会按 1 / 7 / 30 天安排复测。'}</p>
    </div> : <div className="panel stack">
      {activity === 'delayed' ? <div className="task-kicker"><span>{result?.delay_days ?? pending?.days} 日复测</span><span>{result ? `还有 ${dueNow.length} 项` : `共 ${dueNow.length} 项到期`}</span></div> : null}
      {activity !== 'delayed' && activity !== 'reflection' ? <label>{blind ? '题目' : '目标词'}
        <select disabled={recorder.recording || busy} value={selected} onChange={(event) => { setSelected(event.target.value); setPathStep(0); resetTask(); }}>
          {hub.words.map((word, index) => <option value={word.word} key={word.word}>{blind ? `第 ${index + 1} 题` : word.word}</option>)}
        </select>
      </label> : null}
      {activity === 'writing' ? <ol className="step-list" aria-label="写作步骤">{PRACTICE_PATH.map((step, index) => <li key={step.label} className={index === pathStep ? 'current' : index < pathStep ? 'done' : ''}>{step.label}</li>)}</ol> : null}
      <p className="selected-quote">{prompt}</p>
      {activity === 'listening' || activity === 'speaking' || activity === 'reading' ? <button className="secondary-button" onClick={() => speakText(activity === 'listening' ? card?.word ?? '' : card?.example || card?.word || '', setMessage)}>播放英语</button> : null}
      {activity === 'speaking' ? <>
        <button className="secondary-button" disabled={!!result} onClick={recorder.toggle}>{recorder.recording ? '停止录音' : '录音 / 重新录制'}</button>
        {recorder.audio ? <audio controls src={recorder.audio} /> : null}
        <small>最长 60 秒；保存练习后录音随本机记录与学习备份保留。听两次录音，比较清晰度和停顿；不按口音判优劣。</small>
      </> : null}
      <label>{activity === 'reflection' ? '你的感受' : '你的回答 / 练习观察'}<textarea rows={4} maxLength={12000} value={response} disabled={!!result} onChange={(event) => setResponse(event.target.value)} /></label>
      {SELF_RATED.includes(activity) ? <fieldset className="stack"><legend>自评（0–3，可不填）</legend>
        {RUBRIC_ITEMS.map(([key, label]) => <ScalePicker key={key} label={label} labels={RUBRIC_LEVELS} value={rubric[key] ?? null} disabled={!!result} onChange={(value) => setRubric({ ...rubric, [key]: value })} />)}
      </fieldset> : null}
      {activity === 'delayed'
        ? <p>请不查看词库或提示。记录反映本次无提示表现，不等于掌握全部用法。</p>
        : <label><input type="checkbox" checked={hintUsed} disabled={!!result} onChange={(event) => setHintUsed(event.target.checked)} />本次使用了提示或看过参考</label>}
      {!result ? <button className="primary-button" disabled={busy || recorder.recording || !response.trim() || (activity === 'delayed' && !pending)} onClick={submit}>保存练习</button> : null}
      {result ? <div className="hook-box stack">
        <p>{result.correctness === 'correct' ? '本次精确校验通过。' : result.correctness === 'incorrect' ? `请对照核对：${result.target}` : '产出已保存，语言质量未自动判定。'}</p>
        {activity === 'delayed' && !pending
          ? <p>今天到期的复测都做完了。</p>
          : <button className="primary-button" onClick={next}>{activity === 'writing' && pathStep < PRACTICE_PATH.length - 1 ? '进入下一步：换一种表达' : activity === 'delayed' ? '下一项复测' : '继续练习'}</button>}
      </div> : null}
    </div>}
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {!noDelayed && activity !== 'delayed' ? <details className="fold"><summary>需要 AI 反馈或变式？</summary><div><AiAssistantPanel selectedText={prompt + '\n学习者回答：' + response} /></div></details> : null}
    {activity === 'delayed' && due.length ? <details className="fold"><summary>复测计划<span className="fold-meta">{due.length} 项</span></summary><div className="stack">
      {due.slice(0, 30).map((task) => <p key={task.source + ':' + task.days}>{task.due} · {task.days} 日复测{task.due > today ? '（尚未到期）' : task.ready ? '' : '（今天练过，明天再测）'}</p>)}
    </div></details> : null}
  </section>;
}
