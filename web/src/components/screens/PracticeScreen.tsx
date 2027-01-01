'use client';
import { ACTIVITY_LABELS, SKILL_ACTIVITIES } from '../practice/activities';
import type { Overview } from '../app/hooks';
import type { Router } from '../app/router';
import { MenuRow } from './TodayScreen';

/** Single exercises, for when the learner wants one of them now. The daily lesson brings each of them round by itself. */
export function PracticeScreen({ overview, router }: { overview: Overview; router: Router }) {
  return <section className="stack">
    <p className="tip">这些会轮流排进每天的课，想单独练就点进来。</p>
    <div className="menu-group">
      <MenuRow title="情景对话" detail="它先开口，你用嘴说或打字" icon="chat" place="talk" onClick={() => router.push({ name: 'conversation' })} />
      <MenuRow title="听着学" detail="不看屏幕，连着听词和文章" icon="play" place="listen" onClick={() => router.push({ name: 'listen' })} />
      {SKILL_ACTIVITIES.map((activity) => <MenuRow key={activity.id} title={ACTIVITY_LABELS[activity.id]} detail={activity.detail} icon={activity.icon} place={activity.id} onClick={() => router.push({ name: 'activity', activity: activity.id })} />)}
    </div>
    <div className="menu-group">
      <MenuRow title={ACTIVITY_LABELS.mistake} detail="造句、对话里说错的，自动收在这里" value={overview.dueMistakes ? `${overview.dueMistakes} 条` : undefined} icon="target" place="mistake" onClick={() => router.push({ name: 'mistakes' })} />
      <MenuRow title={ACTIVITY_LABELS.delayed} detail="过 1、7、30 天再考一次" value={overview.dueDelayed ? `${overview.dueDelayed} 个` : undefined} icon="clock" place="delayed" onClick={() => router.push({ name: 'activity', activity: 'delayed' })} />
    </div>
  </section>;
}
