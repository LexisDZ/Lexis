/**
 * The learning review: once enough was practised, the device counts what stands out, a model explains it and picks
 * how to practise it, and the result goes into the learner memory that later rounds, articles and agents read.
 * The device keeps the last word: it supplies every number, accepts only weaknesses it counted or can find quoted
 * in the learner's own sentences, and decides from newer records whether a note is over.
 */
import { cleanJson } from './agent-learning-contracts';
import type { AskModel } from './ai-vocabulary';
import { emptyMemory, MAX_ACTIVE, PLANS, type Count, type LearnerMemory, type LearnerNote, type LearningReview, type NoteCheck, type PlanId } from './learner-memory';
import { findSignals, measure, recallsOf, WRITING_KINDS, writingSamples, type Recall, type Signal, type WritingSample } from './learner-signals';
import { emptyExtension, type LearningExtension } from './learning-extension';
import { localTransaction, readLocalState, type LocalState } from './local-store';
import { loadDictionary, type Dictionary } from './lookup';

export const REVIEW_VERSION = 'learning-review-v1';
/**
 * When a review is due, counted since the last one: words met and articles read to the end. Recalls after a day or
 * more are the evidence, so a few are always needed; many of them are enough alone, for those who only review or never read.
 */
export const REVIEW_RULE = { words: 30, articles: 2, recalls: 20, recallsAlone: 150 };
/** Fewer newer tries than this say nothing about whether a note helped. */
const ENOUGH = 8, WRITING_ENOUGH = 5;
const RECENT_DAYS = 60, MAX_NOTES = 3;

type Records = Pick<LocalState, 'attempts' | 'extension'>;
const memoryOf = (state: Records): LearnerMemory => state.extension?.memory ?? emptyMemory();
/** Articles by the time they were first read to the end; a saved retelling counts as well. */
function articlesRead(state: Records): Map<string, string> {
  const read = new Map(Object.entries(memoryOf(state).read));
  const add = (id: string, at: string) => { const known = read.get(id); if (!known || at < known) read.set(id, at); };
  for (const attempt of state.attempts) if (attempt.task_type === 'reading_retelling') add(attempt.word, attempt.created_at);
  const articles = new Set((state.extension?.readings ?? []).map((reading) => reading.id));
  for (const event of state.extension?.events ?? []) if (event.activity === 'reading' && articles.has(event.target)) add(event.target, event.created_at);
  return read;
}
/** What was learnt since the last review, in numbers. */
function results(state: Records, all: Recall[], since: string): { words: number; articles: number; recalls: Count } {
  const first = new Map<string, string>();
  for (const recall of all) if (recall.task !== 'listening' && !first.has(recall.word)) first.set(recall.word, recall.at);
  const spaced = all.filter((recall) => recall.spaced && recall.at > since);
  return {
    words: [...first.values()].filter((at) => at > since).length,
    articles: [...articlesRead(state).values()].filter((at) => at > since).length,
    recalls: { tries: spaced.length, missed: spaced.filter((recall) => recall.missed).length },
  };
}
export interface ReviewStatus { words: number; articles: number; recalls: number; /** Time for the agent to review by itself. */ ready: boolean; /** Enough evidence for a review the learner asks for. */ possible: boolean; }
export function reviewStatus(state: Records): ReviewStatus {
  const now = results(state, recallsOf(state.attempts), memoryOf(state).reviews.at(-1)?.created_at ?? ''), recalls = now.recalls.tries;
  return {
    words: now.words, articles: now.articles, recalls, possible: recalls >= REVIEW_RULE.recalls,
    ready: recalls >= REVIEW_RULE.recallsAlone || (recalls >= REVIEW_RULE.recalls && now.words >= REVIEW_RULE.words && now.articles >= REVIEW_RULE.articles),
  };
}

export interface ReviewMaterial { since: string; results: ReturnType<typeof results>; signals: Signal[]; samples: WritingSample[]; checks: NoteCheck[]; }
const rate = ({ tries, missed }: Count) => tries ? missed / tries : 0;
/** Newer records against the count a note was written on. Fewer misses do not prove that the practice did it. */
function outcome(before: Count, since: Count, stands: boolean): NoteCheck['outcome'] {
  // Fewer than before can still be a weakness by itself: that is no reason to stop.
  return stands ? 'same' : since.tries < ENOUGH ? 'unknown' : rate(since) <= rate(before) * 0.6 ? 'better' : 'same';
}
export function gatherMaterial(state: LocalState, dictionary: Dictionary, now = new Date()): ReviewMaterial {
  const memory = memoryOf(state), since = memory.reviews.at(-1)?.created_at ?? '';
  const all = recallsOf(state.attempts, state.extension?.events), recent = new Date(now.getTime() - RECENT_DAYS * 86400000).toISOString();
  const closed = new Map(memory.notes.filter((note) => note.state !== 'active').map((note) => [note.id, note.updated_at]));
  const from = (id: string) => { const at = closed.get(id); return at && at > recent ? at : recent; };
  // Weak points that the records since each note would raise all over again.
  const written = new Map(memory.notes.map((note) => [note.id, note.updated_at])), still = new Set(findSignals(all, dictionary, (id) => written.get(id) ?? recent).map((signal) => signal.id));
  const checks = memory.notes.filter((note) => note.state === 'active').map((note): NoteCheck => {
    const newer = note.id.startsWith('writing:') ? { tries: 0, missed: 0 } : measure(note.id, note.words, all.filter((recall) => recall.at > note.updated_at), dictionary);
    return { id: note.id, title: note.title, plan: note.plan, before: note.before, since: newer, outcome: outcome(note.before, newer, still.has(note.id)) };
  });
  // What got better is not raised again because its old answers are still recent.
  const over = new Set(checks.filter((check) => check.outcome === 'better').map((check) => check.id));
  return {
    since, results: results(state, all, since), signals: findSignals(all, dictionary, from).filter((signal) => !over.has(signal.id)), checks,
    samples: writingSamples(state.attempts, state.extension?.events ?? [], state.mistakes, recent),
  };
}
/** How often each way of practising was followed by fewer misses for this learner. */
export function trackRecord(memory: LearnerMemory): Partial<Record<PlanId, { tried: number; better: number }>> {
  const record: Partial<Record<PlanId, { tried: number; better: number }>> = {};
  for (const check of memory.reviews.flatMap((review) => review.checks)) {
    if (check.outcome === 'unknown') continue;
    const entry = record[check.plan] ??= { tried: 0, better: 0 };
    entry.tried++;
    if (check.outcome === 'better') entry.better++;
  }
  return record;
}

export function reviewPrompt(state: LocalState, material: ReviewMaterial): string {
  const memory = memoryOf(state), { goal, level, interests } = (state.extension ?? emptyExtension()).profile;
  const { results: now } = material, last = memory.reviews.at(-1), record = trackRecord(memory);
  const plans = [...new Set([...material.signals.flatMap((signal) => signal.plans), ...(material.samples.length > 1 ? ['write' as const] : [])])];
  let samples = material.samples;
  for (;;) {
    const prompt = JSON.stringify({
      task: 'Review what this learner achieved and where they are weak, and write the notes that later practice will follow. Return JSON only.',
      learner: { goal, self_reported_level: level, interests: interests.slice(0, 200) },
      since_last_review: { new_words: now.words, articles_read: now.articles, recalls_after_a_day_or_more: now.recalls },
      ...(last ? { review_before: { recalls_after_a_day_or_more: last.recalls, summary: last.summary } } : {}),
      signals: material.signals.map(({ id, what, plans: allowed, count, others, words, pairs }) => ({ id, what, count, ...(others ? { others } : {}), allowed_plans: allowed, words: words.map((entry) => ({ word: entry.word, meaning: entry.meaning_zh, tries: entry.tries, missed: entry.missed, ...(entry.typed.length ? { typed_instead: entry.typed } : {}) })), ...(pairs ? { typed_word_means: Object.fromEntries(pairs.map((pair) => [pair.other, pair.meaning_zh.slice(0, 30)])) } : {}) })),
      ...(samples.length ? { learner_sentences: samples.map(({ id, text, expected }) => ({ id, text, ...(expected ? { expected } : {}) })) } : {}),
      memory: material.checks.map(({ id, title, plan, before, since, outcome: result }) => ({ id, title, plan, before, since_then: since, result })),
      plans: Object.fromEntries(plans.map((plan) => [plan, { effect: PLANS[plan].use, ...(record[plan] ? { for_this_learner: record[plan] } : {}) }])),
      rules: [
        `Write at most ${MAX_NOTES} notes, the weaknesses worth most attention now. One weakness per note.`,
        'A note id is a signal id. If the memory already has that id, your note replaces it; if its result is "same", say what to do differently and choose another allowed plan.',
        `You may also write a note "writing:<kind>" (kind: ${Object.keys(WRITING_KINDS).join(', ')}) with plan "write", only when the same kind of error is in at least two learner_sentences. Copy both wrong fragments exactly into "quotes". Do not count style or a single slip.`,
        'detail: the likely reason, seen in the words and what was typed instead. Say 可能 for a guess.',
        'tips: for up to 5 of the words of that signal, one short Chinese line each, shown after the answer: set it apart from the word typed instead, point at the letters that go wrong, or give a scene. Never invent word origins.',
        'No numbers in any text: the app shows the counted ones. Speak to the learner as 你 in plain Chinese, no learning-science terms, no praise without a fact, no promises.',
        'Fewer misses do not prove that a plan worked. Never claim mastery, a level or a cause as proven.',
      ],
      output_contract: { summary: '两句以内：学得怎样，最该注意什么', wins: ['做得好的地方，最多两条，要有依据'], notes: [{ id: 'signal id', title: '15 字以内，说清弱点', detail: '一两句', plan: 'one of allowed_plans', tips: [{ word: 'word', tip: '30 字以内' }], quotes: ['only for writing notes'] }] },
    });
    if (prompt.length <= 12000) return prompt;
    if (!samples.length) throw Error('复盘材料过多。');
    samples = samples.slice(1);
  }
}

export interface ReviewDraft { summary: string; wins: string[]; notes: Array<Pick<LearnerNote, 'id' | 'title' | 'detail' | 'plan' | 'words' | 'tips' | 'before'> & Partial<Pick<LearnerNote, 'pairs' | 'quotes'>>>; }
/** Reads the answer note by note: one that rests on nothing the device counted or can find is left out. */
export function parseReview(raw: string, material: ReviewMaterial): ReviewDraft {
  const value = JSON.parse(cleanJson(raw)) as { summary?: unknown; wins?: unknown; notes?: unknown } | null;
  if (!value || typeof value.summary !== 'string' || !value.summary.trim() || !Array.isArray(value.notes)) throw Error('复盘结果格式不符。');
  // The counted numbers are on the screen beside the text, so a sentence with a number of the model's own is dropped.
  const line = (text: unknown, max: number) => typeof text === 'string' ? (text.match(/[^。！？；\n]+[。！？；]?/g) ?? []).filter((part) => !/\d|百分之/.test(part)).join('').trim().slice(0, max) : '';
  const notes: ReviewDraft['notes'] = [];
  for (const item of value.notes as Array<Record<string, unknown> | null>) {
    const id = typeof item?.id === 'string' ? item.id.trim() : '', title = line(item?.title, 40), detail = line(item?.detail, 300);
    if (!item || !title || notes.some((note) => note.id === id) || notes.length >= MAX_NOTES) continue;
    const signal = material.signals.find((entry) => entry.id === id);
    if (signal) {
      const words = signal.words.map((entry) => entry.word), tips: Record<string, string> = {};
      for (const entry of Array.isArray(item.tips) ? item.tips as Array<Record<string, unknown> | null> : []) {
        const tip = typeof entry?.tip === 'string' ? entry.tip.trim() : '';
        if (typeof entry?.word === 'string' && words.includes(entry.word) && tip && tip.length <= 120 && /[㐀-鿿]/.test(tip)) tips[entry.word] = tip;
      }
      const check = material.checks.find((entry) => entry.id === id);
      // What did not help this learner is not tried a second time in a row while there is another way.
      const open = signal.plans.filter((plan) => !(check?.outcome === 'same' && check.plan === plan)), allowed = open.length ? open : signal.plans;
      const plan = allowed.includes(item.plan as PlanId) ? item.plan as PlanId : allowed[0];
      // A tip is all that "cue" does.
      if (plan === 'cue' && !Object.keys(tips).length) continue;
      notes.push({ id, title, detail, plan, words, tips, before: signal.count, ...(signal.pairs?.length ? { pairs: signal.pairs } : {}) });
      continue;
    }
    if (!id.startsWith('writing:') || !Object.hasOwn(WRITING_KINDS, id.slice(8)) || !Array.isArray(item.quotes)) continue;
    const quotes = [...new Set((item.quotes as unknown[]).filter((quote): quote is string => typeof quote === 'string' && quote.trim().length >= 3 && quote.length <= 300))].slice(0, 4);
    const found = new Set(quotes.flatMap((quote) => material.samples.filter((sample) => sample.text.includes(quote)).slice(0, 1).map((sample) => sample.id)));
    if (quotes.some((quote) => !material.samples.some((sample) => sample.text.includes(quote))) || found.size < 2) continue;
    notes.push({ id, title, detail, plan: 'write', words: [], tips: {}, before: { tries: material.samples.length, missed: quotes.length }, quotes });
  }
  if (material.signals.length && !notes.length) throw Error('复盘没有对应到实际记录。');
  return { summary: line(value.summary, 300), wins: (Array.isArray(value.wins) ? value.wins : []).map((win) => line(win, 100)).filter(Boolean).slice(0, 2), notes };
}

/** Puts a review into the memory: closes what got better, rewrites notes with the same id, and keeps the list short. */
export function applyReview(memory: LearnerMemory, draft: ReviewDraft, material: ReviewMaterial, model: string, now = new Date().toISOString()): LearningReview {
  const checks = material.checks.map((check): NoteCheck => {
    const note = memory.notes.find((entry) => entry.id === check.id)!, redone = draft.notes.some((entry) => entry.id === check.id);
    // Sentences cannot be counted by rule. A note about them ends when enough newer ones were read and it was not raised again.
    const quiet = check.id.startsWith('writing:') && !redone && material.samples.filter((sample) => sample.at > note.updated_at).length >= WRITING_ENOUGH;
    return quiet ? { ...check, since: { tries: material.samples.filter((sample) => sample.at > note.updated_at).length, missed: 0 }, outcome: 'better' } : check;
  });
  for (const check of checks) {
    const note = memory.notes.find((entry) => entry.id === check.id)!;
    if (check.outcome === 'better') { note.state = 'better'; note.updated_at = now; }
  }
  for (const item of draft.notes) {
    const known = memory.notes.findIndex((note) => note.id === item.id), note: LearnerNote = { ...structuredClone(item), state: 'active', created_at: known >= 0 ? memory.notes[known].created_at : now, updated_at: now, model };
    if (known >= 0) memory.notes[known] = note; else memory.notes.push(note);
  }
  const active = memory.notes.filter((note) => note.state === 'active').sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.before.missed - a.before.missed);
  const dropped = new Set(active.slice(MAX_ACTIVE).map((note) => note.id));
  memory.notes = memory.notes.filter((note) => !dropped.has(note.id));
  const review: LearningReview = { id: crypto.randomUUID(), created_at: now, model, summary: draft.summary, wins: draft.wins, ...material.results, noted: draft.notes.map((note) => note.id), checks };
  memory.reviews = [...memory.reviews, review].slice(-100);
  return review;
}

const restoredAt = (state: LocalState) => (state.restoreEpoch ?? '').split('#')[0];
export async function runReview(ask: AskModel): Promise<LearningReview> {
  const state = await readLocalState();
  if (!reviewStatus(state).possible) throw Error('隔天复习的记录还太少，再背几天。');
  const material = gatherMaterial(state, await loadDictionary()), prompt = reviewPrompt(state, material);
  const answer = await ask(prompt, (text) => { try { parseReview(text, material); return true; } catch { return false; } });
  const draft = parseReview(answer.text, material);
  return localTransaction(true, (current) => {
    if (restoredAt(current) !== restoredAt(state)) throw Error('数据已恢复或合并，请重新复盘。');
    const extension = current.extension ?? emptyExtension(), memory = extension.memory ?? emptyMemory();
    // Notes the learner dismissed while the model was thinking stay dismissed.
    const open = new Set(memory.notes.filter((note) => note.state === 'active').map((note) => note.id)), gone = new Set(material.checks.filter((check) => !open.has(check.id)).map((check) => check.id));
    const review = applyReview(memory, { ...draft, notes: draft.notes.filter((note) => !gone.has(note.id)) }, { ...material, checks: material.checks.filter((check) => !gone.has(check.id)) }, answer.model ?? answer.modelId);
    extension.memory = memory;
    extension.tutor = [...extension.tutor ?? [], { id: crypto.randomUUID(), agent: 'research_analyst', input: prompt, output: answer.text, model_id: answer.modelId, created_at: review.created_at, prompt_version: REVIEW_VERSION, quality: 'candidate' }];
    current.extension = extension;
    return structuredClone(review);
  });
}

function changeMemory(change: (memory: LearnerMemory, extension: LearningExtension) => void): Promise<void> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), memory = extension.memory ?? emptyMemory();
    change(memory, extension);
    extension.memory = memory;
    state.extension = extension;
  });
}
/** "This is not true of me": out of every later round and prompt, and never raised again from the same old answers. */
export function dismissNote(id: string): Promise<void> {
  return changeMemory((memory) => { const note = memory.notes.find((entry) => entry.id === id); if (note) { note.state = 'dismissed'; note.updated_at = new Date().toISOString(); } });
}
/** The first time an article was read to the end. */
export function markArticleRead(id: string): Promise<void> {
  return changeMemory((memory) => { if (!Object.hasOwn(memory.read, id)) memory.read[id] = new Date().toISOString(); });
}
