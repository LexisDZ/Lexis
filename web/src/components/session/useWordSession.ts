'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getLearningQueue, previewReview, recordAttempt, reviewWord } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { planVocabulary } from '@/lib/learning-agents';
import { loadModelConfig } from '@/lib/model-connection';
import { localDate } from '@/lib/local-content';
import { relearnPosition } from '@/lib/relearning';
import { useActiveClock } from '../useActiveClock';
import type { LearningQueue, LearningQueueItem, Rating, ReviewResult } from '@/lib/types';

function clampMinutes(minutes: number) {
  return Math.max(10, Math.min(90, minutes));
}
/** Names a card by what it asks, not by its place: a missed card is inserted again further down the queue. */
function cardKey(sessionId: string, entry: LearningQueueItem) {
  return `${sessionId}:${entry.card.word}:${entry.task_type}:${entry.relearn ?? 0}`;
}
type Checked = Awaited<ReturnType<typeof previewReview>>;
/** `intervals` is null only when the read-only preview itself failed; rating must still be possible then. */
type Preview = { correctness: Checked['correctness']; intervals: Checked['intervals'] | null };

/**
 * Owns one vocabulary session: queue, the recall → compare → sentence steps, and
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

  const activeTask = useRef('');
  const reviewLock = useRef(false);
  const sentenceLock = useRef(false);
  const queueRequest = useRef(0);

  const item = queue?.items[index] ?? null;
  const taskKey = queue && item ? cardKey(queue.session_id, item) : '';
  activeTask.current = taskKey;
  const clock = useActiveClock(taskKey, active && !revealed && !planning);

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

  // The planner only runs when the learner actually enters a session, once per queue.
  useEffect(() => {
    if (!active || !queue || !queue.items.length || plannedSessions.current.has(queue.session_id)) return;
    const current = queue;
    plannedSessions.current.add(current.session_id);
    let cancelled = false;
    let finished = false;
    let settled = current.session_id;
    setPlanning(true);
    setPlanningMessage('正在检查背词规划…');
    (async () => {
      try {
        const config = await loadModelConfig();
        if (cancelled) return;
        if (!config.enabled) {
          setPlanningMessage('AI 未启用：当前使用离线备用顺序。开启 AI 后可重新规划。');
          return;
        }
        setPlanningMessage('背词规划 Agent 正在结合词族、主题与回忆记录编排…');
        const next = await planVocabulary(current);
        if (cancelled) return;
        plannedSessions.current.add(next.session_id);
        settled = next.session_id;
        setQueue(next);
        setIndex(0);
        setPlanningMessage(next.next_trigger);
      } catch (e) {
        if (!cancelled) setPlanningMessage('Agent 规划暂不可用，保留离线顺序。' + (e instanceof Error ? e.message : ''));
      } finally {
        finished = true;
        if (!cancelled) {
          setPlanning(false);
          setSettledSession(settled);
        }
      }
    })();
    return () => {
      cancelled = true;
      setPlanning(false);
      if (!finished) plannedSessions.current.delete(current.session_id);
    };
  }, [active, queue?.session_id]);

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

  function submitReview(rating: Rating, answer: { recall: string; confidence: number | null }) {
    if (!item || reviewResult || reviewLock.current || sentenceLock.current) return;
    reviewLock.current = true;
    setReviewPending(true);
    const owner = taskKey;
    reviewWord(item.card.word, rating, {
      task_type: item.task_type,
      expected_reviews: item.expected_reviews,
      expected_epoch: item.expected_epoch,
      recall_response: answer.recall || undefined,
      confidence: answer.confidence ?? undefined,
      hints_used: hintsUsed,
      latency_ms: clock.elapsed(),
    })
      .then((result) => {
        setSavedReviews((saved) => ({ ...saved, [owner]: result }));
        if (activeTask.current === owner) setReviewResult(result);
        if (result.next_interval_days <= 0) askAgain(owner, item, result);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '提交复习结果失败。'))
      .finally(() => {
        reviewLock.current = false;
        setReviewPending(false);
      });
  }

  function rate(rating: Rating) {
    if (revealed) submitReview(rating, frozen ?? { recall: recall.trim(), confidence });
  }

  /** "I don't know it": show the answer and record the lapse in one step instead of two. */
  function dontKnow() {
    if (revealed || reviewLock.current || sentenceLock.current) return;
    submitReview('again', freeze());
  }

  /** Moves on. A written sentence is saved first; an empty one is skipped and writes no attempt. */
  async function next() {
    if (!item || !reviewResult || sentenceLock.current) return;
    if (completedSentence === taskKey || !sentence.trim()) {
      setIndex((value) => value + 1);
      return;
    }
    sentenceLock.current = true;
    setSentencePending(true);
    const owner = taskKey;
    try {
      await recordAttempt({ word: item.card.word, task_type: 'collocation', response: sentence.trim(), phase: 'reconstruction' });
      setCompletedSentence(owner);
      setCompletedTasks((tasks) => new Set(tasks).add(owner));
      if (activeTask.current === owner) setIndex((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存重建任务失败。');
    } finally {
      sentenceLock.current = false;
      setSentencePending(false);
    }
  }

  function jumpTo(position: number) {
    if (!reviewLock.current && !sentenceLock.current) setIndex(position);
  }

  function replan() {
    if (!queue || results.length) return;
    plannedSessions.current.delete(queue.session_id);
    setQueue({ ...queue, session_id: crypto.randomUUID() });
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
    planning, planningMessage, replan,
    /** Planning for the current round has ended or was never needed. */
    settled: Boolean(queue) && (!queue!.items.length || settledSession === queue!.session_id),
    recall, setRecall, confidence, setConfidence, revealed, reveal, dontKnow,
    answer: frozen?.recall ?? recall.trim(),
    hintVisible: showHint, hintUsed: hintsUsed > 0, takeHint,
    preview, reviewResult, reviewPending, rate,
    sentence, setSentence, sentencePending, sentenceDone: completedSentence === taskKey, next,
    jumpTo, refreshQueue, results, comesBack,
    dueTotal: queue?.due_total ?? 0,
    minutes: minutes.current,
    busy: reviewPending || sentencePending,
    inProgress: index > 0 && index < total,
    remaining: remainingItems.length,
    remainingReviews: remainingItems.filter((entry) => entry.status === 'review').length,
    remainingNew: remainingItems.filter((entry) => entry.status === 'new').length,
  };
}
export type WordSessionState = ReturnType<typeof useWordSession>;
