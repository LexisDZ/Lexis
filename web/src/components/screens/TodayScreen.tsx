'use client';
import { useState } from 'react';
import { undoPace } from '@/lib/day-agent';
import { AppIcon, type IconName } from '../AppIcon';
import type { Overview } from '../app/hooks';
import type { Route, Router } from '../app/router';
import type { LessonState } from '../app/useLesson';
import type { WordSessionState } from '../session/useWordSession';

const DURATIONS = [10, 20, 30, 60];
const RING = 2 * Math.PI * 86;

/** Today's lesson: how long, what about, one button, and the parts in order. Below it the agent, and only news that exists. */
export function TodayScreen({ session, overview, lesson, router, working, onChanged }: { session: WordSessionState; overview: Overview; lesson: LessonState; router: Router; /** What the agent is doing right now, in a few words. */ working: string; onChanged: () => void }) {
  const [choosing, setChoosing] = useState(false);
  const { next, steps, minutesLeft, passed } = lesson, loading = !lesson.ready;
  const started = session.index > 0 || steps.some((step) => step.done);
  const finished = !loading && !next;

  const rows: Array<{ title: string; count?: string; icon: IconName; route: Route }> = [];
  if (overview.newReview) rows.push({ title: '学习复盘', count: '新的', icon: 'target', route: { name: 'review' } });
  if (overview.pendingWords) rows.push({ title: '确认新词', count: `${overview.pendingWords} 个`, icon: 'library', route: { name: 'review-words' } });
  if (overview.loaded && !overview.stock && overview.profile.newLimit) rows.push({ title: '添加新词', count: '用完了', icon: 'plus', route: { name: 'add-words' } });
  rows.push({ title: '更多练习', icon: 'headphones', route: { name: 'practice' } });

  return <section className="today-page">
    <div className="today-hero">
      <div className="today-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <defs><linearGradient id="today-ring-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0062c8" /><stop offset="1" stopColor="#46b0ff" /></linearGradient></defs>
          <circle className="track" cx="100" cy="100" r="86" />
          {passed ? <circle className="value" cx="100" cy="100" r="86" strokeDasharray={RING} strokeDashoffset={RING * (1 - passed)} /> : null}
        </svg>
        {loading ? <span role="status">正在准备…</span>
          : finished ? <><AppIcon name="check" size={56} /><span>今天的课上完了</span></>
          : <><strong>{Math.max(1, minutesLeft)}</strong>{started ? <span>分钟，就上完了</span> : <button className="ring-minutes" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>分钟，今天的课<AppIcon name="down" size={14} /></button>}</>}
      </div>
      {choosing && !started ? <div className="segmented" role="group" aria-label="今天学多久">
        {[...new Set([...DURATIONS, session.minutes])].sort((a, b) => a - b).map((minutes) => <button key={minutes} aria-pressed={session.minutes === minutes} disabled={session.busy || loading} onClick={() => session.refreshQueue(minutes)}>{minutes} 分</button>)}
      </div> : null}
      {!loading && !finished ? <div className="today-why">{lesson.theme ? <h2>{lesson.theme}</h2> : null}<p>{lesson.why}</p></div> : null}
      {finished ? <div className="today-more">
        {session.more?.extra ? <button className="primary-button big" onClick={() => { session.learnMore(); router.push({ name: 'session' }); }}>再学 {session.more.extra} 个新词</button>
          : session.total || overview.recalledToday ? null : <button className="primary-button big" onClick={() => router.push({ name: 'add-words' })}>添加新词</button>}
        {session.more?.due ? <button className="secondary-button" onClick={() => { session.refreshQueue(); router.push({ name: 'session' }); }}>再背一轮（{session.more.due} 个）</button> : null}
      </div> : <button className="primary-button big center start-button" disabled={loading || !next} onClick={() => next && router.push(next.route)}>{!next || loading ? '开始' : next.kind === 'words' && session.index > 0 ? '接着背' : started ? `继续：${next.title}` : '开始'}</button>}
    </div>

    <button className="agent-bar" onClick={() => router.push({ name: 'assistant' })}>
      <AppIcon name="spark" size={20} />
      <span>{working || (overview.aiEnabled ? overview.chatted ? '跟 Lexis 说点什么' : '跟它说你的情况：考试、出差、喜欢什么…' : '连接 AI，让它按你的目标排课')}</span>
    </button>
    {steps.length ? <div className="menu-group lesson-steps" aria-label="今天的课">{steps.map((step) => <button key={step.kind} className={`menu-row ${step.done ? 'done' : ''}`} aria-label={step.title} onClick={() => router.push(step.route)}>
      <AppIcon name={step.done ? 'check' : step.icon} size={23} />
      <span className="menu-text"><strong>{step.title}</strong><small>{step.detail}</small></span>
      <span className="menu-value">{step.done ? '好了' : `${Math.max(1, step.minutes)} 分`}</span>
    </button>)}</div> : null}

    {overview.notice ? <div className="hook-box notice-box"><p>{overview.notice.text}</p><button className="text-button" onClick={() => undoPace(overview.notice!).then(() => { onChanged(); session.refreshQueue(); })}>改回 {overview.notice.before} 个</button></div> : null}
    {overview.pace && !overview.notice ? <button className="pace-row" onClick={() => router.push({ name: 'plan' })}>
      <span>{overview.profile.deadline!.label} · 还有 {overview.pace.daysLeft} 天</span><i><b style={{ width: `${Math.min(100, overview.pace.learnt / Math.max(1, overview.pace.target) * 100)}%` }} /></i><span>{overview.pace.learnt} / {overview.pace.target} 词{overview.pace.onTrack ? '' : `，每天要 ${overview.pace.needed} 个`}</span>
    </button> : null}
    <div className="menu-group">{rows.map((row) => <MenuRow key={row.title} title={row.title} value={row.count} icon={row.icon} onClick={() => router.push(row.route)} />)}</div>
  </section>;
}

/** The one list row used on every screen: icon, name, and at most one short fact. */
export function MenuRow({ title, detail, value, icon, onClick }: { title: string; detail?: string; value?: string; icon: IconName; onClick: () => void }) {
  return <button className="menu-row" aria-label={title} onClick={onClick}>
    <AppIcon name={icon} size={23} />
    <span className="menu-text"><strong>{title}</strong>{detail ? <small>{detail}</small> : null}</span>
    {value ? <span className="menu-value">{value}</span> : null}
    <AppIcon name="chevron" size={16} />
  </button>;
}
