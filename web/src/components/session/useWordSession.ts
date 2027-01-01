'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getLearningQueue, markKnown, previewReview, recordAttempt, reviewWord, undoReview } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { isNewWord } from '@/lib/agent-learning-contracts';
import { planVocabulary } from '@/lib/learning-agents';
import { loadModelConfig } from '@/lib/model-connection';
import { clampMinutes, saveLesson, todayMinutes, wordMinutes } from '@/lib/daily-lesson';
import { localDate } from '@/lib/local-content';
import { relearnPosition } from '@/lib/relearning';
import { itemSeconds, placeNewWords } from '@/lib/round';
import { useActiveClock } from '../useActiveClock';
import type { LearningQueue, LearningQueueItem, Rating, ReviewResult } from '@/lib/types';

/** Names a card by what it asks, not by its place: a missed card is inserted again further down the queue. */
function cardKey(sessionId: string, entry: LearningQueueItem) {
  return `${sessionId}:${entry.card.word}:${entry.task_type}:${entry.relearn ?? 0}`;
}
const EXTRA = 'lexis-extra-new';
/** New words asked for on top of today's limit; tomorrow starts from the plan again. */
function loadExtra(): number {
  try { const extra = JSON.parse(localStorage.getItem(EXTRA) ?? 'null'); return extra?.day === localDate() && Number.isInteger(extra.count) ? Math.min(50, Math.max(0, extra.count)) : 0; } catch { return 0; }
}
function saveExtra(count: number) { try { localStorage.setItem(EXTRA, JSON.stringify({ day: localDate(), count })); } catch { /* Lost on reload only. */ } }
/** What can be taken back: the last rating, or the last word marked as known. */
type Undoable = { kind: 'rating'; key: string; index: number; word: string; result: ReviewResult; recall: string; hints: number; /** It was a study card: it comes back as one. */ studied?: boolean } | { kind: 'known'; index: number; word: string; item: LearningQueueItem; /** The new word that took its place. */ spare?: LearningQueueItem };
type Checked = Awaited<ReturnType<typeof previewReview>>;
/** `intervals` is null only when the read-only preview itself failed; rating must still be possible then. */
type Preview = { correctness: Checked['correctness']; intervals: Checked['intervals'] | null };

/**
 * Owns one vocabulary session: queue, the recall → compare steps, and
 * the guards against double submission. It lives above the router, so a half-done
 * card survives leaving the session and coming back.
 */
export function useWordSession(active: boolean) {
  const [queue, setQueue] = useState<LearningQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planningMessage, setPlanningMessage] = useState('');
  /** The planner's work per round, so that whoever asks second waits for the same answer. */
  const plans = useRef(new Map<string, Promise<void>>());
  const [planRequest, setPlanRequest] = useState(0);
  const [settledSession, setSettledSession] = useState('');
  const [planned, setPlanned] = useState(20);
  /** Minutes for today: the plan's, or what was chosen for this day alone. */
  const minutes = useRef(20);
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  const [fresh, setFresh] = useState(0);
  const restore = useRef<{ key: string; recall: string; hints: number } | null>(null);
  /** What another round would hold, looked up once this one is done. */
  const [more, setMore] = useState<{ due: number; extra: number } | null>(null);

  const [recall, setRecall] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [frozen, setFrozen] = useState<string | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [reviewPending, setReviewPending] = useState(false);
  const [sentence, setSentence] = useState('');
  const [sentencePending, setSentencePending] = useState(false);
  const [completedSentence, setCompletedSentence] = useState<string | null>(null);
  const [savedReviews, setSavedReviews] = useState<Record<string, ReviewResult>>({});
  const [completedTasks, setCompletedTasks] = useState<Set<string>>(new Set());
  /** When the card just rated comes back. Shown on the next card, because rating moves straight on. */
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const typedLast = useRef(false);
  /** New words the learner wants to be asked before they are shown. */
  const [tested, setTested] = useState<Set<string>>(new Set());

  const activeTask = useRef('');
  const reviewLock = useRef(false);
  const sentenceLock = useRef(false);
  const queueRequest = useRef(0);

  const item = queue?.items[index] ?? null;
  const taskKey = queue && item ? cardKey(queue.session_id, item) : '';
  activeTask.current = taskKey;
  const sessionId = queue?.session_id ?? '';
  const live = useRef({ sessionId, index, savedReviews, queue, active });
  live.current = { sessionId, index, savedReviews, queue, active };
  /** A card on screen, passed or answered: background planning must leave it alone. */
  const reached = (entry: LearningQueueItem, at: number) => at < live.current.index || (at === live.current.index && live.current.active) || Boolean(live.current.savedReviews[cardKey(live.current.sessionId, entry)]);
  const clock = useActiveClock(taskKey, active && !revealed);

  useEffect(() => {
    const request = ++queueRequest.current;
    getLearningHub()
      .then((hub) => {
        minutes.current = clampMinutes(todayMinutes(hub.extension));
        setPlanned(minutes.current);
        return getLearningQueue(wordMinutes(minutes.current), loadExtra());
      })
      .then((next) => {
        if (request !== queueRequest.current) return;
        setQueue(next);
        setError(null);
      })
      .catch((reason) => { if (request === queueRequest.current) setError(reason instanceof Error ? reason.message : '读取本机学习数据失败，请重试。'); })
      .finally(() => { if (request === queueRequest.current) setLoading(false); });
    return () => { queueRequest.current += 1; };
  }, []);

  /**
   * The planner picks today's new words, once per round and behind whatever the learner is doing: practice never waits
   * for it. What it picked is kept for the day, so another round or a restart goes on with the same words.
   */
  const planRound = useCallback((): Promise<void> => {
    const { sessionId: owner, queue: now } = live.current;
    if (!now?.items.length) { setSettledSession(owner); return Promise.resolve(); }
    const running = plans.current.get(owner);
    if (running) return running;
    const current = () => live.current.sessionId === owner;
    const round = { ...now, items: now.items.filter((entry, at) => !isNewWord(entry) || !reached(entry, at)) };
    const work = (async () => {
      let message = '';
      try {
        if (!round.items.some((entry) => isNewWord(entry) && !entry.asked) || !round.new_candidates?.length) return;
        if (!(await loadModelConfig()).enabled) { message = '手机按规则选的：先学你加入的词，再学更常用的词。连接 AI 后由 AI 来选。'; return; }
        if (!current()) return;
        setPlanning(true);
        setPlanningMessage('AI 正在选，先背着，不用等。');
        const { lesson } = (await getLearningHub()).extension, theme = lesson?.day === localDate() && lesson.theme && !lesson.named_for ? lesson.theme : '';
        const plan = await planVocabulary(round, theme);
        if (!plan || !current()) return;
        const placed = placeNewWords(live.current.queue!, plan.picks, reached);
        await saveLesson({ day: localDate(), words: placed.items.filter(isNewWord).map((entry) => entry.card.word), planned_at: new Date().toISOString() });
        setQueue((latest) => latest && latest.session_id === owner ? placeNewWords(latest, plan.picks, reached) : latest);
        message = `AI 选的（${plan.model}${plan.fallback ? '，换主模型后成功' : ''}）：${plan.summary}`;
      } catch (e) {
        message = 'AI 这次没选成，改由手机按规则选。' + (e instanceof Error ? e.message : '');
      } finally {
        if (current()) {
          setPlanning(false);
          setPlanningMessage(message);
          setSettledSession(owner);
        }
      }
    })();
    plans.current.set(owner, work);
    return work;
  }, []);
  // The day's own work usually did this already; a round opened before that, or one more round, asks for it here.
  useEffect(() => {
    if (!queue || plans.current.has(sessionId)) return;
    setPlanning(false);
    setPlanningMessage('');
    if (active && queue.items.length) planRound();
  }, [active, sessionId, planRequest]);

  // Moving to a card restores what was already saved for it, or starts it clean. Before the paint: a frame later,
  // the new card would already have flashed its answer.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRevealed(Boolean(savedReviews[taskKey]));
    setRecall(savedReviews[taskKey]?.progress.recall_response ?? '');
    setSentence('');
    setReviewResult(savedReviews[taskKey] ?? null);
    setCompletedSentence(completedTasks.has(taskKey) ? taskKey : null);
    setFrozen(null);
    setHintsUsed(savedReviews[taskKey]?.progress.hints_used ?? 0);
    setShowHint(false);
    const again = restore.current;
    if (again?.key !== taskKey) return;
    // Taken back: the answer is on screen again as it was, waiting for another rating.
    restore.current = null;
    setRecall(again.recall);
    setFrozen(again.recall);
    setHintsUsed(again.hints);
    setRevealed(true);
  }, [taskKey, fresh]);

  // Before a rating is saved, show what the objective check found and where each rating leads.
  const rated = Boolean(reviewResult);
  useEffect(() => {
    setPreview(null);
    if (!item || !revealed || rated) return;
    let live = true;
    previewReview(item.card.word, { task_type: item.task_type, recall_response: (frozen ?? recall.trim()) || undefined, hints_used: hintsUsed })
      .then((next) => { if (live) setPreview(next); })
      .catch(() => { if (live) setPreview({ correctness: 'unknown', intervals: null }); });
    return () => { live = false; };
  }, [taskKey, revealed, rated, fresh]);

  /** Settles once the new round is the one everybody works on. */
  const refreshQueue = useCallback((duration?: number): Promise<void> => {
    if (reviewLock.current || sentenceLock.current) return Promise.resolve();
    if (duration) { minutes.current = clampMinutes(duration); setPlanned(minutes.current); }
    const request = ++queueRequest.current;
    setLoading(true);
    return getLearningQueue(wordMinutes(minutes.current), loadExtra())
      .then((next) => {
        if (request !== queueRequest.current) return;
        live.current = { ...live.current, queue: next, sessionId: next.session_id, index: 0, savedReviews: {} };
        setQueue(next);
        setIndex(0);
        setError(null);
        setUndoable(null);
        setLastSaved(null);
        setMore(null);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : '读取本机队列失败。'))
      .finally(() => { if (request === queueRequest.current) setLoading(false); });
  }, []);

  /** Five more new words, only for today. */
  const learnMore = useCallback((count = 5) => { saveExtra(loadExtra() + count); refreshQueue(); }, [refreshQueue]);
  /** Words that arrived while a round is open: they join it as long as today still has room for new ones. */
  const takeNew = useCallback(async () => {
    const { sessionId: owner, index: at } = live.current;
    const { extension } = await getLearningHub();
    minutes.current = clampMinutes(todayMinutes(extension));
    setPlanned(minutes.current);
    // A round nobody has touched is simply made again; one with a card on screen keeps that card.
    if (!queue || !queue.items.length || (!live.current.active && at === 0 && !Object.keys(live.current.savedReviews).length)) return refreshQueue();
    const next = await getLearningQueue(wordMinutes(minutes.current), loadExtra()), learning = new Set(next.generation_state.generated_words);
    setQueue((now) => {
      if (!now || now.session_id !== owner) return now;
      // Marked as known or taken back in a talk: gone from what is still ahead.
      const kept = now.items.filter((entry, position) => reached(entry, position) || learning.has(entry.card.word));
      const have = new Set(kept.map((entry) => entry.card.word)), open = (entry: LearningQueueItem, position: number) => isNewWord(entry) && !reached(entry, position), places = next.items.filter(isNewWord).length;
      const wished = next.items.filter((entry) => isNewWord(entry) && entry.asked && !have.has(entry.card.word));
      // What the learner asked for takes the place of a new word nobody asked for.
      let room = wished.length;
      const items = [...kept].reverse().filter((entry, back) => { const free = room > 0 && open(entry, kept.length - 1 - back) && !entry.asked; if (free) room--; return !free; }).reverse();
      const waiting = items.filter(open).length, others = [...next.items.filter(isNewWord), ...(next.new_candidates ?? [])].filter((entry) => !entry.asked && !have.has(entry.card.word));
      const arrived = [...wished, ...others].slice(0, Math.max(wished.length ? Math.min(wished.length, places || wished.length) : 0, places - waiting)), place = Math.min(items.length, live.current.index + (live.current.active ? 2 : 0));
      return arrived.length || items.length !== now.items.length ? { ...now, items: [...items.slice(0, place), ...arrived, ...items.slice(place)] } : now;
    });
  }, [queue, refreshQueue]);

  // A finished round knows whether there is another one, so that no button leads nowhere.
  const finished = Boolean(queue && !loading && index >= queue.items.length);
  useEffect(() => {
    if (!finished) { setMore(null); return; }
    let current = true;
    (async () => {
      const extra = loadExtra(), again = await getLearningQueue(wordMinutes(minutes.current), extra), beyond = await getLearningQueue(wordMinutes(minutes.current), Math.min(50, extra + 5));
      if (current) setMore({ due: again.items.length, extra: beyond.items.filter(isNewWord).length - again.items.filter(isNewWord).length });
    })().catch(() => {});
    return () => { current = false; };
  }, [finished, sessionId]);

  // Left open overnight, an untouched or finished round belongs to yesterday.
  const idle = !active && (!item || (index === 0 && !savedReviews[taskKey]));
  useEffect(() => {
    if (!queue || !idle) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || localDate(new Date(queue.generated_at)) === localDate()) return;
      // What was chosen for yesterday alone is over.
      getLearningHub().then((hub) => refreshQueue(todayMinutes(hub.extension))).catch(() => refreshQueue());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [queue, idle, refreshQueue]);

  /** Puts a missed card back into this round. It joins after planning, so the planner only ever sees unique targets. */
  function askAgain(owner: string, missed: LearningQueueItem, result: ReviewResult, studied = false) {
    setQueue((current) => {
      const at = current ? current.items.findIndex((entry) => cardKey(current.session_id, entry) === owner) : -1;
      // A word only shown so far always gets its question in this round, at the end if need be.
      const position = current && at >= 0 ? relearnPosition(at, current.items.length) ?? (studied ? current.items.length : null) : null;
      if (!current || position === null) return current;
      const again: LearningQueueItem = {
        ...missed, status: 'review', relearn: (missed.relearn ?? 0) + 1, expected_reviews: result.progress.reviews,
        reason: '刚才没想起来，再问一次。', relation_to_previous: null,
      };
      return { ...current, items: [...current.items.slice(0, position), again, ...current.items.slice(position)] };
    });
  }

  /** A word never met is shown before it is asked. */
  const teaching = Boolean(item && isNewWord(item) && !revealed && !reviewResult && !tested.has(taskKey));

  function freeze() {
    const snapshot = recall.trim();
    setFrozen(snapshot);
    typedLast.current = Boolean(snapshot);
    clock.pause();
    setRevealed(true);
    return snapshot;
  }

  function reveal() {
    if (reviewLock.current || sentenceLock.current || revealed) return;
    freeze();
  }

  function takeHint() {
    if (revealed) return;
    setShowHint(true);
    setHintsUsed(1);
  }

  /** `advance` moves on once saved: the learner has already compared, and the buttons showed when it comes back. */
  async function submitReview(rating: Rating, answer: string, advance: boolean, studied = false) {
    if (!item || reviewResult || reviewLock.current || sentenceLock.current) return;
    reviewLock.current = true;
    setReviewPending(true);
    setError(null);
    const owner = taskKey, written = sentence.trim();
    try {
      const result = await reviewWord(item.card.word, rating, {
        task_type: item.task_type,
        expected_reviews: item.expected_reviews,
        expected_epoch: item.expected_epoch,
        recall_response: answer || undefined,
        hints_used: hintsUsed,
        latency_ms: clock.elapsed(),
      });
      setSavedReviews((saved) => ({ ...saved, [owner]: result }));
      setUndoable({ kind: 'rating', key: owner, index, word: item.card.word, result, recall: answer, hints: hintsUsed, ...(studied ? { studied } : {}) });
      if (result.next_interval_days <= 0) askAgain(owner, item, result, studied);
      const kept = !advance || !written || await saveSentence(owner, item.card.word, written);
      if (activeTask.current !== owner) return;
      if (advance && kept) {
        setLastSaved(result.next_interval_days);
        setIndex((value) => value + 1);
      } else setReviewResult(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '提交复习结果失败。');
    } finally {
      reviewLock.current = false;
      setReviewPending(false);
    }
  }

  function rate(rating: Rating) {
    if (revealed) submitReview(rating, frozen ?? recall.trim(), true);
  }

  /** "I don't know it": show the answer and record the lapse in one step. The card stays, because now is the time to study it. */
  function dontKnow() {
    if (revealed || reviewLock.current || sentenceLock.current) return;
    submitReview('again', freeze(), false);
  }

  /** A new word was read and heard: noted as met, and asked for the first time a few cards later. */
  function learn() {
    if (!teaching || reviewLock.current || sentenceLock.current) return;
    clock.pause();
    submitReview('again', '', true, true);
  }
  /** For whoever thinks they may know it: the question first. */
  function askFirst() { setTested((all) => new Set(all).add(taskKey)); }

  /** "I have known this one for years": gone from every round, and another new word takes its place. */
  async function alreadyKnown() {
    if (!item || !queue || revealed || reviewLock.current || sentenceLock.current) return;
    reviewLock.current = true;
    const word = item.card.word, position = index;
    try {
      await markKnown([word]);
      const spare = isNewWord(item) ? (queue.new_candidates ?? []).find((entry) => !queue.items.some((other) => other.card.word === entry.card.word)) : undefined;
      setUndoable({ kind: 'known', index: position, word, item, spare });
      setLastSaved(null);
      setQueue({ ...queue, items: [...queue.items.slice(0, position), ...(spare ? [spare] : []), ...queue.items.slice(position + 1).filter((entry) => entry.card.word !== word)], new_candidates: (queue.new_candidates ?? []).filter((entry) => entry !== spare) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '没有保存成功，请重试。');
    } finally { reviewLock.current = false; }
  }

  /** Back to the card before, with its record and schedule as if it had not been rated. */
  async function undo() {
    const last = undoable;
    if (!last || !queue || reviewLock.current || sentenceLock.current) return;
    reviewLock.current = true;
    try {
      if (last.kind === 'known') {
        await markKnown([last.word], false);
        const rest = queue.items.filter((entry) => entry !== last.spare);
        setQueue({ ...queue, items: [...rest.slice(0, last.index), last.item, ...rest.slice(last.index)], new_candidates: [...(last.spare ? [last.spare] : []), ...(queue.new_candidates ?? [])] });
      } else {
        await undoReview(last.result);
        setSavedReviews((saved) => { const rest = { ...saved }; delete rest[last.key]; return rest; });
        const rated = queue.items[last.index];
        // The retry this rating put into the round goes with it.
        setQueue({ ...queue, items: queue.items.filter((entry, at) => at <= last.index || !(entry.card.word === rated.card.word && entry.task_type === rated.task_type && (entry.relearn ?? 0) === (rated.relearn ?? 0) + 1)) });
        if (!last.studied) restore.current = { key: last.key, recall: last.recall, hints: last.hints };
      }
      setUndoable(null);
      setLastSaved(null);
      setIndex(last.index);
      setFresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '没有撤销成功，请重试。');
    } finally { reviewLock.current = false; }
  }

  /** Returns whether it was saved; a failure keeps the card and the text. */
  async function saveSentence(owner: string, word: string, text: string): Promise<boolean> {
    sentenceLock.current = true;
    setSentencePending(true);
    try {
      await recordAttempt({ word, task_type: 'collocation', response: text, phase: 'reconstruction' });
      setCompletedSentence(owner);
      setCompletedTasks((tasks) => new Set(tasks).add(owner));
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存造句失败。');
      return false;
    } finally {
      sentenceLock.current = false;
      setSentencePending(false);
    }
  }

  /** Moves on from a card that is already saved. A written sentence is saved first; an empty one writes nothing. */
  async function next() {
    if (!item || !reviewResult || sentenceLock.current) return;
    const owner = taskKey, text = completedSentence === owner ? '' : sentence.trim();
    if (text && !await saveSentence(owner, item.card.word, text)) return;
    if (activeTask.current !== owner) return;
    setLastSaved(null);
    setIndex((value) => value + 1);
  }

  function jumpTo(position: number) {
    if (reviewLock.current || sentenceLock.current) return;
    setLastSaved(null);
    setIndex(position);
  }

  const canReplan = !planning && Boolean(queue?.new_candidates?.length) && Boolean(queue?.items.some((entry, at) => isNewWord(entry) && !reached(entry, at)));
  function replan() {
    if (!canReplan) return;
    plans.current.delete(sessionId);
    setPlanRequest((value) => value + 1);
  }

  const total = queue?.items.length ?? 0;
  const remainingItems = queue?.items.slice(index) ?? [];
  // One row per target: how the first try went, and where the last one left it.
  // A new word that was not known yet is learnt here, not forgotten.
  const results: Array<{ word: string; task: string; rating: Rating; days: number; hinted: boolean; missed: boolean; learnt: boolean }> = [];
  for (const entry of queue?.items ?? []) {
    const saved = savedReviews[cardKey(queue!.session_id, entry)];
    if (!saved) continue;
    const known = results.find((result) => result.word === entry.card.word && result.task === entry.task_type);
    const days = saved.next_interval_days;
    if (known) known.days = days;
    else results.push({ word: entry.card.word, task: entry.task_type, rating: saved.progress.last_rating, days, hinted: saved.progress.hints_used > 0, missed: days <= 0 && !isNewWord(entry), learnt: isNewWord(entry) && (days <= 0 || saved.progress.last_rating === 'again') });
  }
  const comesBack = Boolean(item && queue?.items.slice(index + 1).some((entry) => entry.relearn && entry.card.word === item.card.word && entry.task_type === item.task_type));
  return {
    queue, item, index, total, loading, error, setError,
    planning, planningMessage, canReplan, replan, planRound,
    /** Choosing words for the current round has ended or was never needed. */
    settled: Boolean(queue) && (!queue!.items.length || settledSession === sessionId),
    recall, setRecall, revealed, reveal, dontKnow, teaching, learn, askFirst,
    answer: frozen ?? recall.trim(),
    hintVisible: showHint, hintUsed: hintsUsed > 0, takeHint,
    preview, reviewResult, reviewPending, rate,
    lastSaved, typedLast: typedLast.current,
    sentence, setSentence, sentencePending, sentenceDone: completedSentence === taskKey, next,
    jumpTo, refreshQueue, results, comesBack,
    dueTotal: queue?.due_total ?? 0, comeback: queue?.comeback ?? null,
    minutes: planned,
    alreadyKnown, undo, learnMore, takeNew, more,
    /** The word whose last answer can be taken back. */
    undoWord: undoable ? { word: undoable.word, known: undoable.kind === 'known' } : null,
    newWords: queue?.items.filter(isNewWord).map((entry) => entry.card.word) ?? [],
    busy: reviewPending || sentencePending,
    inProgress: index > 0 && index < total,
    remaining: remainingItems.length,
    // A new question about a word already met is practice of that word, not a new word.
    remainingReviews: remainingItems.filter((entry) => !isNewWord(entry)).length,
    remainingNew: remainingItems.filter(isNewWord).length,
    /** From this learner's own pace once enough cards are timed. */
    remainingMinutes: Math.ceil(remainingItems.reduce((sum, entry) => sum + itemSeconds(queue!.card_seconds, entry.task_type, isNewWord(entry)), 0) / 60),
  };
}
export type WordSessionState = ReturnType<typeof useWordSession>;
