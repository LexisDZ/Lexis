import { PASSAGES, VOCABULARY_TASKS, WORD_MAP, targetId, activateCatalog } from './local-content';
import { validateExtension, type LearningExtension } from './learning-extension';
import type { AttemptRecord, MistakeRecord, WordGenerationBatch, WordProgress } from './types';

export const LOCAL_DB = 'lexis-offline-v1';
export const LOCAL_STORE = 'learning';
export const LOCAL_KEY = 'state';
export const LOCAL_DB_VERSION = 2;
export const MAX_STATE_BYTES = 20 * 1024 * 1024;
export type LocalState = {
  schema: 1;
  batches: WordGenerationBatch[];
  progress: Record<string, WordProgress>;
  attempts: AttemptRecord[];
  mistakes: MistakeRecord[];
  restoreEpoch?: string;
  extension?: LearningExtension;
};

export class LocalDataError extends Error {}
export class LocalStateConflictError extends Error {}
export const emptyState = (): LocalState => ({ schema: 1, batches: [], progress: {}, attempts: [], mistakes: [] });

function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new LocalDataError('本机学习数据格式不受支持。原数据已保留，请先导出备份。');
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown, max = 12000): value is string { return typeof value === 'string' && value.length <= max; }
function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}
function date(value: unknown): boolean {
  if (!text(value, 10) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T12:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function timestamp(value: unknown): boolean { return text(value, 100) && Number.isFinite(Date.parse(value)); }
function optionalResponse(value: unknown): boolean { return value === null || text(value, 500); }
const ratings = new Set(['again', 'hard', 'good', 'easy']);
const outcomes = new Set(['unknown', 'correct', 'incorrect', 'partial']);

export function validateState(raw: unknown): LocalState {
  requireValue(record(raw) && raw.schema === 1 && Array.isArray(raw.batches) && record(raw.progress) && Array.isArray(raw.attempts) && Array.isArray(raw.mistakes));
  requireValue(raw.restoreEpoch === undefined || text(raw.restoreEpoch, 100));
  if (raw.extension !== undefined) validateExtension(raw.extension);
  activateCatalog(raw.extension ? (raw.extension as LearningExtension).catalog : []);
  requireValue(raw.batches.length <= WORD_MAP.size && raw.attempts.length <= 100000 && raw.mistakes.length <= 10000);
  const batchIds = new Set<string>();
  const supplied = new Set<string>();
  for (const batch of raw.batches) {
    requireValue(record(batch) && text(batch.id, 100) && !batchIds.has(batch.id) && timestamp(batch.created_at) && text(batch.theme, 300) && text(batch.trigger_reason) && integer(batch.target_size, 1, WORD_MAP.size) && Array.isArray(batch.words) && batch.words.length <= batch.target_size && typeof batch.exhausted === 'boolean');
    batchIds.add(batch.id);
    for (const word of batch.words) { requireValue(text(word, 200) && WORD_MAP.has(word) && !supplied.has(word)); supplied.add(word); }
  }
  for (const [id, progress] of Object.entries(raw.progress)) {
    requireValue(record(progress) && text(progress.word, 200) && WORD_MAP.has(progress.word) && supplied.has(progress.word) && VOCABULARY_TASKS.includes(progress.last_task_type as never) && id === targetId(progress.word, progress.last_task_type as never));
    requireValue(typeof progress.stability === 'number' && Number.isFinite(progress.stability) && progress.stability >= 0 && typeof progress.difficulty === 'number' && Number.isFinite(progress.difficulty) && progress.difficulty >= 1 && progress.difficulty <= 10 && date(progress.due_at) && integer(progress.reviews) && integer(progress.lapses) && ratings.has(progress.last_rating as string) && typeof progress.recall_attempted === 'boolean' && optionalResponse(progress.recall_response) && (progress.confidence === null || integer(progress.confidence, 1, 5)) && integer(progress.hints_used, 0, 20) && text(progress.scheduler_version, 100));
  }
  const attemptIds = new Set<string>();
  for (const attempt of raw.attempts) {
    requireValue(record(attempt) && text(attempt.id, 100) && !attemptIds.has(attempt.id) && text(attempt.word, 200) && (attempt.task_type === 'reading_retelling' ? PASSAGES.some((passage) => passage.id === attempt.word) : WORD_MAP.has(attempt.word) && VOCABULARY_TASKS.includes(attempt.task_type as never)) && attempt.target_id === targetId(attempt.word, attempt.task_type as never));
    requireValue(optionalResponse(attempt.response) && outcomes.has(attempt.correctness as string) && (attempt.confidence === null || integer(attempt.confidence, 1, 5)) && integer(attempt.hints_used, 0, 20) && (attempt.latency_ms === null || integer(attempt.latency_ms, 0, 86400000)) && timestamp(attempt.created_at) && text(attempt.scheduler_version, 100));
    requireValue((attempt.rating === undefined || ratings.has(attempt.rating as string)) && (attempt.gap_days === undefined || integer(attempt.gap_days)));
    requireValue(attempt.phase === undefined || ['retrieval','study','reconstruction','reading_retelling'].includes(attempt.phase as string));
    requireValue(attempt.source_quote === undefined || text(attempt.source_quote) && PASSAGES.some((passage) => passage.id === attempt.word && passage.paragraphs.some((paragraph) => paragraph.includes(attempt.source_quote as string))));
    attemptIds.add(attempt.id);
  }
  const mistakeIds = new Set<string>();
  for (const mistake of raw.mistakes) {
    requireValue(record(mistake) && text(mistake.id, 100) && !mistakeIds.has(mistake.id) && timestamp(mistake.created_at) && date(mistake.next_review));
    for (const field of ['source', 'prompt', 'user_answer', 'error_type', 'root_cause', 'correction']) requireValue(text(mistake[field]));
    requireValue((mistake.expected_answer === null || text(mistake.expected_answer)) && (mistake.context === null || text(mistake.context)) && Array.isArray(mistake.micro_drills) && mistake.micro_drills.every((drill) => text(drill, 2000)));
    mistakeIds.add(mistake.id);
  }
  requireValue(new TextEncoder().encode(JSON.stringify(raw)).length <= MAX_STATE_BYTES);
  return raw as unknown as LocalState;
}

// The whole state is one large record, which Chromium keeps in a file of its own. With the
// default durability a power cut can leave that file empty after "saved" was shown.
const DURABLE: IDBTransactionOptions = { durability: 'strict' };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new LocalDataError('本机存储不可用，请开启系统 WebView 后重试。')); return; }
    const request = indexedDB.open(LOCAL_DB, LOCAL_DB_VERSION);
    let expired = false;
    const timer = setTimeout(() => { expired = true; reject(new LocalDataError('本机数据暂时被另一页面占用，请关闭旧页面后重试。')); }, 10000);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(LOCAL_STORE)) request.result.createObjectStore(LOCAL_STORE);
      if (!request.result.objectStoreNames.contains('events')) {
        const journal = request.result.createObjectStore('events', { keyPath: 'id' });
        const old = request.transaction!.objectStore(LOCAL_STORE).get(LOCAL_KEY);
        old.onsuccess = () => {
          try { const state = validateState(old.result ?? emptyState());
            for (const attempt of state.attempts) journal.put({ id: attempt.id, type: 'attempt', value: attempt });
            for (const event of state.extension?.events ?? []) journal.put({ id: event.id, type: 'practice', value: event });
          } catch { /* Preserve corrupt old data for explicit recovery. */ }
        };
      }
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (expired) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => { clearTimeout(timer); reject(new LocalDataError('无法打开本机学习数据：' + (request.error?.message ?? '存储失败'))); };
  });
}

// Callbacks are synchronous. The read, revision check, Attempt and projection
// write share one IndexedDB transaction, including across browser documents.
export async function localTransaction<T>(write: boolean, fn: (state: LocalState) => T): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction(write ? [LOCAL_STORE, 'events'] : [LOCAL_STORE], write ? 'readwrite' : 'readonly', write ? DURABLE : undefined); }
    catch (error) { db.close(); reject(error); return; }
    const store = tx.objectStore(LOCAL_STORE);
    const request = store.get(LOCAL_KEY);
    let result: T;
    let failure: unknown;
    request.onerror = () => { failure = new LocalDataError('本机学习记录无法读取，可能在写入时断电。请到“我的 → 数据备份”用学习备份恢复。'); };
    request.onsuccess = () => {
      try {
        const state = validateState(request.result === undefined ? emptyState() : request.result);
        const previousAttemptIds = new Set(state.attempts.map(a => a.id));
        const previousPracticeIds = new Set(state.extension?.events.map(a => a.id) ?? []);
        result = fn(state);
        if (result && typeof (result as { then?: unknown }).then === 'function') throw new Error('本地事务不能等待异步操作。');
        if (write) {
          store.put(validateState(state), LOCAL_KEY);
          const events = tx.objectStore('events');
          for (const attempt of state.attempts) if (!previousAttemptIds.has(attempt.id)) events.add({ id: attempt.id, type: 'attempt', value: attempt });
          for (const event of state.extension?.events ?? []) if (!previousPracticeIds.has(event.id)) events.add({ id: event.id, type: 'practice', value: event });
          // A rating taken back leaves the journal in the same transaction.
          const kept = new Set(state.attempts.map((attempt) => attempt.id));
          for (const id of previousAttemptIds) if (!kept.has(id)) events.delete(id);
        }
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => { db.close(); resolve(result!); };
    tx.onabort = () => { db.close(); reject(failure ?? new LocalDataError('本机数据保存失败，操作没有写入。')); };
    tx.onerror = () => { failure ??= new LocalDataError('本机数据保存失败：' + (tx.error?.message ?? '存储失败')); };
  });
}

export function readLocalState(): Promise<LocalState> { return localTransaction(false, (state) => structuredClone(state)); }

// Explicit replacement is also usable after a corrupt projection: validate the
// incoming snapshot first, then atomically replace both projection and journal.
export async function replaceLocalState(incoming: LocalState): Promise<void> {
  const state = structuredClone(validateState(incoming)); state.restoreEpoch = crypto.randomUUID();
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([LOCAL_STORE, 'events'], 'readwrite', DURABLE);
    tx.objectStore(LOCAL_STORE).put(state, LOCAL_KEY);
    const events = tx.objectStore('events'); events.clear();
    for (const attempt of state.attempts) events.add({ id: attempt.id, type: 'attempt', value: attempt });
    for (const event of state.extension?.events ?? []) events.add({ id: event.id, type: 'practice', value: event });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(new LocalDataError('恢复未完成，原记录保留。')); };
  });
}
