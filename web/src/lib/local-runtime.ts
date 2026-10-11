import { getWord, localDate, PASSAGES, scoreResponse, selectedQuote, targetId, VOCABULARY_TASKS, WORDS, type VocabularyTask } from './local-content';
import { localTransaction, LocalStateConflictError, MAX_STATE_BYTES, readLocalState, validateState, type LocalState } from './local-store';
import { schedule, SCHEDULER_VERSION } from './local-scheduler';
import { replaceLocalState } from './local-store';
import type { AgentPlan, AttemptRecord, EvidenceSummary, LearningQueue, LearningQueueItem, MistakeRecord, Rating, ReadingAnswer, ReadingPassage, ReviewResult, TaskType, WordCard } from './types';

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
function newWordScore(card: WordCard, introduced: Set<string>): number {
  const ready = card.prerequisites.length ? card.prerequisites.filter((word) => introduced.has(word)).length / card.prerequisites.length : 1;
  const cefr = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(card.cefr) + 1 || 3;
  const sourced = card.quality_status === 'reviewed' || card.quality_status === 'approved';
  return ready * 3 + (sourced ? 0.25 : 0) + (sourced && card.frequency_rank > 0 ? 450 / card.frequency_rank - cefr * 0.08 : 0);
}
function demonstratedWords(state: LocalState): Set<string> {
  return new Set(state.attempts.filter(a => a.correctness === 'correct' && a.hints_used === 0 && a.phase !== 'reconstruction' && a.task_type === 'meaning_to_form').map(a => a.word));
}
function supply(state: LocalState): void {
  const generated = new Set(state.batches.flatMap((batch) => batch.words));
  const introduced = new Set(Object.values(state.progress).map((progress) => progress.word));
  if (state.batches.length && [...generated].filter((word) => !introduced.has(word)).length > 3) return;
  const words = WORDS.filter((word) => !generated.has(word.word))
    .sort((a, b) => newWordScore(b, demonstratedWords(state)) - newWordScore(a, demonstratedWords(state)))
    .slice(0, state.batches.length ? 6 : 8).map((word) => word.word);
  if (!words.length) return;
  state.batches.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), theme: 'academic', target_size: words.length, trigger_reason: '内置词库补充', words, exhausted: words.length < 6 });
}
function queueItem(card: WordCard, task: VocabularyTask, state: LocalState): LearningQueueItem {
  const previous = state.progress[targetId(card.word, task)];
  const objectives: Record<VocabularyTask, string> = {
    meaning_to_form: '根据意义和句子语境回忆正确词形。',
    form_to_meaning: '看到词形后回忆含义。',
    collocation: '用目标词写一句符合自己表达意图的新句子。',
  };
  return { card: structuredClone(card), task_type: task, status: previous ? 'review' : 'new',
    expected_reviews: previous?.reviews ?? 0, expected_epoch: state.restoreEpoch ?? '',
    priority: previous ? 10 + previous.lapses - previous.stability : 1,
    reason: previous ? '到期复习优先；同日优先练习曾遗忘的目标。' : '优先已无提示回忆过先修词的目标；仅有审核来源时参考词频与等级。同分沿用词书顺序。',
    relation_to_previous: null, learning_objective: objectives[task] };
}
export function getLearningQueue(minutes: number): Promise<LearningQueue> {
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 90) return Promise.reject(new Error('学习时间应为 10–90 分钟。'));
  return localTransaction(true, (state) => {
    supply(state);
    const limit = Math.max(4, Math.min(14, Math.floor(minutes / 3)));
    const generated = state.batches.flatMap((batch) => batch.words);
    const introduced = new Set(Object.values(state.progress).map((progress) => progress.word));
    const items: LearningQueueItem[] = Object.values(state.progress)
      .filter((progress) => progress.due_at <= localDate())
      .sort((a, b) => a.due_at.localeCompare(b.due_at) || b.lapses - a.lapses)
      .slice(0, limit).map((progress) => queueItem(getWord(progress.word), vocabularyTask(progress.last_task_type), state));
    const queued = new Set(items.map((item) => targetId(item.card.word, item.task_type)));
    for (const word of generated) {
      if (!introduced.has(word)) continue;
      for (const task of VOCABULARY_TASKS) {
        if (items.length >= limit) break;
        const id = targetId(word, task);
        if (!state.progress[id] && !queued.has(id)) { items.push(queueItem(getWord(word), task, state)); queued.add(id); }
      }
    }
    const candidates = generated.filter((word) => !introduced.has(word)).map(getWord)
      .sort((a, b) => newWordScore(b, demonstratedWords(state)) - newWordScore(a, demonstratedWords(state)));
    const todayNew = new Set(state.attempts.filter(a => a.phase !== 'reconstruction' && a.task_type === 'meaning_to_form' && localDate(new Date(a.created_at)) === localDate()).map(a => a.word));
    const newBudget = Math.max(0, (state.extension?.profile.newLimit ?? 30) - todayNew.size);
    let newAdded = 0;
    for (const word of candidates) {
      if (items.length >= limit || newAdded >= newBudget) break;
      items.push(queueItem(word, 'meaning_to_form', state));
      newAdded++;
    }
    const selected = new Set(items.map((item) => item.card.word));
    const available = generated.filter((word) => !introduced.has(word) && !selected.has(word)).length;
    return { generated_at: new Date().toISOString(), duration_minutes: minutes, theme: 'academic', items,
      session_id: crypto.randomUUID(), learning_objective: '回忆 → 对照反馈 → 新句重建 → 间隔复习',
      next_trigger: items.length ? '完成本次任务后可刷新队列，练习其它技能。' : '今天的任务已完成，可阅读或等待下一次复习。',
      generation_state: { batches: structuredClone(state.batches), generated_words: generated,
        available_new_words: available, should_generate_next: available <= 3 && generated.length < WORDS.length,
        next_trigger: '内置 12 个词和阅读材料，关闭网络也能练习。' } };
  });
}
export function reviewWord(word: string, rating: Rating, options: ReviewOptions = {}): Promise<ReviewResult> {
  return localTransaction(true, (state) => {
    if (!['again', 'hard', 'good', 'easy'].includes(rating)) throw new Error('无效评分。');
    const card = getWord(word), task = vocabularyTask(options.task_type), id = targetId(word, task);
    if (!state.batches.some((batch) => batch.words.includes(word))) throw new Error('该词尚未进入学习词库。');
    if (options.expected_epoch !== undefined && options.expected_epoch !== (state.restoreEpoch ?? '')) throw new LocalStateConflictError('本机数据已恢复，请刷新队列。');
    const previous = state.progress[id];
    const expected = options.expected_reviews ?? previous?.reviews ?? 0;
    if (!Number.isInteger(expected) || expected !== (previous?.reviews ?? 0)) throw new LocalStateConflictError('这个任务已经保存，请刷新队列。');
    const response = responseText(options.recall_response);
    const correctness = scoreResponse(card, task, response ?? '');
    const attempt = makeAttempt(word, task, response, correctness, { ...options, phase: response ? 'retrieval' : 'study' });
    const next = schedule(previous, rating, options.hints_used && correctness === 'correct' ? 'partial' : correctness);
    const progress = {
      word, stability: next.stability, difficulty: next.difficulty, due_at: next.due_at,
      reviews: (previous?.reviews ?? 0) + 1, lapses: next.lapses, last_rating: rating,
      recall_attempted: Boolean(response), recall_response: response ?? null, confidence: options.confidence ?? null,
      hints_used: options.hints_used ?? 0, last_task_type: task, scheduler_version: SCHEDULER_VERSION,
    };
    state.progress[id] = progress;
    state.attempts.push(attempt);
    return { progress, next_interval_days: next.days, evidence_id: attempt.id, correctness,
      evidence_quality: response ? 'objective_attempt' : options.confidence ? 'self_report' : 'none',
      next_task_type: 'collocation', reinforcement_task: '用 ' + word + ' 写一个和自己生活有关的新句子。' };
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
export function createMistake(payload: { source: string; prompt: string; user_answer: string; expected_answer?: string; context?: string }): Promise<MistakeRecord> {
  return localTransaction(true, (state) => {
    if (!payload.prompt.trim() || !payload.user_answer.trim()) throw new Error('请填写题目和你的答案。');
    const date = new Date(); date.setDate(date.getDate() + 1);
    const mistake: MistakeRecord = { ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString(),
      expected_answer: payload.expected_answer ?? null, context: payload.context ?? null,
      error_type: 'learner_note', root_cause: '原因待核对', correction: payload.expected_answer ?? '换一个语境重新表达。',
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
export async function getAgentPlan(): Promise<AgentPlan> {
  return { roles: [{ name: '离线学习', responsibility: '队列、练习和学习记录全部保存在本机。', memory_scope: ['词汇', '复述', '错题'], output: '下次练习' }],
    workflow: ['尝试回忆', '对照参考', '新句重建', '间隔复习'], vector_memory_policy: ['当前版本不自动生成新词或上传学习记录。'] };
}
export async function exportLearningBackup(): Promise<string> {
  return JSON.stringify({ format: 'lexis.offline-backup.v1', created_at: new Date().toISOString(), state: await readLocalState() }, null, 2);
}
export function restoreLearningBackup(input: string): Promise<void> {
  if (new TextEncoder().encode(input).length > MAX_STATE_BYTES) return Promise.reject(new Error('备份文件过大。'));
  const envelope = JSON.parse(input) as { format?: string; state?: unknown };
  if (envelope.format !== 'lexis.offline-backup.v1') return Promise.reject(new Error('请选择本 App 导出的学习备份。'));
  const replacement = structuredClone(validateState(envelope.state));
  return replaceLocalState(replacement);
}
