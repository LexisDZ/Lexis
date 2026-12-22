'use client';
import { useEffect, useRef, useState } from 'react';
import { getAgentPlan } from '@/lib/api';
import { saveBackupFile } from '@/lib/backup-files';
import { exportResearch, getLearningHub, saveProfile } from '@/lib/learning-hub';
import { emptyExtension } from '@/lib/learning-extension';
import type { AgentPlan } from '@/lib/types';
import { AppIcon, type IconName } from '../AppIcon';
import { HumanReview } from '../HumanReview';
import { LearningExperiment } from '../LearningExperiment';
import { OfflineWebControl } from '../OfflineWebControl';
import { ReminderControl } from '../ReminderControl';
import { SkillMap } from '../SkillMap';
import { ThemeControl } from '../ThemeControl';
import { ACTIVITY_LABELS } from '../practice/activities';
import type { Overview } from '../app/hooks';
import type { Route, Router } from '../app/router';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const MENU: ReadonlyArray<{ title: string; items: ReadonlyArray<{ route: Route; icon: IconName; tone: string; title: string; detail: string }> }> = [
  { title: '学习', items: [
    { route: { name: 'evidence' }, icon: 'note', tone: 'rose', title: '学习证据', detail: '能力地图、1 / 7 / 30 日复测与历史记录' },
    { route: { name: 'plan' }, icon: 'clock', tone: 'amber', title: '学习计划', detail: '目标、每日时长和新词上限' },
  ] },
  { title: 'AI 与数据', items: [
    { route: { name: 'models' }, icon: 'spark', tone: 'violet', title: 'AI 模型', detail: '主模型、轻量模型与任务分配' },
    { route: { name: 'data' }, icon: 'backup', tone: 'slate', title: '数据备份', detail: '保存记录，换手机也能继续' },
    { route: { name: 'about' }, icon: 'shield', tone: 'slate', title: '学习说明', detail: '了解回忆、反馈与间隔复习' },
  ] },
];

export function MeScreen({ overview, router }: { overview: Overview; router: Router }) {
  return <section className="stack my-page">
    <div className="profile-card">
      <div className="avatar"><AppIcon name="user" size={26} /></div>
      <div className="profile-stats">
        <div><strong>{overview.records}</strong><span>练习记录</span></div>
        <div><strong>{overview.mistakes}</strong><span>错题</span></div>
        <div><strong>{overview.pendingWords}</strong><span>待核对词</span></div>
      </div>
    </div>
    {MENU.map((group) => <div key={group.title} className="menu-section">
      <h2 className="group-title">{group.title}</h2>
      <div className="menu-group">{group.items.map((item) => <button className="menu-row" key={item.title} aria-label={item.title} onClick={() => router.push(item.route)}>
        <span className={`menu-icon tone-${item.tone}`}><AppIcon name={item.icon} size={20} /></span>
        <span><strong>{item.title}</strong><small>{item.detail}</small></span>
        <AppIcon name="chevron" size={18} />
      </button>)}</div>
    </div>)}
    <div className="menu-section">
      <h2 className="group-title">偏好</h2>
      <div className="stack"><ThemeControl /><ReminderControl /><OfflineWebControl /></div>
    </div>
    <div className="content-note"><AppIcon name="shield" size={16} /><span>学习记录只保存在这台设备 · 12 个初始词，可加载 1000 词候选包与自选材料</span></div>
  </section>;
}

export function PlanScreen({ onChanged }: { onChanged: (dailyMinutes: number) => void }) {
  const [profile, setProfile] = useState(emptyExtension().profile);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    getLearningHub().then((hub) => { setProfile(hub.extension.profile); setLoaded(true); }).catch(() => setMessage('学习资料暂时无法读取。'));
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await saveProfile(profile);
      setMessage('学习计划已保存。');
      onChanged(profile.dailyMinutes);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!loaded) return <p className="loading" role="status">{message || '正在读取…'}</p>;
  return <section className="stack learning-hub">
    <form className="panel stack" onSubmit={submit}>
      <h2>适合你的学习节奏</h2>
      <label>学习目标<input maxLength={200} value={profile.goal} onChange={(event) => setProfile({ ...profile, goal: event.target.value })} /></label>
      <label>自评起点<select value={profile.level} onChange={(event) => setProfile({ ...profile, level: event.target.value })}>{['未诊断', '刚开始', '能读简单句', '能读短文', '能表达复杂观点'].map((level) => <option key={level}>{level}</option>)}</select></label>
      <label>感兴趣的主题<input maxLength={500} value={profile.interests} onChange={(event) => setProfile({ ...profile, interests: event.target.value })} /></label>
      <label>每日分钟<input type="number" min={5} max={120} value={profile.dailyMinutes} onChange={(event) => setProfile({ ...profile, dailyMinutes: Number(event.target.value) })} /></label>
      <label>每日最多新词（0 为只复习）<input type="number" min={0} max={30} value={profile.newLimit} onChange={(event) => setProfile({ ...profile, newLimit: Number(event.target.value) })} /></label>
      <label><input type="checkbox" checked={profile.researchConsent} onChange={(event) => setProfile({ ...profile, researchConsent: event.target.checked })} />允许手动导出不含原回答、词条和精确时间的研究指标</label>
      <button className="primary-button" disabled={busy}>保存学习计划</button>
      <p>输入、输出、语言形式练习和熟悉材料的流利度练习都应有空间。自评起点不是 CEFR 认证。</p>
    </form>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
  </section>;
}

export function EvidenceScreen() {
  const [hub, setHub] = useState<Hub | null>(null);
  const [tab, setTab] = useState<'overview' | 'history' | 'compare'>('overview');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getLearningHub().then(setHub).catch(() => setMessage('学习资料暂时无法读取。')); }, []);
  if (!hub) return <p className="loading" role="status">{message || '正在读取学习证据…'}</p>;
  const events = hub.extension.events;
  const tutor = hub.extension.tutor ?? [];
  const consent = hub.extension.profile.researchConsent;
  return <section className="stack learning-hub">
    <div className="segmented" role="group" aria-label="学习证据分类">
      <button aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>概览</button>
      <button aria-pressed={tab === 'history'} onClick={() => setTab('history')}>记录</button>
      <button aria-pressed={tab === 'compare'} onClick={() => setTab('compare')}>个人比较</button>
    </div>
    {tab === 'overview' ? <>
      <div className="panel stack">
        <h2>看表现，而不只看次数</h2>
        <p>{hub.attempts.length} 条词汇/复述尝试 · {events.length} 条专项练习</p>
        <div className="strand-grid">{(['input', 'output', 'focus', 'fluency'] as const).map((strand, index) => {
          const subset = events.filter((event) => event.strand === strand);
          return <div className="hook-box" key={strand}><strong>{['意义输入', '意义输出', '语言形式', '流利度'][index]}</strong><p>{subset.length} 次 · {Math.round(subset.reduce((sum, event) => sum + event.duration_ms, 0) / 60000)} 分钟</p></div>;
        })}</div>
        {[1, 7, 30].map((day) => {
          const trials = events.filter((event) => event.activity === 'delayed' && event.delay_days === day && event.hints === 0);
          return <p key={day}>{day} 日无提示召回：{trials.length ? trials.filter((event) => event.correctness === 'correct').length + ' / ' + trials.length : '尚无测量'}</p>;
        })}
        <p>AI 候选反馈 {tutor.length} 条，用户标记待核对 {tutor.filter((item) => item.flagged).length} 条（标记比例不等于实际错误率）。</p>
        <p>自评量表、提示后回答和立即重建与延迟无提示成绩分开解释。样本少时不能推断学习方法的因果效果。</p>
      </div>
      <SkillMap attempts={hub.attempts} events={events} />
      <div className="panel stack">
        <h3>匿名研究指标</h3>
        <p>{consent ? '导出不会包含原回答、目标词或密钥。' : '需先在学习计划中明确同意；导出不会包含原回答、目标词或密钥。'}</p>
        <button className="secondary-button" disabled={busy || !consent} onClick={async () => {
          setBusy(true);
          setMessage('');
          try { await saveBackupFile(await exportResearch()); } catch (e) { setMessage(e instanceof Error ? e.message : '导出失败。'); } finally { setBusy(false); }
        }}>导出匿名研究指标</button>
      </div>
    </> : null}
    {tab === 'history' ? <>
      {!events.length && !tutor.length ? <div className="panel empty-state"><h2>还没有记录</h2><p>做过专项练习或用过 AI 反馈后，会显示在这里。</p></div> : null}
      {events.slice(-20).reverse().map((event) => <details className="fold" key={event.id}><summary>{ACTIVITY_LABELS[event.activity]}<span className="fold-meta">{new Date(event.created_at).toLocaleDateString()}</span></summary><div className="stack">
        <p>{event.prompt}</p>
        <p>{event.response}</p>
        {['writing', 'reading', 'speaking', 'mistake'].includes(event.activity) ? <HumanReview eventId={event.id} /> : null}
        {event.audio_data ? <audio controls src={event.audio_data} /> : null}
        <small>提示 {event.hints} 次 · {Math.round(event.duration_ms / 1000)} 秒 · {event.scoring_version} · {event.correctness}</small>
      </div></details>)}
      {tutor.slice(-20).reverse().map((item) => <details className="fold" key={item.id}><summary>{item.agent === 'human_review' ? '人工产出核对' : item.agent === 'content_review' ? '词条修订记录' : 'AI 候选反馈'} · {item.flagged ? '待核对' : item.model_id === 'human' ? '已记录' : '未审核'}</summary><div className="stack">
        <small>{item.agent} · {item.model_id} · {item.prompt_version}</small>
        <p style={{ whiteSpace: 'pre-wrap' }}>{item.output}</p>
      </div></details>)}
    </> : null}
    {tab === 'compare' ? <LearningExperiment /> : null}
    {message ? <p role="status" className="hook-box">{message}</p> : null}
  </section>;
}

export function AboutScreen() {
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  useEffect(() => { getAgentPlan().then(setPlan).catch(() => {}); }, []);
  return <section className="grid">
    <div className="panel"><h2>词汇、阅读和练习记录都在本机。</h2></div>
    {plan?.roles.map((role) => <article className="panel stack" key={role.name}>
      <h3>{role.name}</h3>
      <p>{role.responsibility}</p>
      <div className="badge-row">{role.memory_scope.map((item) => <span className="badge" key={item}>{item}</span>)}</div>
      <p><strong>输出：</strong>{role.output}</p>
    </article>)}
    <div className="panel stack"><h3>工作流</h3><ol>{plan?.workflow.map((item) => <li key={item}>{item}</li>)}</ol></div>
    <div className="panel stack"><h3>边界</h3><ul>{plan?.vector_memory_policy.map((item) => <li key={item}>{item}</li>)}</ul></div>
  </section>;
}
