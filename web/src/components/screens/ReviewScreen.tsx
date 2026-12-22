'use client';
import { useEffect, useRef, useState } from 'react';
import { getLearningHub } from '@/lib/learning-hub';
import { activeNotes, PLANS, type Count, type LearnerMemory, type LearnerNote } from '@/lib/learner-memory';
import { evidenceText } from '@/lib/learner-signals';
import { dismissNote, REVIEW_RULE, reviewStatus, type ReviewStatus } from '@/lib/learning-review';
import { autoReviewEnabled, markReviewSeen, reviewNow, setAutoReview } from '@/lib/review-trigger';
import { useAiEnabled } from '../app/hooks';

const day = (at: string) => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(new Date(at));
const kept = ({ tries, missed }: Count) => tries ? `${Math.round((tries - missed) / tries * 100)}%` : '—';

/** What the last review found, what practice does about it, and when the next one comes. */
export function ReviewScreen({ onOpenAiSettings, onChanged }: { onOpenAiSettings: () => void; onChanged: () => void }) {
  const [memory, setMemory] = useState<LearnerMemory | null>(null);
  const [status, setStatus] = useState<ReviewStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [auto, setAuto] = useState(true);
  const lock = useRef(false);
  const aiEnabled = useAiEnabled();

  async function load() {
    const hub = await getLearningHub(), next = hub.extension.memory ?? { notes: [], reviews: [], read: {} };
    setMemory(next);
    setStatus(reviewStatus(hub));
    const last = next.reviews.at(-1);
    if (last) markReviewSeen(last.id);
  }
  useEffect(() => { setAuto(autoReviewEnabled()); load().catch(() => setMessage('学习资料暂时无法读取。')); }, []);

  async function act(run: () => Promise<unknown>, failed: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await run(); await load(); } catch (error) { setMessage(error instanceof Error ? error.message : failed); } finally { lock.current = false; setBusy(false); }
  }

  if (!memory || !status) return <p className="loading" role="status">{message || '正在读取…'}</p>;
  const review = memory.reviews.at(-1), notes = activeNotes(memory), better = memory.notes.filter((note) => note.state === 'better');
  const checkOf = (note: LearnerNote) => review?.checks.find((check) => check.id === note.id);
  const words = Math.min(status.words, REVIEW_RULE.words), articles = Math.min(status.articles, REVIEW_RULE.articles);

  return <section className="stack">
    {review ? <div className="panel stack">
      <h2>{day(review.created_at)}的复盘</h2>
      <div className="summary-row">
        <span><strong>{review.words}</strong><small>新学的词</small></span>
        <span><strong>{kept(review.recalls)}</strong><small>隔天还记得</small></span>
        <span><strong>{review.articles}</strong><small>读完的文章</small></span>
      </div>
      {review.summary ? <p>{review.summary}</p> : null}
      {review.wins.map((win) => <p className="review-win" key={win}>{win}</p>)}
    </div> : <div className="panel stack"><h2>背一阵，AI 会帮你复盘</h2><p>它会看你哪里学得好、哪里总出错，记下来。以后选什么词、按什么顺序背、文章写什么，都会照着调整。</p></div>}

    {notes.length ? <><h2 className="section-title">接下来重点练</h2><div className="menu-group">{notes.map((note) => <details className="word-row" key={note.id}><summary><strong>{note.title}</strong></summary><div className="more-list">
      {note.detail ? <p>{note.detail}</p> : null}
      <div><h3>依据</h3><p>{evidenceText(note.id, note.before)}。</p>{note.quotes?.map((quote) => <p className="selected-quote" key={quote}>{quote}</p>)}</div>
      <div><h3>以后会怎么练</h3><p>{PLANS[note.plan].label}。{checkOf(note)?.outcome === 'same' && checkOf(note)?.plan !== note.plan ? '上次的办法没见效，这次换了一种。' : ''}</p></div>
      {note.words.length ? <div><h3>这些词</h3>{note.words.map((word) => <p key={word}><b>{word}</b>{Object.hasOwn(note.tips, word) ? `：${note.tips[word]}` : ''}</p>)}</div> : null}
      <button className="text-button" disabled={busy} onClick={() => act(async () => { await dismissNote(note.id); onChanged(); }, '删除失败，请重试。')}>这条不对，删掉</button>
    </div></details>)}</div></> : review ? <p className="tip center">没有需要特别加强的地方，照常背就好。</p> : null}
    {better.length ? <details className="fold"><summary>已经好转的<span className="fold-meta">{better.length} 条</span></summary><div className="stack">{better.map((note) => {
      const check = [...memory.reviews].reverse().flatMap((entry) => entry.checks).find((entry) => entry.id === note.id && entry.outcome === 'better');
      return <div key={note.id}><strong>{note.title}</strong>{check ? <p>原来{evidenceText(note.id, check.before)}。<br />后来{evidenceText(note.id, check.since)}。</p> : null}</div>;
    })}</div></details> : null}

    <div className="panel stack">
      <h2>{review ? '下一次复盘' : '第一次复盘'}</h2>
      <div className="meter"><span>新学词</span><div><i style={{ width: `${words / REVIEW_RULE.words * 100}%` }} /></div><strong>{words} / {REVIEW_RULE.words}</strong></div>
      <div className="meter"><span>读文章</span><div><i style={{ width: `${articles / REVIEW_RULE.articles * 100}%` }} /></div><strong>{articles} / {REVIEW_RULE.articles}</strong></div>
      {aiEnabled === false ? <><p>复盘要用到联网的大模型。</p><button className="primary-button" onClick={onOpenAiSettings}>去连接 AI</button></>
        : status.possible ? <button className={status.ready ? 'primary-button' : 'secondary-button'} disabled={busy || aiEnabled === null} onClick={() => act(async () => { await reviewNow(); onChanged(); }, '复盘失败，请重试。')}>{busy ? '正在复盘，稍等…' : '现在就复盘'}</button> : null}
      {message ? <p role="status">{message}</p> : null}
    </div>
    <details className="fold quiet"><summary>更多</summary><div className="more-list">
      <label><input type="checkbox" checked={auto} onChange={(event) => { setAuto(event.target.checked); setAutoReview(event.target.checked); }} />学够了就自动复盘</label>
      <p>不读文章也行：隔天复习满 {REVIEW_RULE.recallsAlone} 次就会复盘，现在是 {Math.min(status.recalls, REVIEW_RULE.recallsAlone)} 次。</p>
      <p>次数和对错由手机数，AI 只负责解释原因和选练法，改不了你的记录和复习日期。它说的原因是推测，不对就删掉。</p>
      <p>复盘时会把总出错的词、你写错的答案和最近写的英文句子发给你连接的 AI。</p>
      {memory.reviews.length > 1 ? <div><h3>以前的复盘</h3>{memory.reviews.slice(0, -1).reverse().slice(0, 10).map((entry) => <p key={entry.id}>{day(entry.created_at)}，隔天还记得 {kept(entry.recalls)}。{entry.summary}</p>)}</div> : null}
    </div></details>
  </section>;
}
