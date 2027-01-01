'use client';
import { useState } from 'react';
import { avatarUrl, COMPANIONS, figureUrl, greetingOf, MAX_PERSONA, savePersona, type ActiveCompanion, type CompanionChoice, type Form } from '@/lib/companions';
import { AppIcon } from '../AppIcon';
import { MenuRow } from './TodayScreen';
import { changeCompanion, Figure, showCompanion, useCompanion } from '../companion/useCompanion';

/** What the figure on the stage shows, one after another as it is tapped. */
const SHOW = ['happy', 'thinking', 'surprised', 'pat', 'reading', 'proud', 'puffed', 'sulk', 'sleeping', 'idle'];

/** Who the agent appears as: a character, how it is drawn, and in a fold how it speaks. */
export function CompanionScreen({ onIcons }: { onIcons: () => void }) {
  const who = useCompanion();
  const [error, setError] = useState('');
  const change = (patch: Partial<CompanionChoice>) => { setError(''); changeCompanion(patch).catch((reason) => setError(reason instanceof Error ? reason.message : '没有保存成功，请重试。')); };
  return <section className="stack">
    {who ? <Stage key={who.companion.id} who={who} /> : <div className="panel stack companion-none"><h2>让谁陪你学？</h2><p>选一个，应用会换上对应的配色，屏幕边上也会多一个小人。点一下小人，随时问 AI。</p></div>}
    <div className="companion-grid" role="group" aria-label="选择形象">
      <button className="companion-pick" aria-pressed={!who} onClick={() => change({ id: '' })}><span className="companion-face"><AppIcon name="close" size={24} /></span>不用</button>
      {COMPANIONS.map((item) => <button key={item.id} className="companion-pick" aria-pressed={who?.companion.id === item.id} onClick={() => change({ id: item.id })}><span className="companion-face"><img src={avatarUrl(item.id)} alt="" /></span>{item.name}</button>)}
    </div>
    {error ? <p className="error" role="alert">{error}</p> : null}
    {who ? <>
      <div className="segmented" role="group" aria-label="样子">{([{ id: 'q', label: 'Q 版' }, { id: 'full', label: '立绘' }] as Array<{ id: Form; label: string }>).map((option) => <button key={option.id} aria-pressed={who.form === option.id} onClick={() => change({ form: option.id })}>{option.label}</button>)}</div>
      <section className="panel stack"><label><input type="checkbox" checked={!who.away} onChange={(event) => change({ away: !event.target.checked })} />在屏幕上陪着我</label><small>点一下问 AI，按住摸摸头，也可以拖到别的地方。</small></section>
      <div className="menu-group"><MenuRow title="图标" value={who.plainIcons ? '简洁线条' : `跟着${who.companion.short}`} icon="spark" place="assistant" onClick={onIcons} /></div>
      <Persona key={'note' + who.companion.id} who={who} onSaved={showCompanion} />
      <p className="tip center">形象只决定样子和语气，回答的还是你连接的那个 AI。</p>
    </> : null}
    {COMPANIONS.length ? <details className="fold quiet"><summary>图是谁画的</summary><div className="more-list">
      <p>立绘出自 B 站画师 ZipZipPipe；DeepSeek 娘的原型是上善无形的“溟月”。八种表情由 lmy414 按原画补全，Q 版由 CrossPet 按这些设定重绘，两者都用了 AI 生图。</p>
      <p>图片按 CC BY-NC-SA 4.0 使用：要署名、不能商用、改了要用同样的协议分享。我们只做了抠图和缩小。</p>
      <p>都是社区同人形象，跟 DeepSeek、Anthropic、OpenAI、阿里巴巴、xAI、月之暗面、智谱和 Google 没有关系，也不代表这些公司。</p>
    </div></details> : null}
  </section>;
}

function Stage({ who }: { who: ActiveCompanion }) {
  const { companion, form } = who;
  const [at, setAt] = useState(-1);
  const [hello] = useState(() => greetingOf(companion));
  const pose = at < 0 ? hello.pose : SHOW[at % SHOW.length];
  return <button className={`companion-stage ${form}`} aria-label={`${companion.name}，点一下换个神态`} onClick={() => setAt(at + 1)}>
    <img className="companion-tall" src={figureUrl(companion.id)} alt="" />
    <span className="companion-card"><Figure id={companion.id} form={form} pose={pose} /><strong>{companion.name}</strong><small>{at < 0 ? hello.text : companion.about}</small></span>
  </button>;
}

function Persona({ who, onSaved }: { who: ActiveCompanion; onSaved: (choice: CompanionChoice) => void }) {
  const { companion } = who;
  const [text, setText] = useState(who.persona);
  const [message, setMessage] = useState('');
  async function save(words: string, done: string) {
    try { onSaved(await savePersona(companion.id, words)); setText(words.trim() || companion.persona); setMessage(done); } catch (reason) { setMessage(reason instanceof Error ? reason.message : '没有保存成功，请重试。'); }
  }
  return <details className="fold"><summary>人设<span className="fold-meta">{who.own ? '改过' : ''}</span></summary><div className="stack">
    <label>{companion.name}怎么说话<textarea className="persona" rows={7} maxLength={MAX_PERSONA} value={text} onChange={(event) => { setText(event.target.value); setMessage(''); }} /></label>
    <small>写性格、口头禅、怎么称呼你都行。每次跟它说话时，这段会一起发给你连接的 AI。</small>
    <div className="card-actions"><button className="secondary-button" disabled={!who.own && text === companion.persona} onClick={() => save('', '换回原来的了。')}>恢复原来的</button><button className="primary-button" disabled={!text.trim() || text.trim() === who.persona} onClick={() => save(text, '记住了，下一句话就用新的。')}>保存</button></div>
    {message ? <p role="status">{message}</p> : null}
  </div></details>;
}
