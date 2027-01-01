'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { maskAnswer } from '@/lib/local-content';
import { briefMeaning, modernPhonetic } from '@/lib/lookup';
import { AppIcon } from '../AppIcon';
import { useTip } from '../app/hooks';
import { ReminderOffer } from '../ReminderControl';
import { useLookingAt } from '../companion/useCompanion';
import { LessonNext } from '../LessonNext';
import { speakText } from '../practice/audio';
import { SentenceFeedback } from '../practice/SentenceFeedback';
import type { LessonState } from '../app/useLesson';
import type { Router } from '../app/router';
import type { CatalogEntry } from '@/lib/learning-extension';
import type { TaskType, WordCard } from '@/lib/types';
import type { WordSessionState } from './useWordSession';

const RATINGS = [
  { id: 'again', text: '忘了' },
  { id: 'hard', text: '模糊' },
  { id: 'good', text: '记得' },
  { id: 'easy', text: '很熟' },
] as const;
const PASS_ONLY = [RATINGS[0], { id: 'good', text: '想起来了' }] as const;
const TASKS: Partial<Record<TaskType, { name: string; ask: string; placeholder: string }>> = {
  meaning_to_form: { name: '写英文', ask: '英文怎么说？', placeholder: '写出来，或在心里想' },
  form_to_meaning: { name: '想意思', ask: '什么意思？', placeholder: '写出来，或在心里想' },
  collocation: { name: '造句', ask: '用它造个句', placeholder: '写一句自己的话' },
};
const AUTO_SPEAK = 'lexis-auto-speak';
/** A field for an English word must not suggest or correct it; see AnswerWebView for the Android side. */
export const NO_HELP = { autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false } as const;
const RECALL_FIRST = '先自己回忆，看答案后再点词查释义。';

function intervalLabel(days: number) {
  return days <= 0 ? '今天再问' : days === 1 ? '明天' : `${days} 天后`;
}
/** Failures stay quiet here: pronunciation is an extra, not something to interrupt a card for. */
function say(card: WordCard) {
  speakText(card.word, () => {}, card.example || undefined);
}

/** Full-screen word round: one card, one question. Everything that is not needed to answer sits in one fold below. */
export function WordSession({ session, lesson, router, aiEnabled }: { session: WordSessionState; lesson: LessonState; router: Router; aiEnabled: boolean }) {
  const onExit = router.back;
  const { item, index } = session;
  // Every new word is seen once and asked once, so the second time is counted from the start: the end does not move away.
  const total = session.total + session.remainingNew;
  const finished = !session.loading && !item;
  const done = Math.min(index, total);
  // The figure may be asked about a word once its answer is on screen, never while it is the question.
  useLookingAt(item && (session.revealed || session.teaching) ? { kind: 'word', text: item.card.word, detail: `${briefMeaning(item.card.meaning_zh)}${item.card.example ? `。例句：${item.card.example}` : ''}` } : null);
  // Read before the first card, which speaks as soon as it is there.
  const [autoSpeak, setAutoSpeak] = useState(() => { try { return localStorage.getItem(AUTO_SPEAK) !== '0'; } catch { return true; } });
  function chooseSpeak(next: boolean) {
    setAutoSpeak(next);
    try { localStorage.setItem(AUTO_SPEAK, next ? '1' : '0'); } catch {}
  }
  return <section className="word-lab">
    <header className="session-bar" data-no-lookup="">
      <button className="icon-button" aria-label="退出练习" onClick={onExit}><AppIcon name="close" /></button>
      <div className="session-progress" role="progressbar" aria-label="本轮进度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><span style={{ width: `${total ? done / total * 100 : 0}%` }} /></div>
      <span className="session-count">{total ? `${Math.min(index + 1, total)} / ${total}` : null}</span>
    </header>
    {session.error ? <div className="error" role="alert">{session.error}</div> : null}
    {session.loading ? <p className="loading" role="status">正在准备…</p> : null}
    {finished ? <Finished session={session} lesson={lesson} router={router} /> : null}
    {!session.loading && item ? <>
      <article className="word-card">{session.teaching ? <StudyCard key={item.card.word} session={session} autoSpeak={autoSpeak} /> : <Card session={session} autoSpeak={autoSpeak} aiEnabled={aiEnabled} router={router} />}</article>
      <More session={session} autoSpeak={autoSpeak} onSpeak={chooseSpeak} aiEnabled={aiEnabled} />
    </> : null}
  </section>;
}

function More({ session, autoSpeak, onSpeak, aiEnabled }: { session: WordSessionState; autoSpeak: boolean; onSpeak: (on: boolean) => void; aiEnabled: boolean }) {
  const item = session.item!;
  const entry = item.card as CatalogEntry;
  return <details className="fold quiet"><summary>更多</summary><div className="more-list">
    <label><input type="checkbox" checked={autoSpeak} onChange={(event) => onSpeak(event.target.checked)} />自动朗读</label>
    {session.revealed || session.teaching || item.status === 'new' ? null : <button className="secondary-button" onClick={session.alreadyKnown}>早就会了，以后别问</button>}
    {/* The reason may name the word, so it waits for the answer. */}
    {session.revealed || session.teaching ? <div><h3>为什么现在背它</h3><p>{item.reason}{item.relation_to_previous ? ` ${item.relation_to_previous}` : ''}{item.focus ? ` 复盘时发现的弱点：${item.focus.title}。` : ''}</p></div> : null}
    {session.planningMessage ? <div><h3>今天的新词谁选的</h3><p role="status">{session.planningMessage}</p>{aiEnabled && session.canReplan ? <button className="text-button" onClick={session.replan}>让 AI 重新选</button> : null}</div> : null}
    <div><h3>这一轮</h3><div className="queue-list">
      {session.queue?.items.map((other, position) => <button className={`queue-item ${position === session.index ? 'active' : ''} ${position < session.index ? 'done' : ''}`} key={position} aria-label={`第 ${position + 1} 个，${TASKS[other.task_type]?.name ?? ''}`} disabled={session.busy} onClick={() => session.jumpTo(position)}><b>{position + 1}</b><small>{other.relearn ? '再问' : TASKS[other.task_type]?.name}</small></button>)}
    </div></div>
    <small>{entry.reviewed_by === 'agent' ? 'AI 选的词：释义对照过词典，例句没有人工核对。' : '释义和例句还没有经过独立审核。'}</small>
  </div></details>;
}

function Finished({ session, lesson, router }: { session: WordSessionState; lesson: LessonState; router: Router }) {
  const { results, more } = session;
  const retry = results.filter((result) => result.days <= 0);
  const learnt = results.filter((result) => result.learnt).length, missed = results.filter((result) => result.missed).length;
  const smooth = results.filter((result) => !result.missed && !result.learnt && !result.hinted && (result.rating === 'good' || result.rating === 'easy')).length;
  const counts = ([['新学', learnt], ['记得', smooth], ['模糊', results.length - smooth - missed - learnt], ['忘了', missed]] as const).filter(([, count]) => count);
  return <article className="word-card"><div className="empty-state">
    <span className="empty-icon"><AppIcon name="check" size={34} /></span>
    <h2>{session.total ? '背完了' : '现在没有要背的词'}</h2>
    {counts.length ? <div className="summary-row" aria-label="本轮结果">{counts.map(([label, count]) => <span key={label}><strong>{count}</strong><small>{label}</small></span>)}</div> : null}
    {retry.length ? <div className="summary-retry">
      <p>这几个还没记住，点一下看释义</p>
      <div className="badge-row">{retry.map((result, position) => <span className="badge" key={position}>{result.word}</span>)}</div>
    </div> : null}
    {session.total ? null : <button className="primary-button" onClick={() => router.push({ name: 'add-words' })}>添加新词</button>}
    <LessonNext lesson={lesson} router={router} after="words" />
    {/* Only what really exists: another round when something is due, more words when there are some. */}
    {more?.due || more?.extra ? <div className="card-actions">
      {more.due ? <button className="secondary-button" onClick={() => session.refreshQueue()}>再背一轮（{more.due} 个）</button> : null}
      {more.extra ? <button className="secondary-button" onClick={() => session.learnMore()}>再学 {more.extra} 个新词</button> : null}
    </div> : null}
    {results.length ? <ReminderOffer /> : null}
  </div></article>;
}

function SpeakButton({ card }: { card: WordCard }) {
  return <button className="icon-button plain speak-button" aria-label={`朗读 ${card.word}`} onClick={() => say(card)}><AppIcon name="volume" size={22} /></button>;
}

/** A hint that fits the task: letters when the word is the answer, context when the meaning is. */
function Hint({ card, task }: { card: WordCard; task: TaskType }) {
  const context = card.example ? `例句：${card.example}` : card.collocations.length ? `常见搭配：${card.collocations.slice(0, 2).join(' · ')}` : '';
  const usage = card.collocations.length ? `常见搭配：${card.collocations.slice(0, 2).join(' · ')}` : context;
  return <div className="hint-box" data-no-lookup={task === 'meaning_to_form' ? undefined : RECALL_FIRST}>
    {task === 'meaning_to_form' ? <span><b>{card.word[0]}</b> 开头，{card.word.length} 个字母</span>
      : <span>{(task === 'form_to_meaning' ? context : usage) || '这个词暂时没有提示。'}</span>}
  </div>;
}

/** What stands at the top of a card: what kind it is, and the way back from the last one. */
function CardTop({ session, label }: { session: WordSessionState; label: string }) {
  return <div className="card-top"><span className="badge">{label}</span>{session.undoWord ? <small className="saved-note" role="status">{session.undoWord.known ? `${session.undoWord.word} 不再问` : session.lastSaved === null ? '' : `上一个：${intervalLabel(session.lastSaved)}`}<button className="text-button undo-button" disabled={session.busy} onClick={session.undo}>撤销</button></small> : null}</div>;
}
function Contrasts({ session }: { session: WordSessionState }) {
  const { contrasts } = session.item!;
  return contrasts?.length ? <div className="contrast-box">{contrasts.map((other) => <p key={other.word}>{other.kind === 'meaning' ? '意思相近' : other.kind === 'spelling' ? '拼写相近' : '你写成过'}：<b>{other.word}</b> {briefMeaning(other.meaning_zh)}</p>)}</div> : null;
}

/** A word never met: seen and heard first, asked a few cards later. */
function StudyCard({ session, autoSpeak }: { session: WordSessionState; autoSpeak: boolean }) {
  const { card } = session.item!, sound = modernPhonetic(card.phonetic, card.word);
  const tip = useTip('study-word', 3, true, session.index);
  useEffect(() => { if (autoSpeak) say(card); }, []);
  return <>
    <CardTop session={session} label="新词" />
    <div className="answer-reveal study">
      <div className="word-line"><h2 className="prompt-word">{card.word}</h2><SpeakButton card={card} /></div>
      {sound ? <span className="phonetic">/{sound}/</span> : null}
      <p className="answer-meaning">{briefMeaning(card.meaning_zh)}</p>
      {card.example ? <p className="answer-example">{card.example}</p> : <p className="tip">这个词还没有例句。</p>}
      {card.collocations.length ? <p className="study-phrase">{card.collocations.slice(0, 2).join(' · ')}</p> : null}
    </div>
    <Contrasts session={session} />
    <div className="card-actions">
      <button className="secondary-button" disabled={session.busy} onClick={session.alreadyKnown}>早就会</button>
      <button className="primary-button" disabled={session.busy} onClick={session.learn}>记一下</button>
    </div>
    {tip ? <p className="tip">先看一眼，隔几张卡再考你。</p> : null}
    <div className="card-links"><button className="text-button hint-button" disabled={session.busy} onClick={session.askFirst}>先考考我</button></div>
  </>;
}

function Card({ session, autoSpeak, aiEnabled, router }: { session: WordSessionState; autoSpeak: boolean; aiEnabled: boolean; router: Router }) {
  const item = session.item!;
  const card = item.card;
  const task = item.task_type;
  const copy = TASKS[task] ?? TASKS.meaning_to_form!;
  const review = session.reviewResult;
  // A brand-new word always arrives as meaning → form; any other new task is a new angle on a word already met.
  const firstMeeting = item.status === 'new' && task === 'meaning_to_form';
  const input = useRef<HTMLTextAreaElement>(null);
  // Someone typing their answers should not have to tap the field on every card. New words are mostly not typed.
  useEffect(() => { if (session.typedLast && !session.revealed && !firstMeeting) input.current?.focus({ preventScroll: true }); }, [session.index, session.revealed]);
  // Named by the last review as a word whose spelling goes wrong: thinking it is not enough here.
  const spelling = item.focus?.plan === 'spell' && task === 'meaning_to_form';
  const tapTip = useTip('tap-word', 3, session.revealed && Boolean(card.example), session.index);
  const label = item.relearn ? '再想一次' : firstMeeting ? '新词' : item.status === 'new' ? '换个问法' : '复习';
  const meaning = briefMeaning(card.meaning_zh);

  if (!session.revealed) {
    // Without this the prompt would fit both words and a right answer could be marked wrong.
    const synonyms = (item.contrasts ?? []).filter((other) => other.kind === 'meaning');
    const clue = task === 'meaning_to_form' ? maskAnswer(card) : '';
    const show = (action: () => void) => () => { action(); if (autoSpeak) say(card); };
    return <>
      <CardTop session={session} label={label} />
      <div className="prompt">
        <p className="prompt-label">{copy.ask}</p>
        {task === 'meaning_to_form' ? <><h2 className="prompt-main">{meaning}</h2>{synonyms.length ? <p className="contrast-clue">不是 {synonyms.map((other) => other.word).join('、')}</p> : null}{clue ? <p className="sentence-clue">{clue}</p> : null}</>
          : <div className="word-line"><h2 className="prompt-word" data-no-lookup={RECALL_FIRST}>{card.word}</h2><SpeakButton card={card} /></div>}
      </div>
      {session.hintVisible ? <Hint card={card} task={task} /> : null}
      <textarea ref={input} className="recall-field" aria-label={copy.ask} rows={1} maxLength={500} enterKeyHint="done" {...(task === 'meaning_to_form' ? NO_HELP : {})} value={session.recall} onChange={(event) => session.setRecall(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); show(session.reveal)(); } }}
        placeholder={spelling ? '这个词你容易写错，写出来试试' : copy.placeholder} />
      <div className="card-actions">
        <button className="secondary-button" disabled={session.reviewPending} onClick={show(session.dontKnow)}>{firstMeeting ? '不认识' : '忘了'}</button>
        <button className="primary-button" onClick={show(session.reveal)}>看答案</button>
      </div>
      <div className="card-links">
        {session.hintVisible ? null : <button className="text-button hint-button" onClick={session.takeHint}>给点提示</button>}
        {firstMeeting ? <button className="text-button hint-button" disabled={session.busy} onClick={session.alreadyKnown}>早就会</button> : null}
      </div>
    </>;
  }

  const preview = session.preview;
  const correctness = review?.correctness ?? preview?.correctness;
  const verdict = !session.answer ? ''
    : correctness === 'correct' ? (session.hintUsed ? '对了（看过提示）' : '对了')
    : correctness === 'incorrect' ? '不一样'
    : correctness === 'partial' ? (task === 'meaning_to_form' ? '只差一个字母' : '没用上这个词')
    : task === 'form_to_meaning' ? '自己对照一下' : task === 'collocation' ? (aiEnabled ? '' : '自己读一遍，通顺吗？') : '';
  const slip = task === 'meaning_to_form' && correctness === 'partial';
  const tone = correctness === 'correct' ? 'good' : slip ? 'hard' : correctness === 'incorrect' || correctness === 'partial' ? 'again' : 'neutral';
  const wroteSentence = task === 'collocation' && Boolean(session.answer);
  const lapsed = review ? review.next_interval_days <= 0 : false;
  // After a hint or on a same-day retry every pass leads to tomorrow, so grading how easy it felt would decide nothing.
  const passOnly = preview?.intervals && preview.intervals.hard === preview.intervals.easy;

  return <>
    <div className="answer-reveal">
      <div className="word-line"><h2 className="prompt-word">{card.word}</h2><SpeakButton card={card} /></div>
      {modernPhonetic(card.phonetic, card.word) ? <span className="phonetic">/{modernPhonetic(card.phonetic, card.word)}/</span> : null}
      <p className="answer-meaning">{meaning}</p>
      {item.focus?.tip ? <p className="focus-tip"><b>给你的提示</b>{item.focus.tip}</p> : null}
      {card.example ? <p className="answer-example">{card.example}</p> : null}
      {tapTip ? <p className="tip">点一下单词看释义，双击句子看翻译。</p> : null}
    </div>
    <Contrasts session={session} />
    {session.answer ? <div className={`answer-check tone-${tone}`}>
      <span className="sr-only">你的回答</span>
      <strong>{session.answer}</strong>
      {verdict ? <em>{verdict}</em> : null}
    </div> : null}

    {wroteSentence && aiEnabled ? <SentenceFeedback auto word={card.word} meaning={card.meaning_zh} sentence={session.answer} source="sentence" prompt={`用 ${card.word}（${card.meaning_zh}）造句`} /> : null}

    {/* Nothing to press until the check is in: a wrong answer must never show the rating grid, even for a moment. */}
    {!review ? (!preview ? <p className="tip" role="status">正在核对…</p>
      : preview.correctness === 'incorrect'
      ? <button className="primary-button full-width" disabled={session.reviewPending} onClick={() => session.rate('again')}>知道了，等会儿再问我</button>
      : <>
        <p className="rating-question">{slip ? '是写错了，还是忘了？' : '记得怎么样？'}</p>
        <div className={`rating-grid ${passOnly ? 'two' : ''}`}>{(passOnly ? PASS_ONLY : RATINGS).map((rating) => <button className={`rating-button tone-${rating.id}`} key={rating.id} aria-label={rating.text} disabled={session.reviewPending} onClick={() => session.rate(rating.id)}>
          <span>{rating.text}</span>
          <small>{preview.intervals ? intervalLabel(preview.intervals[rating.id]) : '\u00a0'}</small>
        </button>)}</div>
      </>) : <>
      <p className="tip" role="status">{lapsed ? (session.comesBack ? '已记下，隔几个词再问你。' : '已记下，下一轮再问你。') : `已记下，${intervalLabel(review.next_interval_days)}再问你。`}{session.undoWord?.word === card.word ? <button className="text-button undo-button" disabled={session.busy} onClick={session.undo}>按错了</button> : null}</p>
      <NextButton session={session} />
    </>}
    {aiEnabled ? <div className="card-links"><button className="text-button ask-link" onClick={() => router.push({ name: 'assistant', looking: { kind: 'word', text: card.word, detail: `${meaning}${card.example ? `。例句：${card.example}` : ''}` } })}><AppIcon name="spark" size={16} />问它</button></div> : null}
    <Usage card={card} meaning={meaning}>{wroteSentence || session.sentenceDone ? null : <label className="reconstruction">用 {card.word} 写一句自己的话<textarea rows={2} maxLength={500} disabled={session.busy} value={session.sentence} onChange={(event) => session.setSentence(event.target.value)} placeholder="写了会一起保存" />{aiEnabled && session.sentence.trim() ? <SentenceFeedback word={card.word} meaning={card.meaning_zh} sentence={session.sentence.trim()} source="sentence" prompt={`用 ${card.word}（${card.meaning_zh}）造句`} /> : null}</label>}</Usage>
  </>;
}

/** One button for moving on; it says so when it also saves a written sentence. */
function NextButton({ session }: { session: WordSessionState }) {
  const writing = !session.sentenceDone && Boolean(session.sentence.trim());
  const label = session.sentencePending ? '保存中…' : writing ? '保存造句，下一个' : '下一个';
  return <button className="primary-button full-width" disabled={session.sentencePending} onClick={session.next}>{label}</button>;
}

/** What helps a word stick, for when the learner wants it: collocations, family, a hook, and a sentence of their own. */
function Usage({ card, meaning, children }: { card: WordCard; meaning: string; children: ReactNode }) {
  return <details className="fold nested-fold"><summary>用法和造句</summary><div className="more-list">
    {meaning !== card.meaning_zh ? <div><h3>词典里的全部意思</h3><p>{card.meaning_zh}</p></div> : null}
    {card.collocations.length ? <div><h3>搭配</h3><p>{card.collocations.join(' · ')}</p></div> : null}
    {card.family.length ? <div><h3>词族</h3><p>{card.family.join(' · ')}</p></div> : null}
    {card.roots.length ? <div><h3>构词</h3><p>{card.roots.join(' · ')}{(card as CatalogEntry).reviewed_by === 'agent' ? '（按词形推断，不是词源）' : '（来源还没核对）'}</p></div> : null}
    {card.memory_hooks.length ? <div><h3>联想</h3><p>{card.memory_hooks.join('；')}</p></div> : null}
    {children}
  </div></details>;
}
