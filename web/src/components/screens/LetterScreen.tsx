'use client';
import { useEffect, useState } from 'react';
import { getMistakes } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { letterOf, letterSeen, type Letter } from '@/lib/letter';
import type { Router } from '../app/router';

const day = (at: string) => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(new Date(at + 'T12:00:00'));
/** One page about the week that ended. Numbers come from the records; nothing is guessed. */
export function LetterScreen({ router, onSeen }: { router: Router; onSeen: () => void }) {
  const [letter, setLetter] = useState<Letter | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => { Promise.all([getLearningHub(), getMistakes()]).then(([hub, mistakes]) => { setLetter(letterOf({ ...hub, mistakes })); letterSeen(); onSeen(); }).catch(() => setMessage('学习记录暂时无法读取。')); }, []);
  if (!letter) return <p className="loading" role="status">{message || '正在写…'}</p>;
  const { kept, before, next } = letter, share = (value: number) => Math.round(value * 100), change = kept.tries >= 10 && before.tries >= 10 ? share(kept.share) - share(before.share) : null;
  const extras = [letter.articles ? `读了 ${letter.articles} 篇` : '', letter.talks ? `聊了 ${letter.talks} 天` : '', letter.corrections ? `改过 ${letter.corrections} 处说法` : ''].filter(Boolean);
  return <section className="stack letter">
    <p className="lead">{day(letter.from)}到{day(letter.to)}，你学了 {letter.days} 天。</p>
    <div className="panel stack">
      <h2>学会了什么</h2>
      {letter.learnt.length ? <><p>新学 {letter.learnt.length} 个词{letter.held.length ? `，其中 ${letter.held.length} 个隔天还想得起来` : '，隔天复习后就知道留下了几个'}。</p><div className="badge-row">{letter.learnt.slice(0, 18).map((word) => <span key={word} className={`badge ${letter.held.includes(word) ? 'tone-green' : ''}`}>{word}</span>)}{letter.learnt.length > 18 ? <span className="badge">还有 {letter.learnt.length - 18} 个</span> : null}</div></> : <p>这周没学新词，都在复习。</p>}
      {extras.length ? <p>还{extras.join('，')}。</p> : null}
    </div>
    <div className="panel stack">
      <h2>记得怎么样</h2>
      {kept.tries ? <p>隔天再问，{kept.tries} 次里记得 {share(kept.share)}%。{change === null ? '' : change >= 3 ? `比前一周多了 ${change} 个百分点。` : change <= -3 ? `比前一周少了 ${-change} 个百分点，下周新词可以少学几个。` : '和前一周差不多。'}</p> : <p>隔天的复习还没有，下周再看。</p>}
      {letter.hard.length ? <p>总想不起来的：{letter.hard.map((word) => <b key={word}>{word} </b>)}</p> : null}
    </div>
    <div className="panel stack">
      <h2>这周怎么安排</h2>
      <p>有 {next.due} 个词要复习，每天最多学 {next.newWords} 个新词，一天 {next.minutes} 分钟。</p>
      {next.deadline ? <p>离“{next.deadline.label}”还有 {next.deadline.daysLeft} 天，学了 {next.deadline.learnt} / {next.deadline.target} 个。</p> : null}
      {next.focus.length ? <p>会多练：{next.focus.join('；')}。</p> : null}
      <button className="secondary-button" onClick={() => router.push({ name: 'plan' })}>改一下计划</button>
    </div>
    <button className="primary-button big center" onClick={router.home}>知道了</button>
    <p className="tip center">数字都来自你的记录，由手机统计。</p>
  </section>;
}
