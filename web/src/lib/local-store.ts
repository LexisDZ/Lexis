/**
 * Everything the learner did, in IndexedDB. Attempts, exercises, words, AI answers and recordings are records of their
 * own, so a rating writes a few hundred bytes however long the history is. Older records are sealed in blocks, because
 * reading thousands of small ones is what makes a start slow. The checked state stays in memory, frozen: a transaction
 * works on a copy of the lists, and what is still the same object afterwards is not written again.
 */
import { PASSAGES, VOCABULARY_TASKS, WORD_MAP, targetId, activateCatalog, isActive } from './local-content';
import { validateCard, validateEvent, validateExtension, validateReading, validateTutor, type CatalogEntry, type LearningExtension, type PracticeEvent, type ReadingMaterial, type TutorRecord } from './learning-extension';
import type { AttemptRecord, MistakeRecord, WordGenerationBatch, WordProgress } from './types';

export const LOCAL_DB = 'lexis-offline-v1';
export const LOCAL_STORE = 'learning';
/** Where version 1 and 2 kept everything in one record. Still there only when it could not be read. */
export const LOCAL_KEY = 'state';
export const LOCAL_DB_VERSION = 3;
/** The most a backup file may hold. Releases before 0.8.0 accept 20 MiB. */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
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

/** Returns every word in learning. A word belongs to one batch only. */
function validateBatches(batches: unknown[]): Set<string> {
  const ids = new Set<string>(), supplied = new Set<string>();
  requireValue(batches.length <= WORD_MAP.size);
  for (const batch of batches) {
    requireValue(record(batch) && text(batch.id, 100) && !ids.has(batch.id) && timestamp(batch.created_at) && text(batch.theme, 300) && text(batch.trigger_reason) && integer(batch.target_size, 1, WORD_MAP.size) && Array.isArray(batch.words) && batch.words.length <= batch.target_size && typeof batch.exhausted === 'boolean');
    ids.add(batch.id);
    for (const word of batch.words) { requireValue(text(word, 200) && WORD_MAP.has(word) && !supplied.has(word)); supplied.add(word); }
  }
  return supplied;
}
function validateProgress(id: string, progress: unknown, supplied: Set<string>): void {
  requireValue(record(progress) && text(progress.word, 200) && WORD_MAP.has(progress.word) && supplied.has(progress.word) && VOCABULARY_TASKS.includes(progress.last_task_type as never) && id === targetId(progress.word, progress.last_task_type as never));
  requireValue(typeof progress.stability === 'number' && Number.isFinite(progress.stability) && progress.stability >= 0 && typeof progress.difficulty === 'number' && Number.isFinite(progress.difficulty) && progress.difficulty >= 1 && progress.difficulty <= 10 && date(progress.due_at) && integer(progress.reviews) && integer(progress.lapses) && ratings.has(progress.last_rating as string) && typeof progress.recall_attempted === 'boolean' && optionalResponse(progress.recall_response) && (progress.confidence === null || integer(progress.confidence, 1, 5)) && integer(progress.hints_used, 0, 20) && text(progress.scheduler_version, 100));
}
function validateAttempt(attempt: unknown): void {
  requireValue(record(attempt) && text(attempt.id, 100) && text(attempt.word, 200) && (attempt.task_type === 'reading_retelling' ? PASSAGES.some((passage) => passage.id === attempt.word) : WORD_MAP.has(attempt.word) && VOCABULARY_TASKS.includes(attempt.task_type as never)) && attempt.target_id === targetId(attempt.word, attempt.task_type as never));
  requireValue(optionalResponse(attempt.response) && outcomes.has(attempt.correctness as string) && (attempt.confidence === null || integer(attempt.confidence, 1, 5)) && integer(attempt.hints_used, 0, 20) && (attempt.latency_ms === null || integer(attempt.latency_ms, 0, 86400000)) && timestamp(attempt.created_at) && text(attempt.scheduler_version, 100));
  requireValue((attempt.rating === undefined || ratings.has(attempt.rating as string)) && (attempt.gap_days === undefined || integer(attempt.gap_days)));
  requireValue(attempt.phase === undefined || ['retrieval', 'study', 'reconstruction', 'reading_retelling'].includes(attempt.phase as string));
  requireValue(attempt.source_quote === undefined || text(attempt.source_quote) && PASSAGES.some((passage) => passage.id === attempt.word && passage.paragraphs.some((paragraph) => paragraph.includes(attempt.source_quote as string))));
}
function validateMistake(mistake: unknown): void {
  requireValue(record(mistake) && text(mistake.id, 100) && timestamp(mistake.created_at) && date(mistake.next_review));
  for (const field of ['source', 'prompt', 'user_answer', 'error_type', 'root_cause', 'correction']) requireValue(text(mistake[field]));
  requireValue((mistake.expected_answer === null || text(mistake.expected_answer)) && (mistake.context === null || text(mistake.context)) && Array.isArray(mistake.micro_drills) && mistake.micro_drills.every((drill) => text(drill, 2000)));
}
const unique = (list: Array<{ id: string }>) => requireValue(new Set(list.map((item) => item.id)).size === list.length);
const MOST_ATTEMPTS = 1_000_000, MOST_MISTAKES = 100_000;

/** The whole state at once: a backup, or what a first start reads. */
export function validateState(raw: unknown): LocalState {
  requireValue(record(raw) && raw.schema === 1 && Array.isArray(raw.batches) && record(raw.progress) && Array.isArray(raw.attempts) && Array.isArray(raw.mistakes));
  requireValue(raw.restoreEpoch === undefined || text(raw.restoreEpoch, 100));
  if (raw.extension !== undefined) validateExtension(raw.extension);
  activateCatalog(raw.extension ? (raw.extension as LearningExtension).catalog : []);
  requireValue(raw.attempts.length <= MOST_ATTEMPTS && raw.mistakes.length <= MOST_MISTAKES);
  const supplied = validateBatches(raw.batches);
  for (const [id, progress] of Object.entries(raw.progress)) validateProgress(id, progress, supplied);
  raw.attempts.forEach(validateAttempt);
  unique(raw.attempts);
  raw.mistakes.forEach(validateMistake);
  unique(raw.mistakes);
  return raw as unknown as LocalState;
}

// ---- Records -------------------------------------------------------------------------------------------------

/** Lists kept one record per entry. `n` holds the order, which the ids do not. */
const LISTS = ['attempts', 'events', 'catalog', 'readings', 'tutor', 'mistakes'] as const;
type ListName = typeof LISTS[number];
type Item = AttemptRecord | PracticeEvent | CatalogEntry | ReadingMaterial | TutorRecord | MistakeRecord;
/** Attempts and exercises share the journal, as they always have. */
const STORE_OF: Record<ListName, string> = { attempts: 'events', events: 'events', catalog: 'catalog', readings: 'readings', tutor: 'tutor', mistakes: 'mistakes' };
const STORES = [LOCAL_STORE, 'events', 'catalog', 'readings', 'tutor', 'mistakes', 'progress', 'audio'];
const idOf = (item: Item) => 'id' in item ? item.id : item.word;
/** A list with this many records of their own has its oldest ones sealed, `BLOCK` to a record. A change inside a block writes that block again. */
const LOOSE = 1200, BLOCK = 400;
const SEALED: ReadonlySet<ListName> = new Set(['attempts', 'events', 'tutor', 'catalog']);
/** Kept whole beside the lists; each is written only when it changed. */
const PARTS = ['batches', 'hooks', 'known', 'chat', 'icons'] as const;

interface Recording { id: string; size: number; }
interface Loaded { revision: string; state: LocalState; order: Record<ListName, Map<string, number>>; /** The block a sealed record is in, by its id. */ home: Record<ListName, Map<string, string>>; core: string; recordings: Recording[]; }
const NO_WORDS: CatalogEntry[] = [];
/** The words of this state, whatever was looked at in between: a previewed backup, a refused restore, a write that failed. */
function useWords(state: LocalState | undefined): void {
  const catalog = state?.extension?.catalog ?? NO_WORDS;
  if (!isActive(catalog)) activateCatalog(catalog);
}
const lists = (state: LocalState): Record<ListName, Item[]> => ({ attempts: state.attempts, mistakes: state.mistakes, events: state.extension?.events ?? [], catalog: state.extension?.catalog ?? [], readings: state.extension?.readings ?? [], tutor: state.extension?.tutor ?? [] });
const parts = (state: LocalState): Record<typeof PARTS[number], unknown> => ({ batches: state.batches, hooks: state.extension?.hooks, known: state.extension?.known, chat: state.extension?.chat, icons: state.extension?.icons });
/** What is left: the plan, today's lesson, the notes about the learner. A few kilobytes, compared and written as text. */
function coreOf(state: LocalState): string {
  const { extension } = state;
  if (!extension) return JSON.stringify({ schema: 1, restoreEpoch: state.restoreEpoch });
  const { catalog: _c, events: _e, readings, tutor, hooks: _h, known: _k, chat: _t, icons: _i, ...small } = extension;
  return JSON.stringify({ schema: 1, restoreEpoch: state.restoreEpoch, extension: small, has: [readings && 'readings', tutor && 'tutor'].filter(Boolean) });
}
function freeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const entry of Object.values(value)) freeze(entry);
  return Object.freeze(value);
}
/** Lists are copied, their entries are not: an entry is replaced, never changed in place (it is frozen, so a slip shows at once). */
function draftOf(state: LocalState): LocalState {
  const { extension: e } = state;
  return { ...state, batches: [...state.batches], progress: { ...state.progress }, attempts: [...state.attempts], mistakes: [...state.mistakes], ...(e ? { extension: {
    ...e, profile: structuredClone(e.profile), catalog: [...e.catalog], events: [...e.events], hooks: { ...e.hooks },
    ...(e.readings ? { readings: [...e.readings] } : {}), ...(e.tutor ? { tutor: [...e.tutor] } : {}), ...(e.memory ? { memory: structuredClone(e.memory) } : {}), ...(e.packs ? { packs: [...e.packs] } : {}),
    ...(e.known ? { known: { ...e.known } } : {}), ...(e.placement ? { placement: { ...e.placement } } : {}), ...(e.lesson ? { lesson: structuredClone(e.lesson) } : {}), ...(e.chat ? { chat: [...e.chat] } : {}), ...(e.icons ? { icons: { ...e.icons } } : {}),
  } } : {}) };
}
function sameEntries(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = Object.entries(a), right = b as Record<string, unknown>;
  return left.length === Object.keys(b).length && left.every(([key, value]) => right[key] === value);
}
/**
 * Numbers that keep the order of `ids`. Entries that stayed in order keep theirs, so adding one at either end writes
 * one record; only a real reshuffle renumbers.
 */
function placeAll(ids: string[], old: Map<string, number>): Map<string, number> {
  const kept = ids.map((id) => old.get(id));
  let last = -Infinity;
  if (kept.some((n) => { if (n === undefined) return false; const back = n <= last; last = n; return back; })) return new Map(ids.map((id, at) => [id, at]));
  const next = new Map<string, number>();
  for (let at = 0; at < ids.length;) {
    if (kept[at] !== undefined) { next.set(ids[at], kept[at]!); at++; continue; }
    let end = at;
    while (end < ids.length && kept[end] === undefined) end++;
    const count = end - at, before = at ? next.get(ids[at - 1])! : null, after = end < ids.length ? kept[end]! : null;
    for (let step = 0; step < count; step++) next.set(ids[at + step], before === null ? (after ?? count) - count + step : after === null ? before + 1 + step : before + (after - before) * (step + 1) / (count + 1));
    at = end;
  }
  return next;
}

/** Recordings are large and rarely heard again: the latest ones stay, the exercise itself always does. */
export const MOST_RECORDINGS = 60;
const RECORDING_BYTES = 30 * 1024 * 1024;

/**
 * Writes the difference between two states into an open transaction and returns the new one. Only what is new or
 * replaced is checked again. With `everything` the stores were emptied first.
 */
function write(tx: IDBTransaction, before: Loaded | null, next: LocalState): Loaded {
  const was = before ? lists(before.state) : null, order = {} as Loaded['order'], homes = {} as Loaded['home'], oldParts = before ? parts(before.state) : null;
  let recordings = before?.recordings ?? [];
  const audio = tx.objectStore('audio'), extension = next.extension;
  if (extension?.events.some((event) => event.audio_data)) {
    // The sound goes into a store of its own; the record says that it is there.
    extension.events = extension.events.map((event) => {
      if (!event.audio_data) return event;
      validateEvent(event);
      const { audio_data, ...rest } = event;
      audio.put(audio_data, event.id);
      recordings = [...recordings.filter((item) => item.id !== event.id), { id: event.id, size: audio_data.length }];
      return { ...rest, audio: 'stored' as const };
    });
  }
  const gone = new Set<string>(), stillThere = new Set(extension?.events.map((event) => event.id));
  let bytes = 0;
  // The latest ones stay, by when they were made: a merge brings old recordings in after the new ones.
  if (recordings !== before?.recordings) { const made = new Map(extension?.events.map((event) => [event.id, event.created_at])); recordings = [...recordings].sort((a, b) => (made.get(a.id) ?? '').localeCompare(made.get(b.id) ?? '')); }
  for (const [back, item] of [...recordings].reverse().entries()) { bytes += item.size; if (back >= MOST_RECORDINGS || bytes > RECORDING_BYTES || !stillThere.has(item.id)) gone.add(item.id); }
  if (gone.size) {
    recordings = recordings.filter((item) => !gone.has(item.id));
    for (const id of gone) audio.delete(id);
    extension!.events = extension!.events.map((event) => { if (!gone.has(event.id)) return event; const { audio: _gone, ...rest } = event; return rest; });
  }

  // The same words keep their list, so that whose words are in use can be told at a glance.
  if (extension && before?.state.extension && sameEntries(before.state.extension.catalog, extension.catalog)) extension.catalog = before.state.extension.catalog;
  const now = lists(next), catalogChanged = !was || !sameEntries(was.catalog, now.catalog);
  if (extension) validateExtension({ ...extension, catalog: [], events: [], readings: undefined, tutor: undefined });
  useWords(next);
  const supplied = catalogChanged || !sameEntries(oldParts?.batches, next.batches) || !sameEntries(before?.state.progress, next.progress) ? validateBatches(next.batches) : new Set<string>();
  requireValue(next.restoreEpoch === undefined || text(next.restoreEpoch, 100));
  requireValue(now.attempts.length <= MOST_ATTEMPTS && now.mistakes.length <= MOST_MISTAKES);
  const CHECK: Record<ListName, (item: never) => void> = { attempts: validateAttempt, events: validateEvent, catalog: validateCard, readings: validateReading, tutor: validateTutor, mistakes: validateMistake };
  for (const name of LISTS) {
    const store = tx.objectStore(STORE_OF[name]), old = before?.order[name] ?? new Map<string, number>(), had = new Set<Item>(was?.[name] ?? []), ids = now[name].map(idOf);
    requireValue(new Set(ids).size === ids.length);
    const places = was && sameEntries(was[name], now[name]) ? old : placeAll(ids, old);
    order[name] = places;
    let home = before?.home[name] ?? new Map<string, string>();
    homes[name] = home;
    if (places === old) continue;
    const type = STORE_OF[name] === 'events' ? { type: name === 'attempts' ? 'attempt' : 'practice' } : {}, rewrite = new Set<string>();
    const removed = [...old.keys()].filter((id) => !places.has(id));
    if (ids.length - home.size + removed.filter((id) => home.has(id)).length > LOOSE && SEALED.has(name)) {
      home = new Map(home);
      const loose = ids.filter((id) => !home.has(id));
      while (loose.length > LOOSE - BLOCK) {
        const block = `#${name}:${crypto.randomUUID()}`;
        rewrite.add(block);
        for (const id of loose.splice(0, BLOCK)) { home.set(id, block); if (old.has(id)) store.delete(id); }
      }
    }
    for (const item of now[name]) {
      const id = idOf(item), fresh = !had.has(item), block = home.get(id);
      if (fresh) CHECK[name](item as never);
      if (!fresh && old.get(id) === places.get(id)) continue;
      if (block) rewrite.add(block); else store.put({ id, n: places.get(id), ...type, value: item });
    }
    if (removed.length) home = new Map(home);
    for (const id of removed) { const block = home.get(id); if (block) { rewrite.add(block); home.delete(id); } else store.delete(id); }
    homes[name] = home;
    if (rewrite.size) {
      const rows = new Map([...rewrite].map((block) => [block, [] as Array<[number, Item]>]));
      for (const item of now[name]) { const id = idOf(item); rows.get(home.get(id) ?? '')?.push([places.get(id)!, item]); }
      for (const [block, list] of rows) if (list.length) store.put({ id: block, ...type, sealed: JSON.stringify(list) }); else store.delete(block);
    }
  }
  const progress = tx.objectStore('progress');
  for (const [id, value] of Object.entries(next.progress)) if (before?.state.progress[id] !== value) { validateProgress(id, value, supplied); progress.put(value, id); }
  if (before) for (const id of Object.keys(before.state.progress)) if (!Object.hasOwn(next.progress, id)) progress.delete(id);

  const small = tx.objectStore(LOCAL_STORE), nowParts = parts(next), core = coreOf(next), revision = crypto.randomUUID();
  for (const name of PARTS) if (!sameEntries(oldParts?.[name], nowParts[name])) { if (nowParts[name] === undefined) small.delete(name); else small.put(nowParts[name], name); }
  if (core !== before?.core) small.put(core, 'core');
  if (recordings !== before?.recordings) small.put(recordings, 'recordings');
  small.put(revision, 'revision');
  return { revision, state: freeze(next), order, home: homes, core, recordings };
}

/** Reads every store inside the transaction, checks it all once, and calls back in the same transaction. */
function read(tx: IDBTransaction, found: (loaded: Loaded) => void, failed: (error: unknown) => void): void {
  const small = tx.objectStore(LOCAL_STORE), got: Record<string, unknown> = {};
  const wanted: Array<[string, () => IDBRequest]> = [
    ...['core', 'revision', 'recordings', LOCAL_KEY, ...PARTS].map((key): [string, () => IDBRequest] => ['small:' + key, () => small.get(key)]),
    ...['events', 'catalog', 'readings', 'tutor', 'mistakes'].map((name): [string, () => IDBRequest] => [name, () => tx.objectStore(name).getAll()]),
    ['progress', () => tx.objectStore('progress').getAll()], ['progressIds', () => tx.objectStore('progress').getAllKeys()],
  ];
  let left = wanted.length;
  for (const [name, ask] of wanted) {
    const request = ask();
    // A value the engine itself can no longer read, as after a power cut. The records stay as they are; a backup can replace them.
    request.onerror = (event) => { event.preventDefault(); event.stopPropagation(); failed(new LocalDataError('本机学习记录无法读取，可能在写入时断电。请到“设置 → 数据备份”用学习备份恢复。')); };
    request.onsuccess = () => {
      got[name] = request.result;
      if (--left) return;
      try { found(assemble(got)); } catch (error) { failed(error); }
    };
  }
}
type Row = { id: string; n: number; type?: string; value: unknown; /** A block: the numbers and records of many. */ sealed?: string };
function assemble(got: Record<string, unknown>): Loaded {
  // A record from before version 3 that could not be taken apart is damaged or from a later release. It stays as it is.
  if (got['small:' + LOCAL_KEY] !== undefined) validateState(got['small:' + LOCAL_KEY]);
  requireValue(got['small:' + LOCAL_KEY] === undefined);
  const order = {} as Loaded['order'], home = {} as Loaded['home'], of = (name: ListName) => {
    home[name] = new Map();
    const rows = (got[STORE_OF[name]] as Row[]).filter((row) => STORE_OF[name] !== 'events' || row.type === (name === 'attempts' ? 'attempt' : 'practice')).flatMap((row): Row[] => row.sealed === undefined ? [row]
      : (JSON.parse(row.sealed) as Array<[number, Item]>).map(([n, value]) => { home[name].set(idOf(value), row.id); return { id: idOf(value), n, value }; })).sort((a, b) => a.n - b.n);
    order[name] = new Map(rows.map((row) => [row.id, row.n]));
    return rows.map((row) => row.value);
  };
  const core = got['small:core'] as string | undefined, head = core ? JSON.parse(core) as { schema: 1; restoreEpoch?: string; extension?: object; has?: string[] } : { schema: 1 as const };
  const all = Object.fromEntries(LISTS.map((name) => [name, of(name)])) as Record<ListName, unknown[]>, ids = got.progressIds as string[], values = got.progress as unknown[], part = (name: string) => got['small:' + name];
  const state = validateState({
    schema: head.schema, batches: part('batches') ?? [], progress: Object.fromEntries(ids.map((id, at) => [id, values[at]])), attempts: all.attempts, mistakes: all.mistakes,
    ...(head.restoreEpoch === undefined ? {} : { restoreEpoch: head.restoreEpoch }),
    ...(head.extension ? { extension: { ...head.extension, catalog: all.catalog, events: all.events, hooks: part('hooks') ?? {}, ...(head.has?.includes('readings') ? { readings: all.readings } : {}), ...(head.has?.includes('tutor') ? { tutor: all.tutor } : {}), ...(part('known') ? { known: part('known') } : {}), ...(part('chat') ? { chat: part('chat') } : {}), ...(part('icons') ? { icons: part('icons') } : {}) } } : {}),
  });
  return { revision: (part('revision') as string | undefined) ?? '', state: freeze(state), order, home, core: coreOf(state), recordings: (part('recordings') as Recording[] | undefined) ?? [] };
}

// ---- The database --------------------------------------------------------------------------------------------

// Without this a power cut can lose what was already reported as saved.
const DURABLE: IDBTransactionOptions = { durability: 'strict' };
let connection: Promise<IDBDatabase> | null = null;
/** The state as last read or written by this page. Another page's change shows in the revision, and it is read again. */
let cached: Loaded | null = null;

function openDatabase(): Promise<IDBDatabase> {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new LocalDataError('本机存储不可用，请开启系统 WebView 后重试。')); return; }
    const request = indexedDB.open(LOCAL_DB, LOCAL_DB_VERSION);
    let expired = false, full = false;
    const timer = setTimeout(() => { expired = true; reject(new LocalDataError('本机数据暂时被另一页面占用，请关闭旧页面后重试。')); }, 10000);
    request.onupgradeneeded = () => {
      const db = request.result, tx = request.transaction!;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, name === LOCAL_STORE || name === 'progress' || name === 'audio' ? undefined : { keyPath: 'id' });
      tx.onabort = () => { full = tx.error?.name === 'QuotaExceededError'; };
      const old = tx.objectStore(LOCAL_STORE).get(LOCAL_KEY);
      // Unreadable is no reason to stay shut: reading reports it, and a backup can still be put back.
      old.onerror = (event) => { event.preventDefault(); event.stopPropagation(); };
      old.onsuccess = () => {
        if (old.result === undefined) return;
        let state: LocalState;
        // Damaged or later data is kept as it is, for an explicit recovery.
        try { state = validateState(old.result); } catch { return; }
        tx.objectStore('events').clear();
        try { write(tx, null, state); tx.objectStore(LOCAL_STORE).delete(LOCAL_KEY); }
        catch { for (const name of STORES) if (name !== LOCAL_STORE) tx.objectStore(name).clear(); for (const key of ['core', 'revision', 'recordings', ...PARTS]) tx.objectStore(LOCAL_STORE).delete(key); }
      };
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (expired) { db.close(); return; }
      const leave = () => { connection = null; cached = null; };
      db.onversionchange = () => { db.close(); leave(); };
      db.onclose = leave;
      resolve(db);
    };
    request.onerror = () => { clearTimeout(timer); reject(full ? new LocalDataError('升级要多占一倍空间，手机的存储空间不够了。清出一些空间后再打开，记录都还在。') : new LocalDataError('无法打开本机学习数据：' + (request.error?.message ?? '存储失败'))); };
  }).catch((error) => { connection = null; throw error; });
}
async function begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
  try { return (await openDatabase()).transaction(STORES, mode, mode === 'readwrite' ? DURABLE : undefined); }
  catch (error) {
    // The system may have closed the connection while the app was in the background.
    if (!connection || !(error instanceof Error) || error.name !== 'InvalidStateError') throw error;
    connection = null;
    return (await openDatabase()).transaction(STORES, mode, mode === 'readwrite' ? DURABLE : undefined);
  }
}
function storageError(error: DOMException | null): LocalDataError {
  return new LocalDataError(error?.name === 'QuotaExceededError' ? '手机的存储空间不够了，这次没有保存。清出一些空间后再试。' : '本机数据保存失败，操作没有写入。');
}

// Callbacks are synchronous. The read, revision check and every write share one IndexedDB transaction, including
// across browser documents, so two pages can never both build on the same old state.
export async function localTransaction<T>(change: boolean, fn: (state: LocalState) => T): Promise<T> {
  const tx = await begin(change ? 'readwrite' : 'readonly');
  return new Promise<T>((resolve, reject) => {
    let result: T, failure: unknown, next: Loaded | null = null;
    const fail = (error: unknown) => { failure = error; tx.abort(); };
    const run = (loaded: Loaded) => {
      useWords(loaded.state);
      const mine = change ? draftOf(loaded.state) : loaded.state;
      result = fn(mine);
      if (result && typeof (result as { then?: unknown }).then === 'function') throw new Error('本地事务不能等待异步操作。');
      if (change) next = write(tx, loaded, mine);
    };
    const revision = tx.objectStore(LOCAL_STORE).get('revision');
    revision.onsuccess = () => {
      try {
        if (cached && (revision.result ?? '') === cached.revision) { run(cached); return; }
        cached = null;
        read(tx, (loaded) => { cached = loaded; run(loaded); }, fail);
      } catch (error) { fail(error); }
    };
    tx.oncomplete = () => { if (next) cached = next; resolve(result!); };
    tx.onabort = () => { if (cached) useWords(cached.state); reject(failure ?? storageError(tx.error)); };
    tx.onerror = () => { failure ??= storageError(tx.error); };
  });
}

/** The state as it is, frozen: a caller that wants to change something works on a copy or in a transaction. */
export function readLocalState(): Promise<LocalState> { return localTransaction(false, (state) => state); }

/** One recording, as a data URL. Null when it made way for newer ones. */
export async function readRecording(id: string): Promise<string | null> {
  const tx = await begin('readonly');
  return new Promise((resolve, reject) => { const request = tx.objectStore('audio').get(id); request.onsuccess = () => resolve((request.result as string | undefined) ?? null); tx.onabort = () => reject(storageError(tx.error)); });
}
/** Everything in one piece, recordings included: the format of the backup, which has not changed. */
export async function exportState(): Promise<LocalState> {
  const state = await readLocalState(), { extension } = state;
  if (!extension?.events.some((event) => event.audio)) return state;
  const tx = await begin('readonly'), store = tx.objectStore('audio'), sounds = new Map<string, string>();
  await new Promise<void>((resolve, reject) => {
    for (const event of extension.events) if (event.audio) { const request = store.get(event.id); request.onsuccess = () => { if (request.result) sounds.set(event.id, request.result as string); }; }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(storageError(tx.error));
  });
  return { ...state, extension: { ...extension, events: extension.events.map((event) => { const { audio: _marker, ...rest } = event; return sounds.has(event.id) ? { ...rest, audio_data: sounds.get(event.id)! } : rest; }) } };
}

// Explicit replacement is also usable after damaged data: validate the incoming
// snapshot first, then empty every store and write it in one transaction.
export async function replaceLocalState(incoming: LocalState): Promise<void> {
  const state = structuredClone(validateState(incoming)); state.restoreEpoch = crypto.randomUUID();
  const tx = await begin('readwrite');
  return new Promise((resolve, reject) => {
    let next: Loaded | null = null;
    try { for (const name of STORES) tx.objectStore(name).clear(); next = write(tx, null, state); }
    catch (error) { cached = null; tx.abort(); reject(error); return; }
    tx.oncomplete = () => { cached = next; resolve(); };
    tx.onabort = () => { cached = null; reject(new LocalDataError('恢复未完成，原记录保留。')); };
  });
}
