'use client';
import { useEffect, useRef, useState } from 'react';
import type { AskModel } from '@/lib/ai-vocabulary';
import { clearChat, saveChat, SCREENS, talkToCoach, type Act, type ScreenId } from '@/lib/coach';
import type { ChatEntry } from '@/lib/learning-extension';
import { getLearningHub } from '@/lib/learning-hub';
import { runAgent } from '@/lib/model-connection';
import { AppIcon } from '../AppIcon';
import type { Overview } from '../app/hooks';
import type { Route, Router } from '../app/router';
import type { WordSessionState } from '../session/useWordSession';

const askCoach: AskModel = (input, check) => runAgent('coach', input, check, 60000);
const IDEAS = ['下周要去日本出差', '今天只有 10 分钟', '我最近哪里总出错？', '帮我翻译或改一段英文'];
export function screenRoute(open: NonNullable<Act['open']>): Route {
  const routes: Record<ScreenId, Route> = {
    words: { name: 'session' }, read: open.article ? { name: 'reader', source: 'personal', id: open.article } : { name: 'reading' }, talk: { name: 'conversation', scene: open.scene }, listening: { name: 'activity', activity: 'listening' },
    speaking: { name: 'activity', activity: 'speaking' }, writing: { name: 'activity', activity: 'writing' }, mistake: { name: 'mistakes' }, records: { name: 'records' }, library: { name: 'library' }, add_words: { name: 'add-words' }, material: { name: 'material' }, about: { name: 'about' }, plan: { name: 'plan' },
  };
  return routes[open.screen];
}

/** Talk to the agent. What it did stands under its answer as the app saw it, each with a way back. */
export function AgentScreen({ ask, session, overview, router, onChanged }: { ask?: string; session: WordSessionState; overview: Overview; router: Router; onChanged: () => void }) {
  const [chat, setChat] = useState<ChatEntry[] | null>(null);
  const [acts, setActs] = useState<Array<Act & { undone?: boolean }>>([]);
  const [replies, setReplies] = useState<string[]>([]);
  const [input, setInput] = useState(ask ?? '');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false), end = useRef<HTMLDivElement>(null), live = useRef(true);
  useEffect(() => { live.current = true; getLearningHub().then((hub) => setChat(hub.extension.chat ?? [])).catch(() => setChat([])); return () => { live.current = false; }; }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'instant' }); }, [chat, pending, acts.length, replies.length]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || lock.current || !chat) return;
    lock.current = true;
    setPending(message);
    setInput('');
    setReplies([]);
    setActs([]);
    setError('');
    try {
      const turn = await talkToCoach(message, chat, { queue: session.queue }, askCoach, (act) => { if (live.current) setActs((list) => [...list, act]); });
      const saved = await saveChat([{ role: 'user', text: message }, { role: 'assistant', text: turn.say, model: turn.model, ...(turn.acts.some((act) => act.text) ? { acts: turn.acts.map((act) => act.text).filter(Boolean) } : {}) }]);
      // Words, plan and theme may all have moved, also when the learner has left the screen meanwhile.
      if (turn.acts.length) { onChanged(); session.takeNew().catch(() => {}); }
      if (!live.current) return;
      setChat(saved);
      setReplies(turn.replies);
    } catch (reason) {
      if (!live.current) return;
      setInput(message);
      setError(reason instanceof Error ? reason.message : '没有回答成功，请重试。');
    } finally {
      lock.current = false;
      if (live.current) setPending('');
    }
  }
  async function undo(act: Act) {
    try { await act.undo!(); setActs((list) => list.map((item) => item === act ? { ...item, undone: true } : item)); onChanged(); session.takeNew().catch(() => {}); } catch { setError('没有撤销成功，请重试。'); }
  }

  if (!overview.aiEnabled) return <section className="panel stack">
    <h2>连接一个 AI，它就能动手</h2>
    <p>跟它说“下周去日本出差”“今天只有 10 分钟”，它会换词、写文章、改计划。也可以问英语问题，或让它翻译、改写一段英文。</p>
    <button className="primary-button" onClick={() => router.push({ name: 'models' })}>去连接 AI</button>
    <p className="tip">不连接也能背词、查词和读自带的文章。</p>
  </section>;
  if (!chat) return <p className="loading" role="status">正在打开…</p>;
  const busy = Boolean(pending), last = chat.at(-1);
  return <section className="agent-page">
    <div className="conversation-log agent-log" role="log" aria-label="和 Lexis 的对话">
      {!chat.length && !pending ? <div className="agent-hello"><AppIcon name="spark" size={34} /><h2>想学什么，直接说</h2><p>我会改计划、选词、写文章，做了什么都写在下面，不合适就撤销。</p></div> : null}
      {chat.slice(-30).map((turn) => <div className={`conversation-turn ${turn.role}`} key={turn.id}><p>{turn.text}</p>
        {turn === last && acts.length ? null : turn.acts?.map((act) => <small className="act-line" key={act}>✓ {act}</small>)}</div>)}
      {pending ? <div className="conversation-turn user"><p>{pending}</p></div> : null}
      {acts.length ? <div className="act-list">{acts.map((act, at) => act.text ? <div className="act" key={at}><span>{act.undone ? <s>{act.text}</s> : <>✓ {act.text}</>}</span>{act.undo && !act.undone && !busy ? <button className="text-button" onClick={() => undo(act)}>撤销</button> : null}</div> : null)}
        {busy ? null : acts.filter((act) => act.open).map((act, at) => <button className="secondary-button" key={'open' + at} onClick={() => router.push(screenRoute(act.open!))}>{SCREENS[act.open!.screen]}</button>)}</div> : null}
      {busy ? <p className="tip" role="status">{acts.length ? '还在做…' : '正在想…'}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div ref={end} className="log-end" />
    </div>
    <div className="agent-input">
      {!busy && (replies.length || !chat.length) ? <div className="chip-row">{(replies.length ? replies : IDEAS).map((text) => <button key={text} className="chip" onClick={() => text === IDEAS[3] ? setInput('翻译这段：') : send(text)}>{text}</button>)}</div> : null}
      <form onSubmit={(event) => { event.preventDefault(); send(input); }}>
        <textarea rows={1} aria-label="跟 Lexis 说" maxLength={4000} value={input} placeholder="说说你的情况，或问个问题" onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }} />
        <button className="icon-button send-button" aria-label="发送" disabled={busy || !input.trim()}><AppIcon name="arrow" /></button>
      </form>
      <p className="tip center">会把你的计划、进度和这段对话发给你连接的 AI。{chat.length ? <button className="text-button" disabled={busy} onClick={() => clearChat().then(() => { setChat([]); setActs([]); setReplies([]); })}>清空对话</button> : null}</p>
    </div>
  </section>;
}
