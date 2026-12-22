'use client';
import { useEffect, useRef, useState } from 'react';
import { getLearningHub, saveProfile } from '@/lib/learning-hub';
import { emptyExtension, type LearnerProfile } from '@/lib/learning-extension';
import { paceSet } from '@/lib/day-agent';
import { dateAfter } from '@/lib/local-content';
import { activeDays, paceOf, retention, streak } from '@/lib/habits';
import { START_LEVELS } from '@/lib/word-screening';
import { OfflineWebControl } from '../OfflineWebControl';
import { ReminderControl } from '../ReminderControl';
import { SkillMap } from '../SkillMap';
import { ThemeControl } from '../ThemeControl';
import { ACTIVITY_LABELS } from '../practice/activities';
import { useAiEnabled } from '../app/hooks';
import type { Router } from '../app/router';
import { MenuRow } from './TodayScreen';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;

export function SettingsScreen({ router }: { router: Router }) {
  const aiEnabled = useAiEnabled();
  return <section className="stack">
    <div className="menu-group">
      <MenuRow title="它眼中的我" icon="user" onClick={() => router.push({ name: 'about' })} />
      <MenuRow title="学习计划" icon="clock" onClick={() => router.push({ name: 'plan' })} />
      <MenuRow title="学习记录" icon="note" onClick={() => router.push({ name: 'records' })} />
      <MenuRow title="学习复盘" icon="target" onClick={() => router.push({ name: 'review' })} />
      <MenuRow title="AI 设置" value={aiEnabled === null ? undefined : aiEnabled ? '已连接' : '未连接'} icon="spark" onClick={() => router.push({ name: 'models' })} />
    </div>
    <ThemeControl />
    <ReminderControl /><OfflineWebControl />
    <div className="menu-group">
      <MenuRow title="数据备份" icon="backup" onClick={() => router.push({ name: 'data' })} />
      <MenuRow title="使用帮助" icon="help" onClick={() => router.push({ name: 'help' })} />
    </div>
    <p className="tip center">学习记录只存在这台设备上</p>
  </section>;
}

/** Common values as buttons; the last one opens a field for any other number in range. */
function Choices({ label, values, value, min, max, format, onChange }: { label: string; values: number[]; value: number; min: number; max: number; format: (value: number) => string; onChange: (value: number) => void }) {
  const [custom, setCustom] = useState(!values.includes(value));
  return <div className="field"><span>{label}</span><div className="segmented" role="group" aria-label={label}>
    {values.map((option) => <button key={option} type="button" aria-pressed={!custom && option === value} onClick={() => { setCustom(false); onChange(option); }}>{format(option)}</button>)}
    <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}>自定</button>
  </div>{custom ? <input type="number" required aria-label={`${label}（${min} 到 ${max}）`} min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} /> : null}</div>;
}

export function PlanScreen({ onChanged }: { onChanged: (dailyMinutes: number) => void }) {
  const [profile, setProfile] = useState(emptyExtension().profile);
  const [loaded, setLoaded] = useState(false);
  const [learnt, setLearnt] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    getLearningHub().then((hub) => { setProfile(hub.extension.profile); setLearnt(Object.keys(hub.progress).filter((id) => id.endsWith(':meaning_to_form')).length); setLoaded(true); }).catch(() => setMessage('学习资料暂时无法读取。'));
  }, []);
  function edit(patch: Partial<LearnerProfile>) { setProfile({ ...profile, ...patch }); setMessage(''); }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await saveProfile(profile);
      paceSet();
      setMessage('已保存。');
      onChanged(profile.dailyMinutes);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!loaded) return <p className="loading" role="status">{message || '正在读取…'}</p>;
  const pace = paceOf({ ...emptyExtension(), profile }, learnt);
  return <form className="panel stack roomy" onSubmit={submit}>
    <Choices label="每天学多久" values={[10, 20, 30, 60]} min={5} max={120} value={profile.dailyMinutes} format={(value) => `${value} 分`} onChange={(dailyMinutes) => edit({ dailyMinutes })} />
    <Choices label="每天最多几个新词" values={[0, 3, 6, 10]} min={0} max={30} value={profile.newLimit} format={(value) => value ? `${value}` : '不学'} onChange={(newLimit) => edit({ newLimit })} />
    <label>学英语为了<input maxLength={200} value={profile.goal} onChange={(event) => edit({ goal: event.target.value })} /></label>
    <label>感兴趣的主题<input maxLength={500} placeholder="例如：旅行、科技、电影" value={profile.interests} onChange={(event) => edit({ interests: event.target.value })} /></label>
    <label>现在的程度<select value={profile.level} onChange={(event) => edit({ level: event.target.value })}>{[...new Set([...START_LEVELS, profile.level])].map((level) => <option key={level} value={level}>{level === '未诊断' ? '说不准' : level}</option>)}</select></label>
    <label className="switch-row"><input type="checkbox" checked={Boolean(profile.deadline)} onChange={(event) => edit({ deadline: event.target.checked ? { label: profile.goal.slice(0, 60) || '目标日', date: dateAfter(60), words: 200 } : undefined })} />有考试或出行日期</label>
    {profile.deadline ? <>
      <label>叫什么<input required maxLength={60} value={profile.deadline.label} onChange={(event) => edit({ deadline: { ...profile.deadline!, label: event.target.value } })} /></label>
      <label>哪一天<input required type="date" min={dateAfter(1)} value={profile.deadline.date} onChange={(event) => edit({ deadline: { ...profile.deadline!, date: event.target.value } })} /></label>
      <label>到那天想学多少个词<input required type="number" min={10} max={3000} value={profile.deadline.words} onChange={(event) => edit({ deadline: { ...profile.deadline!, words: Number(event.target.value) } })} /></label>
      {pace ? <div className="hook-box"><p>还有 {pace.daysLeft} 天，已经学了 {pace.learnt} 个。每天要 {pace.needed} 个新词，连复习大约 {pace.minutes} 分钟{pace.needed > 15 ? '，这样太赶了，少定一些词会更现实' : ''}。最后几天只复习，不加新词。</p>
        {pace.needed !== profile.newLimit && pace.needed >= 1 && pace.needed <= 15 ? <button type="button" className="text-button" onClick={() => edit({ newLimit: pace.needed, dailyMinutes: Math.max(profile.dailyMinutes, Math.min(120, pace.minutes)) })}>改成每天 {pace.needed} 个</button> : null}</div> : null}
      <small>每周会按进度自动调一次每天的新词数，调了会告诉你，可以改回来。</small>
    </> : null}
    <button className="primary-button" disabled={busy}>保存</button>
    {message ? <p role="status">{message}</p> : null}
  </form>;
}

export function RecordsScreen() {
  const [hub, setHub] = useState<Hub | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => { getLearningHub().then(setHub).catch(() => setMessage('学习资料暂时无法读取。')); }, []);
  if (!hub) return <p className="loading" role="status">{message || '正在读取…'}</p>;
  const { events } = hub.extension;
  const tutor = hub.extension.tutor ?? [];
  const met = new Set(hub.attempts.map((attempt) => attempt.word)).size, kept = retention(hub), days = activeDays(hub);
  return <section className="stack">
    <div className="panel stack">
      <div className="summary-row">
        <span><strong>{met}</strong><small>背过的词</small></span>
        <span><strong>{hub.attempts.length}</strong><small>回忆次数</small></span>
        <span><strong>{days.size}</strong><small>学过的天数</small></span>
      </div>
      <div className="week" aria-label={`连续 ${streak(days)} 天`}><span className="week-dots" aria-hidden="true">{Array.from({ length: 14 }, (_, at) => <i key={at} className={days.has(dateAfter(at - 13)) ? 'on' : ''} />)}</span><strong>连续 {streak(days)} 天</strong></div>
    </div>
    <div className="panel stack">
      <h2>过几天还记得吗</h2>
      {kept.some((row) => row.tries) ? kept.map((row) => <div className="meter wide" key={row.label}><span>{row.label}</span><div><i style={{ width: `${row.tries ? row.kept / row.tries * 100 : 0}%` }} /></div><strong>{row.tries >= 5 ? `${Math.round(row.kept / row.tries * 100)}%` : row.tries ? `${row.kept} / ${row.tries}` : '还没到'}</strong></div>) : <p>明天复习之后，这里会显示你还记得多少。</p>}
      <small>来自平时的复习：隔了这么久再问，不看提示还想得起来的比例。</small>
    </div>
    <SkillMap attempts={hub.attempts} events={events} />
    <details className="fold"><summary>最近的练习</summary><div className="stack">
      {!events.length && !tutor.length ? <p>还没有。做过其他练习或用过 AI 之后，会显示在这里。</p> : null}
      {events.slice(-20).reverse().map((event) => <details className="fold" key={event.id}><summary>{ACTIVITY_LABELS[event.activity]}<span className="fold-meta">{new Date(event.created_at).toLocaleDateString()}</span></summary><div className="stack">
        <p>{event.prompt}</p>
        <p>{event.response}</p>
        {event.audio_data ? <audio controls src={event.audio_data} /> : null}
        <small>{event.correctness === 'correct' ? '对了 · ' : event.correctness === 'incorrect' ? '没对 · ' : ''}用了 {Math.round(event.duration_ms / 1000)} 秒{event.hints ? '，看过提示' : ''}</small>
      </div></details>)}
      {tutor.slice(-20).reverse().map((item) => <details className="fold" key={item.id}><summary>{item.agent === 'human_review' ? '人工评分' : item.agent === 'content_review' ? '改过的词条' : 'AI 的回答'}<span className="fold-meta">{item.flagged ? '标为有误' : ''}</span></summary><div className="stack">
        <p style={{ whiteSpace: 'pre-wrap' }}>{item.output}</p>
        <small>{item.agent} · {item.model_id} · {item.prompt_version}</small>
      </div></details>)}
    </div></details>
  </section>;
}

const HELP: ReadonlyArray<[string, string[]]> = [
  ['今天的课是怎么来的', ['先复习快忘的词，再学几个新词，然后读一篇、聊几句，把你定的时间用完。', '连接 AI 后，Agent 每天定一个主题，新词、文章和对话都围着它转，还会说明为什么这样排。', '点首页的“跟 Lexis 说点什么”，说一句“下周去日本出差”或“今天只有 10 分钟”，它就会改。做了什么都写在下面，可以撤销。']],
  ['怎么背一个词', ['看中文，想英文，可以写出来，也可以只在心里想。', '点“看答案”，再点一下记得怎么样。没学过就点“不认识”，早就会就点“早就会”。', '忘了的词隔几个会再问一次。按错了，下一张卡右上角可以撤销。']],
  ['四个按钮怎么选', ['忘了：完全没想起来。', '模糊：想了很久，或不太确定。', '记得：想起来了。', '很熟：不用想就知道。', '按钮下面写着下次什么时候再问。']],
  ['为什么过几天才再问', ['快忘的时候想一次，比连着背好几遍记得牢。记得越牢，隔得越久；忘了就很快再问。']],
  ['怎么查词', ['任何英文单词，点一下就有中文释义，不用联网。', '双击一句话看整句翻译。单词都认识、连起来还是不懂，就点“看不懂？拆开讲”：先讲主干，再一块一块加上去。这两步要连接 AI。', '查到的词可以加进词库。']],
  ['新词从哪来', ['自带七个词包，按你的目标先学合适的那包，学完自动接下一包。', '连接 AI 后，它按你的目标选词；手机会按词典、词频和易混词筛一遍，合适的直接开始背，排在词包前面。', '也可以从自己的文章里挑：在别的 App 里选中文字或点“分享”，选 Lexis。']],
  ['学习复盘是什么', ['背够 30 个新词、读完 2 篇文章后，AI 会看看你哪里总出错，记下来。', '以后选新词、排顺序、写文章、讲解和对话，都会照着这些弱点调整。', '隔一阵再看有没有好转：好了就不再盯着，没好就换个办法。', '它记住的东西都在“设置 → 它眼中的我”，不对就删掉。']],
  ['AI 能改我的进度吗', ['不能。记得怎么样由你点，哪天再问由手机算。', '它能改的只有计划、新词、文章和它记下的事，每一样都能撤销。', 'AI 写的例句和回答没有人工核对，可能有错。']],
  ['记录存在哪', ['只存在这台设备上，没有账号，也不会同步。卸载会全部删除，记得常导出备份。']],
];

export function HelpScreen() {
  return <section className="stack"><div className="menu-group">{HELP.map(([title, lines]) => <details className="word-row" key={title}><summary><strong>{title}</strong></summary><div className="more-list">{lines.map((line) => <p key={line}>{line}</p>)}</div></details>)}</div></section>;
}
