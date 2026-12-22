'use client';
import { useEffect, useState } from 'react';
import { AppIcon, type IconName } from '../AppIcon';
import type { Overview } from '../app/hooks';
import type { Router } from '../app/router';
import type { WordSessionState } from '../session/useWordSession';

const SETUP_DISMISSED = 'lexis-setup-dismissed';

/** Answers one question: what should I do right now? Only work that actually exists gets a row. */
export function TodayScreen({ session, overview, router }: { session: WordSessionState; overview: Overview; router: Router }) {
  const ready = !session.loading && Boolean(session.queue);
  const started = session.index > 0;
  const [setupDismissed, setSetupDismissed] = useState(true);
  useEffect(() => {
    try { setSetupDismissed(localStorage.getItem(SETUP_DISMISSED) === '1'); } catch { setSetupDismissed(false); }
  }, []);
  const profile = overview.profile;
  const needsSetup = !setupDismissed && profile.level === '未诊断' && !profile.interests;

  const tasks: Array<{ id: string; label: string; title: string; detail: string; icon: IconName; tone: string; go: () => void }> = [];
  if (overview.dueDelayed) tasks.push({ id: 'delayed', label: '去做到期复测', title: `到期复测 ${overview.dueDelayed} 项`, detail: '1 / 7 / 30 日无提示回忆，先于单词练习做更准', icon: 'clock', tone: 'amber', go: () => router.push({ name: 'activity', activity: 'delayed' }) });
  if (overview.dueMistakes) tasks.push({ id: 'mistakes', label: '去重做错题', title: `错题再练 ${overview.dueMistakes} 条`, detail: '遮住参考，重新表达一次', icon: 'note', tone: 'rose', go: () => router.push({ name: 'mistakes' }) });

  return <section className="today-page">
    <div className="today-card">
      <span className="eyebrow">单词练习</span>
      <div className="today-count">
        {session.loading ? <span className="today-empty">正在准备…</span>
          : session.remaining ? <><strong>{session.remaining}</strong><span>{started ? '项待完成' : '项任务'}</span></>
          : <span className="today-empty">{session.total ? '这一轮练完了' : '今天没有到期单词'}</span>}
      </div>
      {ready && session.remaining ? <div className="today-split" aria-label="任务构成">
        <span><i className="dot review" aria-hidden="true" />复习 {session.remainingReviews}</span>
        <span><i className="dot new" aria-hidden="true" />新词 {session.remainingNew}</span>
        <span>约 {session.remainingMinutes} 分钟</span>
      </div> : null}
      {ready && !started && session.dueTotal > session.total ? <p className="today-more">共 {session.dueTotal} 项到期，先练这一轮就好。</p> : null}
      <button className="primary-button big" aria-label="开始主动回忆" disabled={!ready} onClick={() => router.push({ name: 'session' })}>
        <span>{session.loading ? '准备中…' : session.remaining ? (started ? '继续练习' : '开始练习') : '查看练习'}</span><AppIcon name="arrow" />
      </button>
    </div>

    {tasks.length ? <div className="menu-section">
      <h2 className="group-title">今天还要做</h2>
      <div className="menu-group">{tasks.map((task) => <TaskRow key={task.id} {...task} />)}</div>
    </div> : null}

    <div className="menu-section">
      <h2 className="group-title">有时间的话</h2>
      <div className="menu-group">
        {overview.pendingWords ? <TaskRow label="去核对生词" title={`核对新词（${overview.pendingWords} 个候选）`} detail="确认释义后进入学习；查词加入的词 AI 也会处理" icon="library" tone="blue" go={() => router.switchTab('library')} /> : null}
        <TaskRow label="去阅读" title="读一篇英文" detail="点词看释义，双击句子看翻译" icon="book" tone="green" go={() => router.switchTab('reading')} />
        <TaskRow label="去专项练习" title="练听说读写" detail="听写、跟读、写作、情景对话" icon="cards" tone="violet" go={() => router.switchTab('practice')} />
      </div>
    </div>

    {needsSetup ? <div className="setup-card">
      <div><strong>告诉 Lexis 你的目标</strong><small>设置每日时长和新词上限，安排会更贴合你。</small></div>
      <div className="setup-actions">
        <button className="secondary-button" aria-label="去设置学习计划" onClick={() => router.push({ name: 'plan' })}>去设置</button>
        <button className="icon-button plain" aria-label="不再提示" onClick={() => { setSetupDismissed(true); try { localStorage.setItem(SETUP_DISMISSED, '1'); } catch {} }}><AppIcon name="close" size={18} /></button>
      </div>
    </div> : null}

    <button className="stat-row" aria-label="查看学习证据" onClick={() => router.push({ name: 'evidence' })}>
      <span><strong>{overview.records}</strong><small>累计练习记录</small></span>
      <span><strong>{overview.mistakes}</strong><small>错题</small></span>
      <AppIcon name="chevron" size={18} />
    </button>
    <div className="content-note"><AppIcon name="shield" size={16} /><span>本地练习可离线使用 · 内容仍为演示词库</span></div>
  </section>;
}

function TaskRow({ label, title, detail, icon, tone, go }: { id?: string; label: string; title: string; detail: string; icon: IconName; tone: string; go: () => void }) {
  return <button className="menu-row" aria-label={label} onClick={go}>
    <span className={`menu-icon tone-${tone}`}><AppIcon name={icon} size={20} /></span>
    <span><strong>{title}</strong><small>{detail}</small></span>
    <AppIcon name="chevron" size={18} />
  </button>;
}
