'use client';
import { useEffect, useState } from 'react';
import { addFact, changeFacts } from '@/lib/coach';
import { firmness, FIRMNESS, type Firmness } from '@/lib/habits';
import { activeNotes, isCurrent, PLANS } from '@/lib/learner-memory';
import { getLearningHub } from '@/lib/learning-hub';
import type { Router } from '../app/router';
import { MenuRow } from './TodayScreen';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
/** Everything the agent keeps in mind about the learner, in one place, all of it open to change. */
export function AboutScreen({ router }: { router: Router }) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const load = () => getLearningHub().then(setHub).catch(() => setMessage('学习资料暂时无法读取。'));
  useEffect(() => { load(); }, []);
  if (!hub) return <p className="loading" role="status">{message || '正在读取…'}</p>;
  const { extension } = hub, { profile, placement } = extension, facts = extension.memory?.facts ?? [], notes = activeNotes(extension.memory);
  const firm = firmness({ attempts: hub.attempts, extension, progress: hub.progress }), counts = hub.words.reduce<Partial<Record<Firmness, number>>>((all, card) => { const kind = firm(card.word); return { ...all, [kind]: (all[kind] ?? 0) + 1 }; }, {});
  const act = async (run: () => Promise<unknown>) => { setMessage(''); try { await run(); await load(); } catch { setMessage('没有保存成功，请重试。'); } };
  return <section className="stack">
    <p className="lead">选词、写文章、对话和讲解都照着这些来。不对就改。</p>
    <div className="panel stack">
      <h2>你的目标</h2>
      <dl className="facts-table">
        <dt>为了</dt><dd>{profile.goal || '还没说'}</dd>
        {profile.deadline ? <><dt>什么时候</dt><dd>{profile.deadline.label}，{profile.deadline.date}</dd></> : null}
        <dt>程度</dt><dd>{profile.level === '未诊断' ? '说不准' : profile.level}{placement ? `，大约认识 ${placement.words} 个常用词` : ''}</dd>
        <dt>兴趣</dt><dd>{profile.interests || '还没说'}</dd>
        <dt>每天</dt><dd>{profile.dailyMinutes} 分钟，{profile.newLimit} 个新词</dd>
      </dl>
      <div className="card-actions"><button className="secondary-button" onClick={() => router.push({ name: 'plan' })}>改计划</button><button className="secondary-button" onClick={() => router.push({ name: 'placement' })}>{placement ? '重新测词汇量' : '测一下词汇量'}</button></div>
    </div>
    <div className="panel stack">
      <h2>它记得的事</h2>
      {facts.length ? <ul className="fact-list">{facts.map((fact) => <li key={fact.id}><span>{fact.text}<small>{fact.source === 'agent' ? '聊天时记下的' : '你写的'}，{new Date(fact.created_at).toLocaleDateString('zh-CN')}{fact.until ? isCurrent(fact) ? `，到 ${fact.until}` : '，已经过了，不再发给 AI' : ''}</small></span><button className="text-button" aria-label={`删掉：${fact.text}`} onClick={() => act(() => changeFacts((all) => all.filter((item) => item.id !== fact.id)))}>删掉</button></li>)}</ul> : <p>还没有。可以自己写，或者在聊天里告诉它。</p>}
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); if (text.trim()) act(async () => { await addFact(text, 'you'); setText(''); }); }}><input maxLength={200} aria-label="告诉它一件事" placeholder="例如：我是护士，常和外国病人说话" value={text} onChange={(event) => setText(event.target.value)} /><button className="secondary-button" disabled={!text.trim()}>记下</button></form>
      <small>这些会随选词、写文章和对话一起发给你连接的 AI。别写不想让它知道的事。</small>
    </div>
    <div className="panel stack">
      <h2>它发现的弱点</h2>
      {notes.length ? notes.map((note) => <div key={note.id}><strong>{note.title}</strong><p>{PLANS[note.plan].label}。</p></div>) : <p>背一阵再说。它会从你的错误里总结。</p>}
    </div>
    <div className="panel stack">
      <h2>你的词</h2>
      <div className="summary-row">{(['firm', 'growing', 'new', 'waiting'] as const).map((kind) => <span key={kind}><strong>{counts[kind] ?? 0}</strong><small>{FIRMNESS[kind]}</small></span>)}</div>
    </div>
    <div className="menu-group"><MenuRow title="学习复盘" icon="target" onClick={() => router.push({ name: 'review' })} /><MenuRow title="学习记录" icon="note" onClick={() => router.push({ name: 'records' })} /></div>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
  </section>;
}
