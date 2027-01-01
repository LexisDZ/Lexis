'use client';
import { useEffect, useRef, useState } from 'react';
import { conversationPrompt, parseConversationReply, wordsUsed, type ConversationTurn } from '@/lib/conversation';
import type { LearnerMemory } from '@/lib/learner-memory';
import { getLearningHub, saveTutor } from '@/lib/learning-hub';
import { createMistake } from '@/lib/local-runtime';
import { finishStep } from '@/lib/daily-lesson';
import { readPhoto } from '@/lib/material';
import { runAgent } from '@/lib/model-connection';
import { AppIcon } from './AppIcon';
import { LessonNext } from './LessonNext';
import type { LessonState } from './app/useLesson';
import type { Router } from './app/router';
import { canListen, listenOnce, speakText, stopSpeaking } from './practice/audio';

const SCENES = ['在咖啡店点单', '入住酒店', '和新同事闲聊', '工作面试', '看医生', '聊聊周末'];
const MUTED = 'lexis-talk-muted', VERSION = 'conversation-json-v1';
/** Ten exchanges at most in one talk; after this many it may end. */
const ENOUGH = 3, MOST = 20;

/** A short role play. The other side speaks first and out loud; the learner answers by voice or by typing. */
export function ConversationPractice({ scene, about: given, words, aiEnabled, lesson, router, onSaved }: { scene?: string; /** A text to talk about. */ about?: string; words: string[]; aiEnabled: boolean; lesson: LessonState; router: Router; onSaved: () => void }) {
  const [about, setAbout] = useState(given);
  /** What the learner just said, until the answer is here. */
  const [sending, setSending] = useState('');
  const [reading, setReading] = useState(false);
  const enough = Math.max(ENOUGH, Math.min(lesson.steps.find((step) => step.kind === 'talk')?.count ?? ENOUGH, MOST / 2));
  const [goal, setGoal] = useState('');
  const [own, setOwn] = useState('');
  const [history, setHistory] = useState<ConversationTurn[]>([]);
  const [feedback, setFeedback] = useState<Record<number, string>>({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [ended, setEnded] = useState(false);
  const [kept, setKept] = useState(0);
  const [message, setMessage] = useState('');
  const [muted, setMuted] = useState(false);
  const [resume, setResume] = useState<{ goal: string; history: ConversationTurn[]; about?: string } | null>(null);
  const lock = useRef(false), live = useRef(true), memory = useRef<LearnerMemory | undefined>(undefined), level = useRef(''), end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    live.current = true;
    try { setMuted(localStorage.getItem(MUTED) === '1'); } catch {}
    getLearningHub().then((hub) => {
      memory.current = hub.extension.memory;
      level.current = hub.extension.profile.level;
      const last = hub.extension.tutor?.slice().reverse().find((item) => item.prompt_version === VERSION);
      if (last) try {
        const sent = JSON.parse(last.input), reply = parseConversationReply(last.output);
        if (typeof sent.goal === 'string' && Array.isArray(sent.history) && sent.history.length <= MOST - 4 && sent.input) setResume({ goal: sent.goal, ...(typeof sent.talk_about === 'string' ? { about: sent.talk_about } : {}), history: [...sent.history, { role: 'user', text: sent.input }, { role: 'assistant', text: reply.reply + '\n' + reply.next_question }] });
      } catch { /* An old talk that cannot be read is not offered. */ }
      if ((scene || given) && aiEnabled) open(scene || '聊聊刚读的文章');
    }).catch(() => setMessage('暂时无法读取学习资料。'));
    return () => { live.current = false; stopSpeaking(); };
  }, []);
  useEffect(() => { if (!ended && history.length >= MOST) finish(); }, [history.length]);
  useEffect(() => { if (ended) window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); else end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [history.length, busy, ended]);

  const say = (text: string) => { if (!muted) speakText(text, () => {}); };
  const said = history.filter((turn) => turn.role === 'user').map((turn) => turn.text).join(' '), used = wordsUsed(words, said), rounds = history.filter((turn) => turn.role === 'user').length;

  async function ask(place: string, past: ConversationTurn[], text: string, sheet = about) {
    const prompt = conversationPrompt(place, past, text, memory.current, { words, level: level.current, about: sheet });
    const result = await runAgent('conversation_tutor', prompt, (raw) => { try { parseConversationReply(raw, text); return true; } catch { return false; } });
    const reply = parseConversationReply(result.text, text);
    // The opening line is the tutor's; only an answer of the learner's is a record of practice.
    if (text) try {
      await saveTutor({ agent: 'conversation_tutor', input: prompt, output: result.text, model_id: result.modelId, prompt_version: VERSION });
      if (reply.correction) await createMistake({ source: 'conversation', prompt: `在“${place}”的对话里说的`, user_answer: reply.correction.wrong, expected_answer: reply.correction.right, note: reply.correction.why }).then(() => setKept((count) => count + 1));
    } catch { setMessage('回复已显示，但没有存进记录，请检查存储空间。'); }
    return reply;
  }
  async function guarded(run: () => Promise<void>, failed: () => void = () => {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await run(); } catch (error) { if (live.current) { failed(); setMessage(error instanceof Error ? error.message : '没有接上，请重试。'); } } finally { lock.current = false; if (live.current) setBusy(false); }
  }
  function open(place: string, sheet = about) {
    setGoal(place);
    guarded(async () => {
      const reply = await ask(place, [], '', sheet), text = reply.reply + '\n' + reply.next_question;
      if (!live.current) return;
      setHistory([{ role: 'assistant', text }]);
      say(text);
    });
  }
  function send(text: string) {
    const mine = text.trim();
    if (!mine || lock.current) return;
    setSending(mine);
    setInput('');
    guarded(async () => {
      const reply = await ask(goal, history, mine), answer = reply.reply + '\n' + reply.next_question;
      if (!live.current) return;
      if (reply.feedback) setFeedback((all) => ({ ...all, [history.length]: reply.feedback }));
      setHistory([...history, { role: 'user', text: mine }, { role: 'assistant', text: answer }]);
      say(answer);
    }, () => setInput(mine)).finally(() => { if (live.current) setSending(''); });
  }
  /** A menu, a notice, a form: the other side plays whoever belongs to it. */
  async function photo(file: File | undefined) {
    if (!file || reading) return;
    setReading(true);
    setMessage('');
    try { const text = await readPhoto(file); if (!live.current) return; setAbout(text); open('就着照片里的内容聊', text); } catch (error) { if (live.current) setMessage(error instanceof Error ? error.message : '没有读出照片里的字。'); } finally { if (live.current) setReading(false); }
  }
  async function listen() {
    if (listening || busy) return;
    setListening(true);
    setMessage('');
    try { const heard = await listenOnce(); if (live.current) send(heard); } catch (error) { if (live.current) setMessage(error instanceof Error ? error.message : '没有听清，再说一次或直接打字。'); } finally { if (live.current) setListening(false); }
  }
  function finish() { stopSpeaking(); setEnded(true); finishStep('talk').catch(() => {}).then(onSaved); }

  if (!aiEnabled) return <section className="panel stack"><h2>先连接一个 AI</h2><p>对话要用到联网的大模型，其他练习不需要。</p><button className="primary-button" onClick={() => router.push({ name: 'models' })}>去连接 AI</button></section>;
  if (!goal) return <section className="stack">
    <p className="lead">选个场景，它先开口。</p>
    <div className="choice-list two">{SCENES.map((place) => <button key={place} className="choice" onClick={() => open(place)}><strong>{place}</strong></button>)}</div>
    <form className="panel stack" onSubmit={(event) => { event.preventDefault(); if (own.trim()) open(own.trim()); }}><label>或者自己定一个<input maxLength={200} value={own} placeholder="例如：退掉一双不合脚的鞋" onChange={(event) => setOwn(event.target.value)} /></label><button className="secondary-button" disabled={!own.trim()}>开始</button></form>
    <label className="file-button">{reading ? '正在读照片…' : '拍一张菜单、通知或说明书，就着它聊'}<input type="file" accept="image/*" capture="environment" disabled={reading} onChange={(event) => photo(event.target.files?.[0])} /></label>
    <small className="tip center">照片会发给你连接的 AI，它要能看图片。</small>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {resume ? <button className="text-button center" onClick={() => { setGoal(resume.goal); setAbout(resume.about); setHistory(resume.history); setResume(null); }}>接着上次聊：{resume.goal}</button> : null}
  </section>;
  return <section className="talk-page">
    <div className="talk-head"><strong>{goal}</strong><button className="icon-button plain" aria-label={muted ? '打开声音' : '关掉声音'} onClick={() => { const next = !muted; setMuted(next); if (next) stopSpeaking(); try { localStorage.setItem(MUTED, next ? '1' : '0'); } catch {} }}><AppIcon name={muted ? 'mute' : 'volume'} size={20} /></button></div>
    {words.length ? <div className="badge-row" aria-label="试着用上">{words.map((word) => <span key={word} className={`badge ${used.includes(word) ? 'tone-green' : ''}`}>{used.includes(word) ? '✓ ' : ''}{word}</span>)}</div> : null}
    <div className="conversation-log agent-log" role="log" aria-label="对话记录">
      {history.map((turn, index) => <div className={'conversation-turn ' + turn.role} key={index}><p>{turn.text}</p>{turn.role === 'user' && feedback[index] ? <small className="act-line">{feedback[index]}</small> : null}</div>)}
      {sending ? <div className="conversation-turn user"><p>{sending}</p></div> : null}
      {busy ? <p className="tip" role="status">{history.length ? '正在回应…' : '对方正要开口…'}</p> : null}
      <div ref={end} className="log-end" />
    </div>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {ended || history.length >= MOST ? <div className="panel stack"><h2>聊了 {rounds} 轮</h2><p>{used.length ? `用上了 ${used.join('、')}。` : words.length ? '今天的词还没用上，下次试试。' : ''}{kept ? `说错的 ${kept} 处已经收好，明天再说一次。` : ''}</p><LessonNext lesson={lesson} router={router} after="talk" /></div>
      : <div className="agent-input">
        <form onSubmit={(event) => { event.preventDefault(); send(input); }}>
          {canListen() ? <button type="button" className={`icon-button mic-button ${listening ? 'on' : ''}`} aria-label={listening ? '正在听' : '用嘴说'} disabled={busy || !history.length} onClick={listen}><AppIcon name="mic" /></button> : null}
          <textarea rows={1} aria-label="你说" maxLength={2000} value={input} disabled={busy || !history.length} placeholder={listening ? '正在听，说完停一下…' : '点麦克风说，或者打字'} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }} />
          <button className="icon-button send-button" aria-label="发送" disabled={busy || !input.trim()}><AppIcon name="arrow" /></button>
        </form>
        {rounds >= ENOUGH ? <button className={rounds >= enough ? 'secondary-button' : 'text-button center'} disabled={busy} onClick={finish}>聊完了</button> : <p className="tip center">听写由手机或浏览器自带的语音服务完成，声音可能会经过它们。</p>}
        {!history.length && !busy ? <button className="secondary-button" onClick={() => open(goal)}>再试一次</button> : null}
      </div>}
  </section>;
}
