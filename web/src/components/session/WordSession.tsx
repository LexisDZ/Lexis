'use client';
import { useEffect, useRef, useState } from 'react';
import { maskAnswer } from '@/lib/local-content';
import { AppIcon } from '../AppIcon';
import { ScalePicker } from '../ScalePicker';
import { speakText } from '../practice/audio';
import type { CatalogEntry } from '@/lib/learning-extension';
import type { TaskType, WordCard } from '@/lib/types';
import type { WordSessionState } from './useWordSession';

const CONFIDENCE = ['完全不确定', '有一点印象', '不太确定', '比较确定', '非常确定'];
const RATINGS = [
  { id: 'again', text: '没想起来' },
  { id: 'hard', text: '有点吃力' },
  { id: 'good', text: '还算顺利' },
  { id: 'easy', text: '很轻松' },
] as const;
const PASS_ONLY = [RATINGS[0], { id: 'good', text: '想起来了' }] as const;
const STEPS = ['回忆', '对照'];
const AUTO_SPEAK = 'lexis-auto-speak';
const RECALL_FIRST = '先自己回忆，看答案后再点词查释义。';

function taskLabel(task: TaskType) {
  return task === 'meaning_to_form' ? '意义 → 词形' : task === 'form_to_meaning' ? '词形 → 意义' : '搭配迁移';
}
function intervalLabel(days: number) {
  return days <= 0 ? '今天再练' : days === 1 ? '明天' : `${days} 天后`;
}
/** Failures stay quiet here: pronunciation is an extra, not something to interrupt a card for. */
function say(text: string) {
  speakText(text, () => {});
}

/** Full-screen vocabulary session. One step on screen at a time: recall, then compare; rating moves straight on. */
export function WordSession({ session, onExit, onOpenLibrary }: {
  session: WordSessionState;
  onExit: () => void;
  onOpenLibrary: () => void;
}) {
  const { item, index, total } = session;
  const finished = !session.loading && !item;
  const done = Math.min(index, total);
  const [autoSpeak, setAutoSpeak] = useState(true);
  useEffect(() => {
    try { setAutoSpeak(localStorage.getItem(AUTO_SPEAK) !== '0'); } catch {}
  }, []);
  function toggleSpeak() {
    const next = !autoSpeak;
    setAutoSpeak(next);
    try { localStorage.setItem(AUTO_SPEAK, next ? '1' : '0'); } catch {}
  }
  return <section className="word-lab">
    <header className="session-bar" data-no-lookup="">
      <button className="icon-button" aria-label="退出练习" onClick={onExit}><AppIcon name="close" /></button>
      <div className="session-progress" role="progressbar" aria-label="本轮进度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><span style={{ width: `${total ? done / total * 100 : 0}%` }} /></div>
      <span className="session-count">{total ? <><strong>{Math.min(index + 1, total)}</strong> / {total}</> : null}</span>
      <button className="icon-button plain" aria-label="看答案时自动朗读" aria-pressed={autoSpeak} onClick={toggleSpeak}><AppIcon name={autoSpeak ? 'volume' : 'mute'} size={20} /></button>
    </header>
    {session.error ? <div className="error" role="alert">{session.error}</div> : null}
    {session.loading ? <p className="loading" role="status">正在准备练习…</p> : null}
    {session.planningMessage ? <PlanningStatus session={session} /> : null}
    {finished ? <Finished session={session} onExit={onExit} onOpenLibrary={onOpenLibrary} /> : null}
    {!session.loading && item ? <>
      <article className="word-card"><Card session={session} autoSpeak={autoSpeak} /></article>
      <details className="fold"><summary>本轮任务<span className="fold-meta">{total} 项</span></summary><div className="queue-list">
        {session.queue?.items.map((entry, position) => <button className={`queue-item ${position === index ? 'active' : ''} ${position < index ? 'done' : ''}`} key={position} disabled={session.busy} onClick={() => session.jumpTo(position)}><strong>目标 {position + 1}</strong><small>{taskLabel(entry.task_type)}</small></button>)}
      </div></details>
      <details className="fold"><summary>为什么现在练这个词？</summary><div className="stack">{session.revealed || item.task_type !== 'meaning_to_form'
        ? <><p>{item.reason}</p><p>{item.relation_to_previous}</p></>
        : <p>理由里可能出现这个词，看答案后再显示。</p>}</div></details>
      <p className="task-instruction">{(item.card as CatalogEntry).reviewed_by === 'agent' ? 'AI 选词，释义已对照词典，例句未经人工核对' : '词条内容尚未独立审核'}；参考反馈不代表掌握程度。</p>
    </> : null}
  </section>;
}

function PlanningStatus({ session }: { session: WordSessionState }) {
  const agent = session.planningMessage.startsWith('Agent 已');
  return <details className="planning-status">
    <summary><span className={`status-dot ${session.planning ? 'busy' : agent ? 'ok' : ''}`} aria-hidden="true" />{session.planning ? 'Agent 正在挑新词，先练着' : agent ? 'Agent 已选好新词' : '新词由本机规则挑选'}</summary>
    <div><p>{session.planningMessage}</p>{session.canReplan ? <button className="text-button" onClick={session.replan}>让 Agent 重新挑</button> : null}</div>
  </details>;
}

function Finished({ session, onExit, onOpenLibrary }: { session: WordSessionState; onExit: () => void; onOpenLibrary: () => void }) {
  const { results } = session;
  const retry = results.filter((result) => result.days <= 0);
  const missed = results.filter((result) => result.missed).length;
  const smooth = results.filter((result) => !result.missed && !result.hinted && (result.rating === 'good' || result.rating === 'easy')).length;
  return <article className="word-card"><div className="empty-state">
    <span className="empty-icon"><AppIcon name="check" size={28} /></span>
    {session.total ? <><h2>本轮练习完成</h2><p>{results.length} 个目标的记录已保存在这台设备。</p></> : <><h2>现在没有要练的词</h2><p>可以到词库核对新词，或者查看下一批任务。</p></>}
    {results.length ? <div className="summary-row" aria-label="本轮结果">
      <span><strong>{smooth}</strong><small>一次想起</small></span>
      <span><strong>{results.length - smooth - missed}</strong><small>吃力或用提示</small></span>
      <span><strong>{missed}</strong><small>第一次没想起</small></span>
    </div> : null}
    {retry.length ? <div className="summary-retry">
      <p>这些还没重新想起来，点一下可以先看释义：</p>
      <div className="badge-row">{retry.map((result, position) => <span className="badge tone-rose" key={position}>{result.word}</span>)}</div>
    </div> : null}
    <div className="finish-actions">
      {retry.length
        ? <><button className="primary-button" onClick={() => session.refreshQueue()}>再练一轮</button><button className="secondary-button" onClick={onExit}>先到这里</button></>
        : <><button className="primary-button" onClick={onExit}>返回</button><button className="secondary-button" onClick={() => session.refreshQueue()}>查看下一批任务</button></>}
      {!session.total ? <button className="text-button" onClick={onOpenLibrary}>去词库</button> : null}
    </div>
  </div></article>;
}

function Steps({ current }: { current: number }) {
  return <ol className="step-list" aria-label="练习步骤">
    {STEPS.map((step, position) => <li key={step} className={position === current ? 'current' : position < current ? 'done' : ''} aria-current={position === current ? 'step' : undefined}>{step}</li>)}
  </ol>;
}

function SpeakButton({ text }: { text: string }) {
  return <button className="icon-button plain speak-button" aria-label={`朗读 ${text}`} onClick={() => say(text)}><AppIcon name="volume" size={20} /></button>;
}

/** A hint that fits the task: letters when the word is the answer, context when the meaning is. */
function Hint({ card, task }: { card: WordCard; task: TaskType }) {
  const context = card.example ? `例句：${card.example}` : card.collocations.length ? `常见搭配：${card.collocations.slice(0, 2).join(' · ')}` : '';
  const usage = card.collocations.length ? `常见搭配：${card.collocations.slice(0, 2).join(' · ')}` : context;
  return <div className="hint-box" data-no-lookup={task === 'meaning_to_form' ? undefined : RECALL_FIRST}>
    <strong>提示</strong>
    {task === 'meaning_to_form' ? <span>首字母 <b>{card.word[0]}</b> · 共 {card.word.length} 个字母</span>
      : <span>{(task === 'form_to_meaning' ? context : usage) || '这个词暂时没有例句或搭配可以提示。'}</span>}
    <small>提示后的正确回答会与无提示回忆分开记录。</small>
  </div>;
}

function Card({ session, autoSpeak }: { session: WordSessionState; autoSpeak: boolean }) {
  const item = session.item!;
  const card = item.card;
  const task = item.task_type;
  const review = session.reviewResult;
  // A brand-new word always arrives as meaning → form; any other new task is a new angle on a word already met.
  const firstMeeting = item.status === 'new' && task === 'meaning_to_form';
  const input = useRef<HTMLTextAreaElement>(null);
  // Someone typing their answers should not have to tap the field on every card. New words are mostly not typed.
  useEffect(() => { if (session.typedLast && !session.revealed && !firstMeeting) input.current?.focus({ preventScroll: true }); }, [session.index, session.revealed]);
  const badge = <span className={`badge ${item.relearn ? 'tone-rose' : item.status === 'new' ? 'tone-blue' : 'tone-amber'}`}>{item.relearn ? '重练' : firstMeeting ? '新词' : item.status === 'new' ? '新题型' : '复习'}</span>;

  if (!session.revealed) {
    // Without this the prompt would fit both words and a right answer could be marked wrong.
    const synonyms = (item.contrasts ?? []).filter((other) => other.kind === 'meaning');
    const clue = task === 'meaning_to_form' ? maskAnswer(card) : '';
    const show = (action: () => void) => () => { action(); if (autoSpeak) say(card.word); };
    return <>
      <div className="card-top"><Steps current={0} />{session.lastSaved === null ? null : <small className="saved-note" role="status">已保存 · {session.lastSaved <= 0 ? '稍后再问' : intervalLabel(session.lastSaved)}</small>}{badge}</div>
      <div className="prompt">
        {task === 'meaning_to_form' ? <><p className="prompt-label">这个词，怎么说？</p><h2 className="prompt-main">{card.meaning_zh}</h2>{synonyms.length ? <p className="contrast-clue">不是 {synonyms.map((other) => other.word).join('、')}</p> : null}{clue ? <p className="sentence-clue">{clue}</p> : null}</> : null}
        {task !== 'meaning_to_form' ? <>
          <p className="prompt-label">{task === 'form_to_meaning' ? '回忆它的意思' : '用它写一句自己的话'}</p>
          <div className="word-line"><h2 className="prompt-word" data-no-lookup={RECALL_FIRST}>{card.word}</h2><SpeakButton text={card.word} /></div>
          {card.phonetic ? <span className="phonetic">{card.phonetic}</span> : null}
        </> : null}
      </div>
      <label className="recall-field">
        <span>{task === 'form_to_meaning' ? '写下词义' : task === 'collocation' ? '写一个新句子' : '写下你想到的词'}</span>
        <textarea ref={input} rows={2} maxLength={500} enterKeyHint="done" value={session.recall} onChange={(event) => session.setRecall(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); show(session.reveal)(); } }}
          placeholder={task === 'form_to_meaning' ? '用简短中文写出意思…' : task === 'collocation' ? 'Try a sentence of your own…' : 'Type your answer…'} />
      </label>
      {session.hintVisible ? <Hint card={card} task={task} /> : null}
      <div className="card-actions three">
        <button className="secondary-button" onClick={session.takeHint} disabled={session.hintVisible}>{session.hintVisible ? '已提示' : '提示'}</button>
        <button className="secondary-button" disabled={session.reviewPending} onClick={show(session.dontKnow)}>{firstMeeting ? '不认识' : '忘了'}</button>
        <button className="primary-button" aria-label="显示答案并进入反馈" onClick={show(session.reveal)}>看答案</button>
      </div>
      <p className="task-instruction">{firstMeeting ? '第一次见这个词：没学过就点“不认识”，直接看答案。' : '先试着回答，想不起来就点“忘了”。'}</p>
      <details className="fold nested-fold"><summary>记下有多确定（可选）</summary><ScalePicker label="有多确定？" labels={CONFIDENCE} base={1} cumulative value={session.confidence} onChange={session.setConfidence} /></details>
    </>;
  }

  const preview = session.preview;
  const correctness = review?.correctness ?? preview?.correctness;
  const verdict = !session.answer ? ''
    : correctness === 'correct' ? (session.hintUsed ? '一致（用了提示）' : '与参考一致')
    : correctness === 'incorrect' ? '和参考不一致'
    : correctness === 'partial' ? (task === 'meaning_to_form' ? '只差一个字母，不算忘记' : '句子里没有出现目标词')
    : task === 'form_to_meaning' ? '请自己对照词义' : task === 'collocation' ? '已包含目标词，用法请自己判断' : '';
  const slip = task === 'meaning_to_form' && correctness === 'partial';
  const tone = correctness === 'correct' ? 'good' : slip ? 'hard' : correctness === 'incorrect' || correctness === 'partial' ? 'again' : 'neutral';
  const wroteSentence = task === 'collocation' && Boolean(session.answer);
  const lapsed = review ? review.next_interval_days <= 0 : false;
  // After a hint or on a same-day retry every pass leads to tomorrow, so grading how easy it felt would decide nothing.
  const passOnly = preview?.intervals && preview.intervals.hard === preview.intervals.easy;

  return <>
    <div className="card-top"><Steps current={1} />{badge}</div>
    <div className="answer-reveal">
      <div className="word-line"><h2 className="prompt-word">{card.word}</h2><SpeakButton text={card.word} /></div>
      {card.phonetic ? <span className="phonetic">{card.phonetic}</span> : null}
      <p className="answer-meaning">{card.meaning_zh}</p>
      {card.example ? <p className="answer-example">{card.example}</p> : null}
      {card.collocations.length ? <div className="badge-row">{card.collocations.map((entry) => <span className="badge" key={entry}>{entry}</span>)}</div> : null}
      {card.example ? <small className="gesture-hint">点单词看释义 · 双击例句看翻译</small> : null}
    </div>
    {item.contrasts?.length ? <div className="contrast-box"><strong>对比着记</strong>{item.contrasts.map((other) => <p key={other.word}>{other.kind === 'meaning' ? '意思相近' : '拼写相近'}：<b>{other.word}</b> {other.meaning_zh}</p>)}</div> : null}
    {session.answer ? <div className={`answer-check tone-${tone}`}>
      <span>你的回答</span>
      <strong>{session.answer}</strong>
      {verdict ? <em>{verdict}</em> : null}
    </div> : null}

    {/* Nothing to press until the check is in: a wrong answer must never show the rating grid, even for a moment. */}
    {!review ? (!preview ? <p className="task-instruction" role="status">正在核对…</p>
      : preview.correctness === 'incorrect'
      ? <>
        <p className="task-instruction">和参考不一致。对照一下差在哪里，稍后再回忆一次。</p>
        <button className="primary-button full-width" disabled={session.reviewPending} onClick={() => session.rate('again')}>记为没想起来，继续</button>
      </>
      : <>
        <p className="rating-question">{slip ? '看清拼写。是写错了，还是没想起来？' : passOnly ? '这次想起来了吗？' : '这次回忆，感觉如何？'}</p>
        <div className="rating-grid">{(passOnly ? PASS_ONLY : RATINGS).map((rating) => <button className={`rating-button tone-${rating.id}`} key={rating.id} aria-label={rating.text} disabled={session.reviewPending} onClick={() => session.rate(rating.id)}>
          <span><i aria-hidden="true" />{rating.text}</span>
          <small>{preview.intervals ? intervalLabel(preview.intervals[rating.id]) : ' '}</small>
        </button>)}</div>
      </>) : <>
      <div className={`result-banner ${lapsed ? 'tone-again' : 'tone-good'}`} role="status">
        <AppIcon name={lapsed ? 'clock' : 'check'} size={18} />
        <span>本次回答已保存。{lapsed ? (session.comesBack ? '隔几项会再问你一次。' : '下一轮会再出现。') : `下次复习：${intervalLabel(review.next_interval_days)}。`}</span>
      </div>
      {session.sentenceDone ? <p className="task-instruction">这个词的造句已保存。</p> : null}
      <NextButton session={session} />
    </>}
    {wroteSentence || session.sentenceDone ? null : <details className="fold nested-fold"><summary>用它造个句（可选）</summary>
      <label className="recall-field reconstruction"><span>用 {card.word} 写一个自己的句子</span><textarea rows={2} maxLength={500} disabled={session.busy} value={session.sentence} onChange={(event) => session.setSentence(event.target.value)} placeholder="把它用到自己的生活里…" /></label>
      <p className="task-instruction">写了会随这张卡一起保存。之后也会单独安排造句练习。</p>
    </details>}
    <MemoryFold card={card} />
  </>;
}

/** One button for moving on; it says so when it also saves a written sentence. */
function NextButton({ session }: { session: WordSessionState }) {
  const writing = !session.sentenceDone && Boolean(session.sentence.trim());
  const label = session.sentencePending ? '保存中…' : writing ? '保存造句，下一项' : '下一项';
  return <button className="primary-button full-width" aria-label={label} disabled={session.sentencePending} onClick={session.next}>{label}</button>;
}

function MemoryFold({ card }: { card: WordCard }) {
  return <details className="fold nested-fold"><summary>换一种方式记住它</summary><div className="stack">
    <p>词族：{card.family.join(' · ') || '暂无'}</p>
    <p>构词线索：{card.roots.join(' · ') || '暂无'}{card.roots.length ? (card as CatalogEntry).reviewed_by === 'agent' ? '（按词形和词典释义推断，不是词源）' : '（来源仍需核对）' : ''}</p>
    <p>{card.memory_hooks.join('；')}</p>
    <p>想一个属于你的场景，用它描述一次经历；可在“词库”中保存联想。</p>
  </div></details>;
}
