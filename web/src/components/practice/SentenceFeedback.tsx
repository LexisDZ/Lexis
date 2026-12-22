'use client';
import { useEffect, useRef, useState } from 'react';
import { checkSentence, type SentenceCheck } from '@/lib/sentence-check';

interface Props { word?: string; meaning?: string; sentence: string; source: string; prompt: string; /** Ask at once instead of waiting for a tap. */ auto?: boolean; onChecked?: (check: SentenceCheck) => void; }
type State = { status: 'idle' } | { status: 'loading' } | { status: 'done'; check: SentenceCheck & { model: string } } | { status: 'error'; message: string };

/** What the agent says about one sentence. Wrong ones are kept for another try by themselves. */
export function SentenceFeedback({ word, meaning, sentence, source, prompt, auto = false, onChecked }: Props) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const turn = useRef(0);
  async function run() {
    const mine = ++turn.current;
    setState({ status: 'loading' });
    try {
      const check = await checkSentence(sentence, { word, meaning, source, prompt });
      if (turn.current === mine) { setState({ status: 'done', check }); onChecked?.(check); }
    } catch (error) { if (turn.current === mine) setState({ status: 'error', message: error instanceof Error ? error.message : '没有改成，请重试。' }); }
  }
  useEffect(() => { setState({ status: 'idle' }); if (auto && sentence.trim()) run(); return () => { turn.current++; }; }, [sentence]);
  if (state.status === 'idle') return <button className="secondary-button" disabled={!sentence.trim()} onClick={run}>让 AI 改一改</button>;
  if (state.status === 'loading') return <p className="tip" role="status">AI 正在看你这句…</p>;
  if (state.status === 'error') return <div role="alert" className="lookup-gate"><span>{state.message}</span><button className="text-button" onClick={run}>重试</button></div>;
  const { check } = state;
  return <div className={`sentence-check ${check.fine ? 'fine' : 'fix'}`} role="status">
    <strong>{check.fine ? '写对了' : '改一下'}</strong>
    {check.fine ? null : <p className="corrected">{check.corrected}</p>}
    <p>{check.note}</p>
    {check.natural ? <p>更地道：<span className="corrected">{check.natural}</span></p> : null}
    <small>{check.model} · AI 批改，没有人工核对{check.fine ? '' : ' · 已收进“说错的”，明天再说一次'}</small>
  </div>;
}
