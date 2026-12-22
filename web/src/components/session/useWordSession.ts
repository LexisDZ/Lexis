'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getLearningQueue, previewReview, recordAttempt, reviewWord } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { isNewWord } from '@/lib/agent-learning-contracts';
import { planVocabulary } from '@/lib/learning-agents';
import { loadModelConfig } from '@/lib/model-connection';
import { localDate } from '@/lib/local-content';
import { relearnPosition } from '@/lib/relearning';
import { itemSeconds, placeNewWords } from '@/lib/round';
import { useActiveClock } from '../useActiveClock';
import type { LearningQueue, LearningQueueItem, Rating, ReviewResult } from '@/lib/types';

function clampMinutes(minutes: number) {
  return Math.max(5, Math.min(120, minutes));
}
/** Names a card by what it asks, not by its place: a missed card is inserted again further down the queue. */
function cardKey(sessionId: string, entry: LearningQueueItem) {
  return `${sessionId}:${entry.card.word}:${entry.task_type}:${entry.relearn ?? 0}`;
}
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
  const plannedSessions = useRef(new Set<string>());
  const [planRequest, setPlanRequest] = useState(0);
  const [settledSession, setSettledSession] = useState('');
  const minutes = useRef(20);

  const [recall, setRecall] = useState('');
  // Null until the learner picks one: an untouched scale is not a self-report.
  const [confidence, setConfidence] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [frozen, setFrozen] = useState<{ recall: string; confidence: number | null } | null>(null);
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

  const activeTask = useRef('');
  const reviewLock = useRef(false);
  const sentenceLock = useRef(false);
  const queueRequest = useRef(0);

  const item = queue?.items[index] ?? null;
  const taskKey = queue && item ? cardKey(queue.session_id, item) : '';
  activeTask.current = taskKey;
  const sessionId = queue?.session_id ?? '';
  const live = useRef({ sessionId, index, savedReviews });
  live.current = { sessionId, index, savedReviews };
  /** A card on screen, passed or answered: background planning must leave it alone. */
  const reached = (entry: LearningQueueItem, at: number) => at <= live.current.index || Boolean(live.current.savedReviews[cardKey(live.current.sessionId, entry)]);
  const clock = useActiveClock(taskKey, active && !revealed);

  useEffect(() => {
    const request = ++queueRequest.current;
    getLearningHub()
      .then((hub) => {
        minutes.current = clampMinutes(hub.extension.profile.dailyMinutes);
        return getLearningQueue(minutes.current);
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

  // The planner picks the new words behind the round, once the learner enters it. Practice never waits for it.
  useEffect(() => {
    if (!queue || plannedSessions.current.has(sessionId)) return;
    setPlanning(false);
    setPlanningMessage('');
    if (!active || !queue.items.length) return;
    plannedSessions.current.add(sessionId);
    const current = () => live.current.sessionId === sessionId;
    const round = { ...queue, items: queue.items.filter((entry, at) => !isNewWord(entry) || !reached(entry, at)) };
    (async () => {
      let message = '';
      try {
        if (!round.items.some(isNewWord) || !round.new_candidates?.length) return;
        if (!(await loadModelConfig()).enabled) { message = 'AI 未启用：新词按本机规则挑选，先学你加入的词，再学更常用的词。'; return; }
        if (!current()) return;
        setPlanning(true);
        setPlanningMessage('背词规划 Agent 正在从备选里挑今天的新词。先练着，不用等。');
        const plan = await planVocabulary(round);
        if (!plan || !current()) return;
        setQueue((now) => now && now.session_id === sessionId ? placeNewWords(now, plan.picks, reached) : now);
        message = `Agent 已选好新词 · ${plan.model}${plan.fallback ? '（已回退主模型）' : ''}。${plan.summary}`;
      } catch (e) {
        message = '这次没能让 Agent 选词，新词按本机规则挑选。' + (e instanceof Error ? e.message : '');
      } finally {
        if (current()) {
          setPlanning(false);
          setPlanningMessage(message);
          setSettledSession(sessionId);
        }
      }
    })();
  }, [active, sessionId, planRequest]);

  // Moving to a card restores what was already saved for it, or starts it clean.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRevealed(Boolean(savedReviews[taskKey]));
    setRecall(savedReviews[taskKey]?.progress.recall_response ?? '');
    setSentence('');
    setConfidence(savedReviews[taskKey]?.progress.confidence ?? null);
    setReviewResult(savedReviews[taskKey] ?? null);
    setCompletedSentence(completedTasks.has(taskKey) ? taskKey : null);
    setFrozen(null);
    setHintsUsed(savedReviews[taskKey]?.progress.hints_used ?? 0);
    setShowHint(false);
  }, [taskKey]);

  // Before a rating is saved, show what the objective check found and where each rating leads.
  const rated = Boolean(reviewResult);
  useEffect(() => {
    setPreview(null);
    if (!item || !revealed || rated) return;
    let live = true;
    previewReview(item.card.word, { task_type: item.task_type, recall_response: (frozen?.recall ?? recall.trim()) || undefined, hints_used: hintsUsed })
      .then((next) => { if (live) setPreview(next); })
      .catch(() => { if (live) setPreview({ correctness: 'unknown', intervals: null }); });
    return () => { live = false; };
  }, [taskKey, revealed, rated]);

  const refreshQueue = useCallback((duration?: number) => {
    if (reviewLock.current || sentenceLock.current) return;
    if (duration) minutes.current = clampMinutes(duration);
    const request = ++queueRequest.current;
    setLoading(true);
    getLearningQueue(minutes.current)
      .then((next) => {
        if (request !== queueRequest.current) return;
        setQueue(next);
        setIndex(0);
        setError(null);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : '读取本机队列失败。'))
      .finally(() => { if (request === queueRequest.current) setLoading(false); });
  }, []);

  // Left open overnight, an untouched or finished round belongs to yesterday.
  const idle = !active && (!item || (index === 0 && !savedReviews[taskKey]));
  useEffect(() => {
    if (!queue || !idle) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && localDate(new Date(queue.generated_at)) !== localDate()) refreshQueue();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [queue, idle, refreshQueue]);

  /** Puts a missed card back into this round. It joins after planning, so the planner only ever sees unique targets. */
  function askAgain(owner: string, missed: LearningQueueItem, result: ReviewResult) {
    setQueue((current) => {
      const at = current ? current.items.findIndex((entry) => cardKey(current.session_id, entry) === owner) : -1;
      const position = current && at >= 0 ? relearnPosition(at, current.items.length) : null;
      if (!current || position === null) return current;
      const again: LearningQueueItem = {
        ...missed, status: 'review', relearn: (missed.relearn ?? 0) + 1, expected_reviews: result.progress.reviews,
        reason: '刚才没想起来，隔几项再回忆一次。', relation_to_previous: null,
      };
      return { ...current, items: [...current.items.slice(0, position), again, ...current.items.slice(position)] };
    });
  }

  function freeze() {
    const snapshot = { recall: recall.trim(), confidence };
    setFrozen(snapshot);
    typedLast.current = Boolean(snapshot.recall);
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
  async function submitReview(rating: Rating, answer: { recall: string; confidence: number | null }, advance: boolean) {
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
        recall_response: answer.recall || undefined,
        confidence: answer.confidence ?? undefined,
        hints_used: hintsUsed,
        latency_ms: clock.elapsed(),
      });
      setSavedReviews((saved) => ({ ...saved, [owner]: result }));
      if (result.next_interval_days <= 0) askAgain(owner, item, result);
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
    if (revealed) submitReview(rating, frozen ?? { recall: recall.trim(), confidence }, true);
  }

  /** "I don't know it": show the answer and record the lapse in one step. The card stays, because now is the time to study it. */
  function dontKnow() {
    if (revealed || reviewLock.current || sentenceLock.current) return;
    submitReview('again', freeze(), false);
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
    plannedSessions.current.delete(sessionId);
    setPlanRequest((value) => value + 1);
  }

  const total = queue?.items.length ?? 0;
  const remainingItems = queue?.items.slice(index) ?? [];
  // One row per target: how the first try went, and where the last one left it.
  const results: Array<{ word: string; task: string; rating: Rating; days: number; hinted: boolean; missed: boolean }> = [];
  for (const entry of queue?.items ?? []) {
    const saved = savedReviews[cardKey(queue!.session_id, entry)];
    if (!saved) continue;
    const known = results.find((result) => result.word === entry.card.word && result.task === entry.task_type);
    const days = saved.next_interval_days;
    if (known) known.days = days;
    else results.push({ word: entry.card.word, task: entry.task_type, rating: saved.progress.last_rating, days, hinted: saved.progress.hints_used > 0, missed: days <= 0 });
  }
  const comesBack = Boolean(item && queue?.items.slice(index + 1).some((entry) => entry.relearn && entry.card.word === item.card.word && entry.task_type === item.task_type));
  return {
    queue, item, index, total, loading, error, setError,
    planning, planningMessage, canReplan, replan,
    /** Choosing words for the current round has ended or was never needed. */
    settled: Boolean(queue) && (!queue!.items.length || settledSession === sessionId),
    recall, setRecall, confidence, setConfidence, revealed, reveal, dontKnow,
    answer: frozen?.recall ?? recall.trim(),
    hintVisible: showHint, hintUsed: hintsUsed > 0, takeHint,
    preview, reviewResult, reviewPending, rate,
    lastSaved, typedLast: typedLast.current,
    sentence, setSentence, sentencePending, sentenceDone: completedSentence === taskKey, next,
    jumpTo, refreshQueue, results, comesBack,
    dueTotal: queue?.due_total ?? 0,
    minutes: minutes.current,
    busy: reviewPending || sentencePending,
    inProgress: index > 0 && index < total,
    remaining: remainingItems.length,
    remainingReviews: remainingItems.filter((entry) => entry.status === 'review').length,
    remainingNew: remainingItems.filter((entry) => entry.status === 'new').length,
    /** From this learner's own pace once enough cards are timed. */
    remainingMinutes: Math.ceil(remainingItems.reduce((sum, entry) => sum + itemSeconds(queue!.card_seconds, entry.task_type, isNewWord(entry)), 0) / 60),
  };
}
export type WordSessionState = ReturnType<typeof useWordSession>;
