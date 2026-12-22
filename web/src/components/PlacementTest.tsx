'use client';
import { useEffect, useState } from 'react';
import type { Placement } from '@/lib/learning-extension';
import { bandQuestions, firstBand, nextBand, savePlacement, type Answers, type Question } from '@/lib/placement';

/** About two minutes: one word, four meanings, one honest way out. No marks in between, only a count at the end. */
export function PlacementTest({ level, onDone }: { level: string; onDone: (placement: Placement) => void }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Answers>([]);
  const [result, setResult] = useState<Placement | null>(null);
  const [error, setError] = useState('');
  // Questions are shuffled, so they are made on the client only.
  useEffect(() => { setQuestions(bandQuestions(firstBand(level))); }, [level]);
  const question = questions[at];

  function answer(option: string) {
    const all = [...answers, { band: question.band, word: question.word, right: option === question.answer }];
    setAnswers(all);
    if (at + 1 < questions.length) { setAt(at + 1); return; }
    const band = nextBand(all);
    if (band !== null) { setQuestions(bandQuestions(band)); setAt(0); return; }
    savePlacement(all).then(setResult).catch(() => setError('没有保存成功，请重试。'));
  }

  if (result) return <div className="placement">
    <h1>你大约认识<br />{result.words} 个常用词</h1>
    <p className="lead">答对 {result.right} / {result.asked} 题。这只是粗略估计，不是考试成绩。会的词以后不再问你，新词从这个程度往上选。</p>
    <button className="primary-button big center" onClick={() => onDone(result)}>继续</button>
  </div>;
  if (!question) return <p className="loading" role="status">正在准备…</p>;
  return <div className="placement" key={question.word} data-no-lookup="">
    <p className="tip">第 {answers.length + 1} 题 · 大约两分钟</p>
    <h1 className="placement-word">{question.word}</h1>
    <div className="choice-list">{question.options.map((option) => <button key={option} className="choice" onClick={() => answer(option)}><strong>{option}</strong></button>)}</div>
    <button className="secondary-button" onClick={() => answer('')}>不认识</button>
    {error ? <p className="error" role="alert">{error}</p> : null}
  </div>;
}
