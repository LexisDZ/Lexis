'use client';
import { AppIcon } from '../AppIcon';
import { ACTIVITY_LABELS, CHECK_ACTIVITIES, SKILL_ACTIVITIES } from '../practice/activities';
import type { Overview } from '../app/hooks';
import type { Router } from '../app/router';
import type { WordSessionState } from '../session/useWordSession';

const DURATIONS = [15, 30, 60];

/** The learner's planned length is always offered, so one option is always selected. */
function durationOptions(current: number) {
  return [...new Set([...DURATIONS, current])].sort((a, b) => a - b);
}

/** Every kind of practice in one place, so no exercise is more than two taps away. */
export function PracticeHub({ session, overview, router }: { session: WordSessionState; overview: Overview; router: Router }) {
  return <section className="stack">
    <div className="today-card compact">
      <div className="today-head"><strong className="card-title">单词练习</strong><span className="muted">{session.remaining ? `${session.remaining} 项 · 约 ${session.remainingMinutes} 分钟` : '已完成'}</span></div>
      {!session.inProgress ? <div className="segmented" role="group" aria-label="本轮时长">
        {durationOptions(session.minutes).map((minutes) => <button key={minutes} aria-pressed={session.minutes === minutes} disabled={session.busy || session.loading} onClick={() => session.refreshQueue(minutes)}>{minutes} 分钟</button>)}
      </div> : null}
      <button className="primary-button big" aria-label="开始单词练习" disabled={session.loading} onClick={() => router.push({ name: 'session' })}>
        <span>{session.inProgress ? `继续（第 ${session.index + 1} 项）` : '开始'}</span><AppIcon name="arrow" />
      </button>
    </div>

    <div className="menu-section">
      <h2 className="group-title">听说读写</h2>
      <div className="quick-grid">
        {SKILL_ACTIVITIES.map((activity) => <button key={activity.id} className="quick-tile" aria-label={ACTIVITY_LABELS[activity.id]} onClick={() => router.push({ name: 'activity', activity: activity.id })}>
          <span className={`menu-icon tone-${activity.tone}`}><AppIcon name={activity.icon} size={20} /></span>
          <strong>{ACTIVITY_LABELS[activity.id]}</strong><small>{activity.detail}</small>
        </button>)}
        <button className="quick-tile wide" aria-label="情景对话" onClick={() => router.push({ name: 'conversation' })}>
          <span className="menu-icon tone-rose"><AppIcon name="chat" size={20} /></span>
          <strong>情景对话</strong><small>围绕一个目标，和 AI 陪练聊下去（需要联网）</small>
        </button>
      </div>
    </div>

    <div className="menu-section">
      <h2 className="group-title">复盘与检查</h2>
      <div className="menu-group">
        <HubRow label={ACTIVITY_LABELS.delayed} detail="1 / 7 / 30 日无提示回忆" count={overview.dueDelayed} icon="clock" onClick={() => router.push({ name: 'activity', activity: 'delayed' })} />
        <HubRow label={ACTIVITY_LABELS.mistake} detail={overview.mistakes ? `共 ${overview.mistakes} 条，遮住参考重做` : '记下卡住的地方，之后重做'} count={overview.dueMistakes} icon="note" onClick={() => router.push({ name: 'mistakes' })} />
        {CHECK_ACTIVITIES.map((activity) => <HubRow key={activity.id} label={ACTIVITY_LABELS[activity.id]} detail={activity.detail} icon={activity.id === 'diagnostic' ? 'check' : 'spark'} onClick={() => router.push({ name: 'activity', activity: activity.id })} />)}
      </div>
    </div>
  </section>;
}

function HubRow({ label, detail, count, icon, onClick }: { label: string; detail: string; count?: number; icon: 'clock' | 'note' | 'check' | 'spark'; onClick: () => void }) {
  return <button className="menu-row" aria-label={label} onClick={onClick}>
    <span className="menu-icon tone-slate"><AppIcon name={icon} size={20} /></span>
    <span><strong>{label}</strong><small>{detail}</small></span>
    {count ? <span className="count-badge">{count} 项到期</span> : null}
    <AppIcon name="chevron" size={18} />
  </button>;
}
