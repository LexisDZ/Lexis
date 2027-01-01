import { ASKED_FOR } from './ai-vocabulary';
import { ensureWords, isPackWord } from './word-packs';
import { cleanAnswer, daysBetween, firmWords, gapDays, getWord, isIndependentRecall, localDate, PASSAGES, scoreResponse, selectedQuote, targetId, VOCABULARY_TASKS, WORDS, type VocabularyTask } from './local-content';
import { exportState, localTransaction, LocalStateConflictError, MAX_BACKUP_BYTES, validateState, type LocalState } from './local-store';
import { emptyExtension, type CatalogEntry } from './learning-extension';
import { quietNow } from './habits';
import { focusOf, focusWords, mixUpsOf } from './learner-memory';
import { contrast } from './word-screening';
import { arrangeRound, cardSeconds, roundRoom, roundSize } from './round';
import { checkSpelling, type Spelling } from './spelling';
import { schedule, SCHEDULER_VERSION, type ReviewEvidence } from './local-scheduler';
import { replaceLocalState } from './local-store';
import type { AttemptRecord, EvidenceSummary, LearningQueue, LearningQueueItem, MistakeRecord, Rating, ReadingAnswer, ReadingPassage, ReviewResult, TaskType, WordCard, WordProgress } from './types';

export interface ReviewOptions {
  task_type?: TaskType;
  recall_attempted?: boolean;
  recall_response?: string;
  confidence?: number;
  hints_used?: number;
  expected_reviews?: number;
  expected_epoch?: string;
  latency_ms?: number;
}
export interface AttemptInput {
  word: string;
  task_type?: TaskType;
  response?: string;
  confidence?: number;
  hints_used?: number;
  latency_ms?: number;
  phase?: AttemptRecord['phase'];
}
function responseText(value: unknown, required = false): string | undefined {
  if (value !== undefined && (typeof value !== 'string' || value.length > 500)) throw new Error('回答最多 500 字。');
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw new Error('请先写下你的回答。');
  return text || undefined;
}
function validateSignals(confidence?: number, hints = 0, latency?: number): void {
  if (confidence !== undefined && (!Number.isInteger(confidence) || confidence < 1 || confidence > 5)) throw new Error('信心范围为 1–5。');
  if (!Number.isInteger(hints) || hints < 0 || hints > 20) throw new Error('提示次数无效。');
  if (latency !== undefined && (!Number.isInteger(latency) || latency < 0 || latency > 86400000)) throw new Error('回答时间无效。');
}
function vocabularyTask(value: TaskType | undefined): VocabularyTask {
  const task = value ?? 'meaning_to_form';
  if (!VOCABULARY_TASKS.includes(task as VocabularyTask)) throw new Error('此任务不能进行词汇评分。');
  return task as VocabularyTask;
}
/** Async on purpose: it may load the dictionary, which a storage transaction cannot wait for. */
function spellingOf(word: string, task: TaskType | undefined, response: unknown): Promise<Spelling> {
  const typed = typeof response === 'string' && (task ?? 'meaning_to_form') === 'meaning_to_form' ? cleanAnswer(response) : '';
  return typed ? checkSpelling(word, typed) : Promise.resolve('other');
}
/** The exact check first; a wrong form can then still be the same word spelled another way, or one letter off. */
function judge(card: WordCard, task: VocabularyTask, response: string | undefined, spelling: Spelling): AttemptRecord['correctness'] {
  const exact = scoreResponse(card, task, response ?? '');
  if (task !== 'meaning_to_form' || exact !== 'incorrect') return exact;
  return spelling === 'same' ? 'correct' : spelling === 'slip' ? 'partial' : 'incorrect';
}
function makeAttempt(word: string, task: TaskType, response: string | undefined, correctness: AttemptRecord['correctness'], signals: { confidence?: number; hints_used?: number; latency_ms?: number; phase?: AttemptRecord['phase'] } = {}): AttemptRecord {
  validateSignals(signals.confidence, signals.hints_used, signals.latency_ms);
  return {
    id: crypto.randomUUID(), target_id: targetId(word, task), word, task_type: task,
    response: response ?? null, correctness, confidence: signals.confidence ?? null,
    hints_used: signals.hints_used ?? 0, latency_ms: signals.latency_ms ?? null,
    created_at: new Date().toISOString(), scheduler_version: SCHEDULER_VERSION,
    phase: signals.phase ?? (response ? 'retrieval' : 'study'),
  };
}
function newWordScore(card: WordCard, introduced: Set<string>, waiting: Set<string> = new Set(), size = 0): number {
  const ready = card.prerequisites.length ? card.prerequisites.filter((word) => introduced.has(word)).length / card.prerequisites.length : 1;
  const cefr = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(card.cefr) + 1 || 3;
  const sourced = card.quality_status === 'reviewed' || card.quality_status === 'approved';
  // Words the learner added come first, then words the agent chose for the goal, then general frequency lists.
  const { generation } = card as CatalogEntry;
  const pack = isPackWord(card as CatalogEntry);
  const chosen = card.provenance === 'legacy_seed_unverified' || card.frequency_rank > 0 || pack ? 0 : generation ? 1000 : 1500;
  const rank = card.frequency_rank || generation?.screening?.rank || 0;
  // From a ready-made pack, what the two-minute check suggests is already known comes after everything else.
  const likelyKnown = pack && rank > 0 && rank < size * 0.6 ? -500 : 0;
  // Built from a word already recalled: easy to attach. Built from one still waiting: that one goes first.
  const family = card.family.some((word) => introduced.has(word)) ? 2 : card.family.some((word) => waiting.has(word)) ? -2 : 0;
  return chosen + likelyKnown + family + ready * 3 + (sourced ? 0.25 : 0) + (rank > 0 && (sourced || chosen || pack) ? 450 / rank - cefr * 0.08 : 0);
}
function demonstratedWords(state: LocalState): Set<string> {
  return new Set(state.attempts.filter(isIndependentRecall).map(a => a.word));
}
/** When a target was last reviewed. Sentences written after a review share the collocation target but are not reviews. */
function reviewHistory(state: LocalState, id: string): Pick<ReviewEvidence, 'gap' | 'triesToday'> {
  const now = new Date(), tries = state.attempts.filter(a => a.target_id === id && a.phase !== 'reconstruction').map(a => a.created_at);
  return { gap: tries.length ? gapDays(tries.at(-1)!, now) : null, triesToday: tries.filter(at => gapDays(at, now) === 0).length };
}
/** First form-recall day per word, the words already known when first asked, and those recalled again without help on a later day. */
function formRecall(state: LocalState): { firstDay: Map<string, string>; known: Set<string>; spaced: Set<string> } {
  const firstDay = new Map<string, string>(), known = new Set<string>(), spaced = new Set<string>();
  for (const a of state.attempts) {
    if (a.task_type !== 'meaning_to_form' || a.phase === 'reconstruction') continue;
    const day = localDate(new Date(a.created_at)), first = firstDay.get(a.word);
    if (!first) { firstDay.set(a.word, day); if (isIndependentRecall(a)) known.add(a.word); continue; }
    const recalled = a.rating ? a.rating !== 'again' && a.correctness !== 'incorrect' && a.correctness !== 'partial' : a.correctness === 'correct';
    if (day > first && recalled && a.hints_used === 0 && a.gap_days !== 0) spaced.add(a.word);
  }
  return { firstDay, known, spaced };
}
function supply(state: LocalState): void {
  // Whoever uses a pack gets the next pack instead of the twelve demo words.
  if (state.extension?.packs?.length) return;
  const generated = new Set(state.batches.flatMap((batch) => batch.words));
  const introduced = new Set(Object.values(state.progress).map((progress) => progress.word));
  if (state.batches.length && [...generated].filter((word) => !introduced.has(word)).length > 3) return;
  const demonstrated = demonstratedWords(state);
  const words = WORDS.filter((word) => !generated.has(word.word))
    .sort((a, b) => newWordScore(b, demonstrated) - newWordScore(a, demonstrated))
    .slice(0, state.batches.length ? 6 : 8).map((word) => word.word);
  if (!words.length) return;
  state.batches.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), theme: 'academic', target_size: words.length, trigger_reason: '内置词库补充', words, exhausted: words.length < 6 });
}
function queueItem(card: WordCard, task: VocabularyTask, state: LocalState, met: WordCard[]): LearningQueueItem {
  const previous = state.progress[targetId(card.word, task)];
  const objectives: Record<VocabularyTask, string> = {
    meaning_to_form: '根据意义和句子语境回忆正确词形。',
    form_to_meaning: '看到词形后回忆含义。',
    collocation: '用目标词写一句符合自己表达意图的新句子。',
  };
  const memory = state.extension?.memory, focus = focusOf(memory, card.word);
  // Words this learner really mixed up come before those that only look as if they could be.
  const mixed = mixUpsOf(memory, card.word).map(({ other, meaning_zh, kind }) => ({ word: other, meaning_zh, kind }));
  const contrasts: NonNullable<LearningQueueItem['contrasts']> = [...mixed, ...met.filter((other) => !mixed.some((pair) => pair.word === other.word)).flatMap((other) => { const kind = contrast(card, other); return kind ? [{ word: other.word, meaning_zh: other.meaning_zh, kind }] : []; })].slice(0, 3);
  return { card: structuredClone(card), task_type: task, ...(contrasts.length ? { contrasts } : {}), ...(focus ? { focus } : {}), status: previous ? 'review' : 'new',
    expected_reviews: previous?.reviews ?? 0, expected_epoch: state.restoreEpoch ?? '',
    priority: previous ? 10 + previous.lapses - previous.stability : 1,
    reason: previous ? '到期复习优先；超出原定间隔越多、记忆越不稳的越先练。' : '先学你自己加入的词，再学为你的目标选的词；同类里先学更常用的。',
    relation_to_previous: null, learning_objective: objectives[task] };
}
/**
 * How many times its interval the meaning of a word may wait while its form, the harder direction, is recalled.
 * Practice in one direction carries over to the other only in part, so the check is stretched, never dropped.
 */
const MEANING_STRETCH = 4;
/** Extra new words offered to the planner, so that it chooses instead of only ordering. */
const NEW_ALTERNATIVES = 12;
/** Sentences to write in a day. Each takes three times as long as a recall; more than this turned practice into homework. */
export const SENTENCES_A_DAY = 3;
/** `extra` new words on top of today's limit, when the learner asks for more. */
/** Days without practice after which the first round back is a light one. */
const AWAY = 10;
/** Batches made because the learner asked for these words, in a talk or from a text of their own. */
export const OWN_WORDS = '从自己的文章里挑的';
export async function getLearningQueue(minutes: number, extra = 0): Promise<LearningQueue> {
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) throw new Error('学习时间应为 5–120 分钟。');
  if (!Number.isInteger(extra) || extra < 0 || extra > 50) throw new Error('加学的词数无效。');
  // Before the round is built, so that the words are in it. A pack that cannot be read costs nothing but new words.
  await ensureWords().catch(() => {});
  return localTransaction(true, (state) => {
    supply(state);
    const seconds = cardSeconds(state.attempts);
    const known = state.extension?.known ?? {}, asked = (word: string) => !Object.hasOwn(known, word);
    const generated = state.batches.flatMap((batch) => batch.words).filter(asked);
    const introduced = new Set(Object.values(state.progress).map((progress) => progress.word));
    const today = localDate(), lastSeen = new Map<string, string>(), seenToday = new Set<string>();
    for (const a of state.attempts) {
      if (a.phase === 'reconstruction') continue;
      // A try from just before midnight still belongs to this sitting.
      const day = gapDays(a.created_at, new Date()) === 0 ? today : localDate(new Date(a.created_at));
      lastSeen.set(a.target_id, day);
      if (day === today) seenToday.add(a.word);
    }
    let sentencesLeft = SENTENCES_A_DAY - state.attempts.filter((a) => a.task_type === 'collocation' && a.phase !== 'reconstruction' && gapDays(a.created_at, new Date()) === 0).length;
    const idOf = (progress: WordProgress) => targetId(progress.word, progress.last_task_type);
    // How far past its interval a memory is: 1 = due exactly now, 3 = left three times as long as planned.
    const risk = (progress: WordProgress) => {
      const last = lastSeen.get(idOf(progress));
      const interval = Math.max(1, last ? daysBetween(last, progress.due_at) : Math.round(progress.stability));
      return (last ? daysBetween(last, today) : interval + daysBetween(progress.due_at, today)) / interval;
    };
    const due = Object.values(state.progress).filter((progress) => progress.due_at <= today && asked(progress.word))
      .map((progress) => ({ progress, risk: risk(progress) }))
      .sort((a, b) => b.risk - a.risk || a.progress.stability - b.progress.stability || b.progress.lapses - a.progress.lapses)
      .map((entry) => entry.progress);
    // Words missed earlier today were promised this round: they get their places first, but are asked after the others.
    const missed = due.filter((progress) => lastSeen.get(idOf(progress)) === today);
    // One task per word per day: another task type shows the word or its meaning and would give this one away.
    const inRound = new Set(seenToday);
    const carried = (progress: WordProgress) => {
      const form = state.progress[targetId(progress.word, 'meaning_to_form')], recalled = (p: WordProgress) => p.last_rating !== 'again' && !p.hints_used;
      return progress.last_task_type === 'form_to_meaning' && Boolean(form) && recalled(progress) && recalled(form) && form.stability >= progress.stability && risk(progress) < MEANING_STRETCH;
    };
    // Back after days away: a short round without new words, and the rest over the following days.
    let lastDay = '';
    for (let at = state.attempts.length - 1; at >= 0 && !lastDay; at--) { const day = localDate(new Date(state.attempts[at].created_at)); if (day < today) lastDay = day; }
    const away = lastDay ? daysBetween(lastDay, today) : 0;
    const oncePerWord = (list: WordProgress[]) => list.filter((progress) => !inRound.has(progress.word) && Boolean(inRound.add(progress.word)));
    const sentence = (progress: WordProgress) => progress.last_task_type === 'collocation';
    const others = oncePerWord(due.filter((progress) => !sentence(progress) && !carried(progress)));
    const full = roundSize(minutes, seconds), waitingReviews = others.length + missed.length, light = away >= AWAY && waitingReviews > full;
    const fits = roundRoom(light ? Math.max(5, minutes * 0.6) : minutes, seconds);
    const met = [...introduced].map(getWord), firm = new Set([...firmWords(state.attempts), ...Object.keys(known)]);
    const held = missed.filter((progress) => fits(progress.last_task_type)), roundCards = held.map((progress) => getWord(progress.word)), picked: WordProgress[] = [];
    for (const progress of others) {
      // The prompt of one synonym names the other ("不是 luggage"), so both must not be open questions in one round.
      if (roundCards.some((card) => contrast(card, getWord(progress.word)) === 'meaning')) continue;
      if (!fits(progress.last_task_type)) break;
      picked.push(progress);
      roundCards.push(getWord(progress.word));
    }
    // Words the last review named go first: attention is fresh, and a miss still has room to come back in this round.
    const weak = focusWords(state.extension?.memory, ['context']), first = (word: string) => { const at = weak.indexOf(word); return at < 0 ? weak.length : at; };
    picked.sort((a, b) => Number(weak.includes(b.word)) - Number(weak.includes(a.word)));
    const review = (progress: WordProgress, seen: boolean) => ({ ...queueItem(getWord(progress.word), vocabularyTask(progress.last_task_type), state, met), ...(seen ? { seen_today: true } : {}) });
    const reviews: LearningQueueItem[] = picked.map((progress) => review(progress, false));
    const { firstDay, known: knownBefore, spaced } = formRecall(state);
    // Other task types show the word itself, so they wait until its form has been recalled on a later day.
    const followUp = (task: VocabularyTask, allowed: (card: WordCard) => boolean = () => true) => {
      for (const word of [...generated].sort((a, b) => first(a) - first(b))) {
        if (!spaced.has(word) || inRound.has(word) || VOCABULARY_TASKS.find((kind) => !state.progress[targetId(word, kind)]) !== task || !allowed(getWord(word))) continue;
        if (task === 'collocation' && sentencesLeft <= 0) break;
        if (!fits(task)) break;
        if (task === 'collocation') sentencesLeft--;
        reviews.push(queueItem(getWord(word), task, state, met));
        inRound.add(word);
      }
    };
    followUp('form_to_meaning');
    // The limit is about words to learn. One that was already known took a few seconds and leaves room for another.
    const metToday = [...firstDay].filter(([word, day]) => day === today && !knownBefore.has(word) && asked(word)).length;
    const newLimit = (light || quietNow(state.extension?.profile.deadline, today)) && !extra ? 0 : Math.max(0, (state.extension ?? emptyExtension()).profile.newLimit + extra - metToday), size = state.extension?.placement?.words ?? 0;
    // What the learner asked for comes first, the latest wish before older ones, and before what was picked for today unless that is newer.
    const lesson = state.extension?.lesson?.day === today ? state.extension.lesson : undefined, chosen = new Map((lesson?.words ?? []).map((word, at) => [word, 1e6 - at * 1000]));
    const wished = new Map(state.batches.filter((batch) => batch.trigger_reason === ASKED_FOR || batch.trigger_reason === OWN_WORDS).flatMap((batch, at) => batch.words.map((word) => [word, (lesson?.planned_at && batch.created_at < lesson.planned_at ? 1e5 : 1e7) + at * 1e4] as const)));
    const wish = (card: WordCard) => Math.max(wished.get(card.word) ?? 0, chosen.get(card.word) ?? 0);
    const demonstrated = demonstratedWords(state), waiting = new Set(generated.filter((word) => !introduced.has(word)));
    // Any choice from this list is safe: a word that could be mistaken for another waits until that one is firm.
    const taken = [...roundCards, ...reviews.map((item) => item.card), ...met.filter((card) => !firm.has(card.word))], shortlist: WordCard[] = [];
    if (newLimit) for (const card of [...waiting].map(getWord).sort((a, b) => newWordScore(b, demonstrated, waiting, size) + wish(b) - newWordScore(a, demonstrated, waiting, size) - wish(a))) {
      if (shortlist.length >= newLimit + NEW_ALTERNATIVES) break;
      if (taken.some((other) => contrast(card, other))) continue;
      shortlist.push(card);
      taken.push(card);
    }
    let newSlots = 0;
    while (newSlots < Math.min(newLimit, shortlist.length) && fits('meaning_to_form', true)) newSlots++;
    if (!newSlots) shortlist.length = 0;
    // A sentence takes about as long as two or three recalls and nothing here can grade it, so sentences use the time left over.
    const apart = (card: WordCard) => !shortlist.some((other) => contrast(card, other));
    const sentences = oncePerWord(due.filter((progress) => sentence(progress) && !missed.includes(progress) && apart(getWord(progress.word))).sort((a, b) => first(a.word) - first(b.word))).filter(() => sentencesLeft > 0 && fits('collocation') && sentencesLeft-- > 0);
    reviews.push(...sentences.map((progress) => review(progress, false)));
    followUp('collocation', apart);
    reviews.push(...held.map((progress) => review(progress, true)));
    const fresh = shortlist.map((card) => ({ ...queueItem(card, 'meaning_to_form', state, met), ...(wished.has(card.word) ? { asked: true } : {}) }));
    const items = arrangeRound(reviews, fresh.slice(0, newSlots));
    const selected = new Set(items.map((item) => item.card.word));
    const available = generated.filter((word) => !introduced.has(word) && !selected.has(word)).length;
    return { generated_at: new Date().toISOString(), duration_minutes: minutes, theme: 'academic', items, new_candidates: fresh.slice(newSlots, newSlots + NEW_ALTERNATIVES), card_seconds: seconds,
      session_id: crypto.randomUUID(), due_total: others.length + missed.length + sentences.length, learning_objective: '回忆 → 对照反馈 → 间隔复习',
      ...(light ? { comeback: { away, due: waitingReviews, today: Math.min(waitingReviews, picked.length + held.length), days: Math.max(1, Math.ceil((waitingReviews - picked.length - held.length) / full)) } } : {}),
      next_trigger: items.length ? '完成本次任务后可刷新队列，练习其它技能。' : '今天的任务已完成，可阅读或等待下一次复习。',
      generation_state: { batches: structuredClone(state.batches), generated_words: generated,
        available_new_words: available, should_generate_next: available <= 3 && generated.length < WORDS.length,
        next_trigger: '内置 12 个词和阅读材料，关闭网络也能练习。' } };
  });
}
export async function reviewWord(word: string, rating: Rating, options: ReviewOptions = {}): Promise<ReviewResult> {
  const spelling = await spellingOf(word, options.task_type, options.recall_response);
  return localTransaction(true, (state) => {
    if (!['again', 'hard', 'good', 'easy'].includes(rating)) throw new Error('无效评分。');
    const card = getWord(word), task = vocabularyTask(options.task_type), id = targetId(word, task);
    if (!state.batches.some((batch) => batch.words.includes(word))) throw new Error('该词尚未进入学习词库。');
    if (options.expected_epoch !== undefined && options.expected_epoch !== (state.restoreEpoch ?? '')) throw new LocalStateConflictError('本机数据已恢复，请刷新队列。');
    const previous = state.progress[id];
    const expected = options.expected_reviews ?? previous?.reviews ?? 0;
    if (!Number.isInteger(expected) || expected !== (previous?.reviews ?? 0)) throw new LocalStateConflictError('这个任务已经保存，请刷新队列。');
    const response = responseText(options.recall_response);
    const correctness = judge(card, task, response, spelling);
    const history = reviewHistory(state, id);
    const attempt = makeAttempt(word, task, response, correctness, { ...options, phase: response ? 'retrieval' : 'study' });
    attempt.rating = rating;
    if (history.gap != null) attempt.gap_days = history.gap;
    const next = schedule(previous, { rating, correctness, hinted: Boolean(options.hints_used), slip: task === 'meaning_to_form' && correctness === 'partial', ...history });
    const progress = {
      word, stability: next.stability, difficulty: next.difficulty, due_at: next.due_at,
      reviews: (previous?.reviews ?? 0) + 1, lapses: next.lapses, last_rating: rating,
      recall_attempted: Boolean(response), recall_response: response ?? null, confidence: options.confidence ?? null,
      hints_used: options.hints_used ?? 0, last_task_type: task, scheduler_version: SCHEDULER_VERSION,
    };
    state.progress[id] = progress;
    state.attempts.push(attempt);
    return { progress, previous: previous ?? null, next_interval_days: next.days, evidence_id: attempt.id, correctness,
      evidence_quality: response ? 'objective_attempt' : options.confidence ? 'self_report' : 'none',
      next_task_type: 'collocation', reinforcement_task: '用 ' + word + ' 写一个和自己生活有关的新句子。' };
  });
}
/**
 * What a review would do before it is saved: the objective check of the typed
 * answer and the interval each rating leads to. Reads only; reviewWord stays the writer.
 */
export async function previewReview(word: string, options: { task_type?: TaskType; recall_response?: string; hints_used?: number } = {}): Promise<{ correctness: AttemptRecord['correctness']; intervals: Record<Rating, number> }> {
  const spelling = await spellingOf(word, options.task_type, options.recall_response);
  return localTransaction(false, (state) => {
    const card = getWord(word), task = vocabularyTask(options.task_type);
    const correctness = judge(card, task, responseText(options.recall_response), spelling);
    const id = targetId(word, task), history = reviewHistory(state, id);
    const days = (rating: Rating) => schedule(state.progress[id], { rating, correctness, hinted: Boolean(options.hints_used), slip: task === 'meaning_to_form' && correctness === 'partial', ...history }).days;
    return { correctness, intervals: { again: days('again'), hard: days('hard'), good: days('good'), easy: days('easy') } };
  });
}
/** Takes back the last rating of a word: the record goes and the schedule is as it was before. */
export function undoReview(result: Pick<ReviewResult, 'evidence_id' | 'previous'>): Promise<void> {
  return localTransaction(true, (state) => {
    const at = state.attempts.findIndex((attempt) => attempt.id === result.evidence_id), attempt = state.attempts[at];
    if (!attempt || state.attempts.slice(at + 1).some((later) => later.target_id === attempt.target_id && later.phase !== 'reconstruction')) throw new Error('这一次已经不能撤销了。');
    state.attempts.splice(at, 1);
    if (result.previous) state.progress[attempt.target_id] = structuredClone(result.previous); else delete state.progress[attempt.target_id];
  });
}
/** "I know this one": out of every later round, or back in. Earlier records stay as they are. */
export function markKnown(words: string[], on = true): Promise<void> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), known = { ...extension.known };
    for (const word of words) if (on) known[word] ??= new Date().toISOString(); else delete known[word];
    extension.known = known;
    state.extension = extension;
  });
}
export function recordAttempt(payload: AttemptInput): Promise<AttemptRecord> {
  return localTransaction(true, (state) => {
    const task = vocabularyTask(payload.task_type), card = getWord(payload.word);
    if (!state.batches.some((batch) => batch.words.includes(payload.word))) throw new Error('该词尚未进入学习词库。');
    const response = responseText(payload.response, true);
    const attempt = makeAttempt(card.word, task, response, scoreResponse(card, task, response!), payload);
    state.attempts.push(attempt);
    return attempt;
  });
}
export function getEvidence(): Promise<EvidenceSummary[]> {
  return localTransaction(false, (state) => {
    const groups = new Map<string, AttemptRecord[]>();
    for (const attempt of state.attempts) { const items = groups.get(attempt.target_id) ?? []; items.push(attempt); groups.set(attempt.target_id, items); }
    return [...groups].map(([id, attempts]) => ({ target_id: id, word: attempts[0].word, attempts: attempts.length,
      objective_attempts: attempts.filter((attempt) => !!attempt.response).length,
      correct_attempts: attempts.filter((attempt) => attempt.correctness === 'correct' && attempt.phase !== 'reconstruction' && attempt.hints_used === 0).length,
      delayed_checks_due: [1, 7, 30].map((days) => { const date = new Date(attempts[0].created_at); date.setDate(date.getDate() + days); return localDate(date); }),
      last_attempt_at: attempts.at(-1)?.created_at ?? null }));
  });
}
export async function getReadingPassages(): Promise<ReadingPassage[]> { return structuredClone(PASSAGES); }
export async function explainReadingSelection(id: string, selected: string, _question?: string): Promise<ReadingAnswer> {
  const { passage, quote } = selectedQuote(id, selected);
  const words = WORDS.filter((word) => quote.toLowerCase().includes(word.word));
  return { selected_text: quote,
    explanation_zh: words.length ? words.map((word) => word.word + '：' + word.meaning_zh).join('；') + '。请结合前后句理解。' : '先找主语和谓语，再结合前后句理解。',
    simpler_english: quote, useful_patterns: words.flatMap((word) => word.collocations).slice(0, 3),
    follow_up_task: '用自己的英语复述，再把一个表达用到自己的生活中。' + (passage.topic ? '主题：' + passage.topic : '') };
}
export function submitReadingRetelling(payload: { passage_id: string; selected_text: string; response: string }): Promise<AttemptRecord> {
  const { passage, quote } = selectedQuote(payload.passage_id, payload.selected_text);
  const response = responseText(payload.response, true);
  return localTransaction(true, (state) => {
    const attempt = makeAttempt(passage.id, 'reading_retelling', response, 'unknown', { phase: 'reading_retelling' });
    attempt.source_quote = quote;
    state.attempts.push(attempt);
    return attempt;
  });
}
export interface MistakeDraft { source: string; prompt: string; user_answer: string; expected_answer?: string; context?: string; /** Why it was wrong, as the model put it. */ note?: string; }
export function createMistake(payload: MistakeDraft): Promise<MistakeRecord> {
  return localTransaction(true, (state) => {
    if (!payload.prompt.trim() || !payload.user_answer.trim()) throw new Error('请填写题目和你的答案。');
    const same = state.mistakes.find((item) => item.user_answer === payload.user_answer && item.prompt === payload.prompt);
    if (same) return same;
    const date = new Date(); date.setDate(date.getDate() + 1);
    const { note, ...draft } = payload;
    const mistake: MistakeRecord = { ...draft, id: crypto.randomUUID(), created_at: new Date().toISOString(),
      expected_answer: payload.expected_answer ?? null, context: payload.context ?? null,
      error_type: 'learner_note', root_cause: note?.trim() || '原因待核对', correction: payload.expected_answer ?? '换一个语境重新表达。',
      micro_drills: ['遮住参考答案重做', '换语境写一个新句子', '隔天再次复述'], next_review: localDate(date) };
    state.mistakes.unshift(mistake); return mistake;
  });
}
export function getMistakes(): Promise<MistakeRecord[]> { return localTransaction(false, (state) => structuredClone(state.mistakes)); }
export function getWeeklyReview(): Promise<{ total: number; error_type_counts: Record<string, number>; focus: string; agent_summary: string; next_actions: string[] }> {
  return localTransaction(false, (state) => {
    const counts: Record<string, number> = {};
    const recent = state.mistakes.filter(m => Date.now() - Date.parse(m.created_at) >= 0 && Date.now() - Date.parse(m.created_at) < 7 * 86400000);
    for (const mistake of recent) counts[mistake.error_type] = (counts[mistake.error_type] ?? 0) + 1;
    return { total: recent.length, error_type_counts: counts, focus: recent.length ? '重做最近记录' : '暂无错题',
      agent_summary: '对照自己的原回答，先重做，再确认原因。', next_actions: ['遮住参考答案重做', '在新语境中表达'] };
  });
}
export async function exportLearningBackup(): Promise<string> {
  return JSON.stringify({ format: 'lexis.offline-backup.v1', created_at: new Date().toISOString(), state: await exportState() });
}
export function restoreLearningBackup(input: string): Promise<void> {
  if (new TextEncoder().encode(input).length > MAX_BACKUP_BYTES) return Promise.reject(new Error('备份文件过大。'));
  const envelope = JSON.parse(input) as { format?: string; state?: unknown };
  if (envelope.format !== 'lexis.offline-backup.v1') return Promise.reject(new Error('请选择本 App 导出的学习备份。'));
  const replacement = structuredClone(validateState(envelope.state));
  return replaceLocalState(replacement);
}
