'use client';
import { useEffect, useRef, useState } from 'react';
import type { AskModel } from '@/lib/ai-vocabulary';
import { clearChat, didOf, newHalt, saveChat, SCREENS, talkToCoach, undoDid, type Act, type Halt, type Looking, type ScreenId } from '@/lib/coach';
import { figureUrl, greetingOf, lineOf, MOODS } from '@/lib/companions';
import type { ChatEntry, Did } from '@/lib/learning-extension';
import { localDate } from '@/lib/local-content';
import { getLearningHub } from '@/lib/learning-hub';
import { runAgent } from '@/lib/model-connection';
import { AppIcon } from '../AppIcon';
import type { Overview } from '../app/hooks';
import type { Route, Router } from '../app/router';
import { Figure, useCompanion } from '../companion/useCompanion';
import type { WordSessionState } from '../session/useWordSession';

const askCoach: AskModel = (input, check) => runAgent('coach', input, check, 60000);
/** What people ask about the thing in front of them. */
const ABOUT: Record<Looking['kind'], string[]> = { word: ['怎么记住它？', '再给两个例句', '和哪些词容易混？'], sentence: ['这句什么意思？', '为什么这样说？', '换个简单的说法'], text: ['这篇讲了什么？', '挑三个值得学的说法', '考我一个问题'] };
const IDEAS = ['下周要去日本出差', '今天只有 10 分钟', '我最近哪里总出错？', '帮我翻译或改一段英文'];
export function screenRoute(open: NonNullable<Act['open']>): Route {
  const routes: Record<ScreenId, Route> = {
    words: { name: 'session' }, read: open.article ? { name: 'reader', source: 'personal', id: open.article } : { name: 'reading' }, talk: { name: 'conversation', scene: open.scene }, listening: { name: 'activity', activity: 'listening' },
    speaking: { name: 'activity', activity: 'speaking' }, writing: { name: 'activity', activity: 'writing' }, mistake: { name: 'mistakes' }, records: { name: 'records' }, library: { name: 'library' }, add_words: { name: 'add-words' }, material: { name: 'material' }, about: { name: 'about' }, plan: { name: 'plan' },
  };
  return routes[open.screen];
}

/** What the character does while the agent works, from what the app says it is doing. */
const poseWhile = (doing: string) => /挑|看/.test(doing) ? 'searching' : /写/.test(doing) ? 'writing' : /改|加|做/.test(doing) ? 'running' : 'thinking';

/** Talk to the agent. What it did stands under its answer as the app saw it, each with a way back until the day ends. */
export function AgentScreen({ ask, looking: shown, session, overview, router, onChanged }: { ask?: string; /** What was on screen when the learner came here. */ looking?: Looking; session: WordSessionState; overview: Overview; router: Router; onChanged: (words: boolean) => void }) {
  const [chat, setChat] = useState<ChatEntry[] | null>(null);
  /** What the answer under way has done so far; afterwards it is part of the talk. */
  const [acts, setActs] = useState<Act[]>([]);
  const [doing, setDoing] = useState('');
  const [slow, setSlow] = useState(false);
  const [looking, setLooking] = useState(shown);
  const [replies, setReplies] = useState<string[]>([]);
  const [input, setInput] = useState(ask ?? '');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const who = useCompanion();
  const [pose, setPose] = useState('listening');
  /** A word of the character's own while it is slow or after it failed. */
  const [quip, setQuip] = useState('');
  const [hello] = useState(() => who ? overview.aiEnabled ? greetingOf(who.companion) : { pose: 'asking', text: lineOf(who.companion, 'offline') } : null);
  const lock = useRef(false), halt = useRef<Halt | null>(null), end = useRef<HTMLDivElement>(null), live = useRef(true);
  useEffect(() => { live.current = true; getLearningHub().then((hub) => setChat(hub.extension.chat ?? [])).catch(() => setChat([])); return () => { live.current = false; }; }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'instant' }); }, [chat, pending, acts.length, replies.length]);

  const busy = Boolean(pending);
  // A look is for the moment it was said in; afterwards the character just listens.
  useEffect(() => { if (busy || pose === 'listening') return; const timer = setTimeout(() => setPose('listening'), 9000); return () => clearTimeout(timer); }, [pose, busy]);
  async function send(text: string) {
    const message = text.trim();
    if (!message || lock.current || !chat) return;
    lock.current = true;
    // One of its own for each message, so that stopping this one can never be undone by the next.
    const mine = halt.current = newHalt();
    setPending(message);
    setInput('');
    setReplies([]);
    setActs([]);
    setError('');
    setQuip('');
    setSlow(false);
    const waiting = setTimeout(() => { setSlow(true); setQuip(who ? lineOf(who.companion, 'wait') : ''); }, 8000);
    try {
      const turn = await talkToCoach(message, chat, { queue: session.queue, looking }, askCoach, (act) => {
        // Another length for today counts from this moment, not from the end of a long answer.
        if (act.undo?.kind === 'lesson' && ('minutes' in act.undo.before || act.undo.unset?.includes('minutes'))) session.takeNew().catch(() => {});
        if (live.current) setActs((all) => [...all, act]);
      }, { onStep: (step) => { if (live.current && !mine.stopped) setDoing(step); }, halt: mine });
      const kept = didOf(turn.acts);
      const saved = await saveChat([{ role: 'user', text: message }, { role: 'assistant', text: turn.say, ...(turn.model ? { model: turn.model } : {}), ...(kept.some((one) => one.text) ? { acts: kept.map((one) => one.text).filter(Boolean) } : {}), ...(kept.length ? { did: kept } : {}) }]);
      // Words, plan and theme may all have moved, also when the learner has left the screen meanwhile.
      if (turn.acts.length) onChanged(true);
      if (!live.current) return;
      setChat(saved);
      setActs([]);
      setReplies(turn.replies);
      setQuip('');
      setPose(turn.mood ? MOODS[turn.mood] : kept.some((one) => one.text) ? 'proud' : 'happy');
    } catch (reason) {
      if (!live.current) return;
      setInput(message);
      setError(reason instanceof Error ? reason.message : '没有回答成功，请重试。');
      setPose('oops');
      setQuip(who ? lineOf(who.companion, 'fail') : '');
    } finally {
      clearTimeout(waiting);
      lock.current = false;
      if (live.current) { setPending(''); setDoing(''); }
    }
  }
  async function undo(entry: ChatEntry, at: number) {
    try { setChat(await undoDid(entry.id, at)); onChanged(true); } catch (reason) { setError(reason instanceof Error ? reason.message : '没有撤销成功，请重试。'); }
  }
  /** Lines of what was done; the way back is open on the day itself, because later changes build on it. */
  function lines(entry: ChatEntry, latest: boolean) {
    const today = localDate(new Date(entry.created_at)) === localDate();
    if (!entry.did) return entry.acts?.map((act) => <small className="act-line" key={act}>✓ {act}</small>);
    const said = entry.did.map((one, at) => ({ one, at })).filter(({ one }) => one.text), opens = entry.did.filter((one): one is Did & { open: NonNullable<Did['open']> } => Boolean(one.open));
    return <>{said.length ? <div className="act-list">{said.map(({ one, at }) => <div className="act" key={at}><span>{one.undone ? <s>{one.text}</s> : <>✓ {one.text}</>}</span>{one.undo && !one.undone && today && !busy ? <button className="text-button" onClick={() => undo(entry, at)}>撤销</button> : null}</div>)}</div> : null}
      {latest && !busy && opens.length ? <div className="act-list">{opens.map((one, at) => <button className="secondary-button" key={at} onClick={() => router.push(screenRoute(one.open as NonNullable<Act['open']>))}>{SCREENS[one.open.screen as ScreenId]}</button>)}</div> : null}</>;
  }

  if (!overview.aiEnabled) return <section className="panel stack">
    {who && hello ? <div className="agent-figure"><Figure id={who.companion.id} form={who.form} pose={hello.pose} /><p className="figure-says">{hello.text}</p></div> : null}
    <h2>连接一个 AI，它就能动手</h2>
    <p>跟它说“下周去日本出差”“今天只有 10 分钟”，它会换词、写文章、改计划。也可以问英语问题，或让它翻译、改写一段英文。</p>
    <button className="primary-button" onClick={() => router.push({ name: 'models' })}>去连接 AI</button>
    <p className="tip">不连接也能背词、查词和读自带的文章。</p>
  </section>;
  if (!chat) return <p className="loading" role="status">正在打开…</p>;
  const last = chat.at(-1);
  return <section className="agent-page">
    <div className="conversation-log agent-log" role="log" aria-label="和 Lexis 的对话">
      {!chat.length && !pending ? <div className={`agent-hello ${who ? 'with-figure' : ''}`}>{who && hello ? <>{who.form === 'full' ? <img className="companion-tall" src={figureUrl(who.companion.id)} alt="" /> : <Figure id={who.companion.id} form="q" pose={hello.pose} />}<h2>{hello.text}</h2></> : <><AppIcon name="spark" size={34} /><h2>想学什么，直接说</h2></>}<p>我会改计划、选词、写文章，做了什么都写在下面，不合适就撤销。</p></div> : null}
      {chat.slice(-30).map((turn) => <div className={`conversation-turn ${turn.role}`} key={turn.id}><p>{turn.text}</p>{lines(turn, turn === last)}</div>)}
      {pending ? <div className="conversation-turn user"><p>{pending}</p></div> : null}
      {acts.some((act) => act.text) ? <div className="act-list">{acts.map((act, at) => act.text ? <div className="act" key={at}><span>✓ {act.text}</span></div> : null)}</div> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {busy || who && (chat.length || pending) ? <div className={who ? 'agent-figure' : undefined}>
        {who ? <Figure id={who.companion.id} form={who.form} pose={busy ? poseWhile(doing) : pose} /> : null}
        {quip ? <p className="figure-says">{quip}</p> : null}
        {busy ? <p className="tip waiting" role="status">{doing || '正在想…'}{slow ? <button className="text-button" onClick={() => { halt.current?.stop(); setDoing('正在停…'); setSlow(false); }}>停下</button> : null}</p> : null}
      </div> : null}
      <div ref={end} className="log-end" />
    </div>
    <div className="agent-input">
      {looking ? <p className="looking-at"><span>正在问：{looking.text.length > 40 ? looking.text.slice(0, 40) + '…' : looking.text}</span><button className="icon-button plain" aria-label="不问这个了" onClick={() => setLooking(undefined)}><AppIcon name="close" size={16} /></button></p> : null}
      {!busy && (replies.length || looking || !chat.length) ? <div className="chip-row">{(replies.length ? replies : looking ? ABOUT[looking.kind] : IDEAS).map((text) => <button key={text} className="chip" onClick={() => !looking && text === IDEAS[3] ? setInput('翻译这段：') : send(text)}>{text}</button>)}</div> : null}
      <form onSubmit={(event) => { event.preventDefault(); send(input); }}>
        <textarea rows={1} aria-label={`跟 ${who?.companion.name ?? 'Lexis'} 说`} maxLength={4000} value={input} placeholder="说说你的情况，或问个问题" onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }} />
        <button className="icon-button send-button" aria-label="发送" disabled={busy || !input.trim()}><AppIcon name="arrow" /></button>
      </form>
      <p className="tip center">会把你的计划、进度{looking ? '、你正在看的内容' : ''}和这段对话发给你连接的 AI。{chat.length ? <button className="text-button" disabled={busy} onClick={() => clearChat().then(() => { setChat([]); setReplies([]); })}>清空对话</button> : null}</p>
    </div>
  </section>;
}
