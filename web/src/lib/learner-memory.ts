/**
 * What the app has found out about this learner. Kept the way an assistant keeps notes: one weakness per note,
 * a short list that every agent reads first, and each note checked against newer records instead of trusted for good.
 * The device counts the evidence and decides when a note is over; a model only words it and picks how to practise.
 */
import { localDate } from './local-content';
export interface Count { tries: number; missed: number; }

/** Everything a note can change in later practice. A closed list, so a model cannot promise what the app does not do. */
export const PLANS = {
  contrast: { label: '背到时，把容易混的词放在一起对比', use: 'After the answer the app shows the confused word beside this one.' },
  spell: { label: '背到时，请你动手写出来', use: 'The app asks the learner to type the word, then shows your tip.' },
  cue: { label: '看答案时，多给一条专门的提示', use: 'The app shows your tip under the answer whenever the word comes up.' },
  context: { label: '写进新文章，有空时先拿来造句', use: 'The app puts these words first in new articles and in sentence practice.' },
  listen: { label: '听写时先练这些词', use: 'The app asks these words first in dictation.' },
  write: { label: '写文章和对话时，AI 会留意这一点', use: 'The article and conversation agents are told to practise it.' },
} as const;
export type PlanId = keyof typeof PLANS;

export interface MixUp { word: string; other: string; meaning_zh: string; kind: 'meaning' | 'spelling' | 'mixed'; }
export interface LearnerNote {
  /** Names the evidence, e.g. "mixups" or "spelling:double". One note each, so a later review rewrites instead of adding. */
  id: string;
  title: string;
  detail: string;
  plan: PlanId;
  words: string[];
  /** One line per word, shown after the answer. */
  tips: Record<string, string>;
  pairs?: MixUp[];
  /** The learner's own sentences behind a writing note, copied exactly. */
  quotes?: string[];
  /** Counted on this device when the note was written; later records are compared with it. */
  before: Count;
  /** "dismissed" is the learner's word: the same evidence is not used again, only newer records. */
  state: 'active' | 'better' | 'dismissed';
  created_at: string;
  updated_at: string;
  model: string;
}
export interface NoteCheck { id: string; title: string; plan: PlanId; before: Count; since: Count; outcome: 'better' | 'same' | 'unknown'; }
export interface LearningReview {
  id: string;
  created_at: string;
  model: string;
  summary: string;
  wins: string[];
  /** Counted on this device since the review before. */
  words: number;
  articles: number;
  recalls: Count;
  noted: string[];
  checks: NoteCheck[];
}
/** One thing worth remembering about the learner, told by them or noticed in a talk. */
export interface Fact { id: string; text: string; source: 'you' | 'agent'; created_at: string; /** For plans with an end: after this day it is no longer true. */ until?: string; }
export const isCurrent = (fact: Fact, today = localDate()) => !fact.until || fact.until >= today;
export interface LearnerMemory { /** Goals, likes and circumstances; optional, older installs ignore it. */ facts?: Fact[]; notes: LearnerNote[]; reviews: LearningReview[]; /** When each article was first read to the end, by id. */ read: Record<string, string>; }

/** A list that every agent reads has to stay short, and nobody can work on everything at once. */
export const MAX_ACTIVE = 5;
export const MAX_FACTS = 20;
export const emptyMemory = (): LearnerMemory => ({ notes: [], reviews: [], read: {} });

export function validateMemory(value: unknown): asserts value is LearnerMemory {
  const fail = () => { throw Error('学习复盘数据无效。'); };
  const text = (item: unknown, max: number, empty = false): boolean => typeof item === 'string' && item.length <= max && (empty || Boolean(item.trim()));
  const date = (item: unknown) => typeof item === 'string' && Number.isFinite(Date.parse(item));
  const count = (item: unknown) => { const c = item as Count; return Boolean(c) && [c.tries, c.missed].every((n) => Number.isSafeInteger(n) && n >= 0) && c.missed <= c.tries; };
  const list = (item: unknown, most: number, max: number) => Array.isArray(item) && item.length <= most && item.every((entry) => text(entry, max));
  const map = (item: unknown, most: number, check: (entry: unknown) => boolean) => Boolean(item) && typeof item === 'object' && !Array.isArray(item) && Object.keys(item as object).length <= most && Object.entries(item as object).every(([key, entry]) => key.length <= 200 && check(entry));
  const plan = (item: unknown) => typeof item === 'string' && Object.hasOwn(PLANS, item);
  const memory = value as LearnerMemory;
  if (!memory || !Array.isArray(memory.notes) || memory.notes.length > 100 || !Array.isArray(memory.reviews) || memory.reviews.length > 200 || !map(memory.read, 5000, date)) fail();
  if (memory.facts !== undefined && (!Array.isArray(memory.facts) || memory.facts.length > MAX_FACTS || memory.facts.some((fact) => !fact || !text(fact.id, 100) || !text(fact.text, 200) || !['you', 'agent'].includes(fact.source) || !date(fact.created_at) || (fact.until !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(fact.until))))) fail();
  const notes = new Set<string>(), reviews = new Set<string>();
  for (const note of memory.notes) {
    if (!note || !text(note.id, 60) || notes.has(note.id) || !text(note.title, 80) || !text(note.detail, 600, true) || !plan(note.plan) || !list(note.words, 20, 200) || !map(note.tips, 20, (tip) => text(tip, 200))
      || !count(note.before) || !['active', 'better', 'dismissed'].includes(note.state) || !date(note.created_at) || !date(note.updated_at) || !text(note.model, 200)) fail();
    if (note.quotes !== undefined && !list(note.quotes, 10, 400)) fail();
    if (note.pairs !== undefined && (!Array.isArray(note.pairs) || note.pairs.length > 20 || note.pairs.some((pair) => !pair || !text(pair.word, 200) || !text(pair.other, 200) || !text(pair.meaning_zh, 500, true) || !['meaning', 'spelling', 'mixed'].includes(pair.kind)))) fail();
    notes.add(note.id);
  }
  for (const review of memory.reviews) {
    if (!review || !text(review.id, 100) || reviews.has(review.id) || !date(review.created_at) || !text(review.model, 200) || !text(review.summary, 600, true) || !list(review.wins, 5, 200) || !count(review.recalls)
      || ![review.words, review.articles].every((n) => Number.isSafeInteger(n) && n >= 0) || !list(review.noted, 20, 60) || !Array.isArray(review.checks) || review.checks.length > 20
      || review.checks.some((check) => !check || !text(check.id, 60) || !text(check.title, 80) || !plan(check.plan) || !count(check.before) || !count(check.since) || !['better', 'same', 'unknown'].includes(check.outcome))) fail();
    reviews.add(review.id);
  }
}

export function activeNotes(memory: LearnerMemory | undefined): LearnerNote[] {
  return (memory?.notes ?? []).filter((note) => note.state === 'active').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, MAX_ACTIVE);
}
export type MemoryIndex = Array<{ weakness: string; why: string; words: string[] }>;
/** The short list every agent reads before it chooses words, writes or explains. Counts and tips stay on the device. */
export function memoryIndex(memory: LearnerMemory | undefined): MemoryIndex {
  return activeNotes(memory).map((note) => ({ weakness: note.title, why: note.detail.slice(0, 120), words: note.words.slice(0, 6) }));
}
/** Words to strengthen, those with one of the named plans first. */
export function focusWords(memory: LearnerMemory | undefined, first: PlanId[] = []): string[] {
  const notes = activeNotes(memory);
  return [...new Set([...notes.filter((note) => first.includes(note.plan)), ...notes].flatMap((note) => note.words))];
}
/** As a field for a prompt; left out while there is nothing to say, so the input stays the same as before. */
export function memoryField(memory: LearnerMemory | undefined): { learner_memory?: MemoryIndex; about_learner?: Array<{ fact: string; noted: string; until?: string }> } {
  // With its day: "next week" means something else half a year later. What is over is not sent.
  const index = memoryIndex(memory), facts = (memory?.facts ?? []).filter((fact) => isCurrent(fact)).map((fact) => ({ fact: fact.text, noted: localDate(new Date(fact.created_at)), ...(fact.until ? { until: fact.until } : {}) }));
  return { ...(index.length ? { learner_memory: index } : {}), ...(facts.length ? { about_learner: facts } : {}) };
}
export interface WordFocus { title: string; plan: PlanId; tip?: string; }
/** What the notes say about one word: how to practise it and the tip written for it. */
export function focusOf(memory: LearnerMemory | undefined, word: string): WordFocus | undefined {
  const notes = activeNotes(memory).filter((note) => note.words.includes(word));
  if (!notes.length) return undefined;
  const tip = notes.map((note) => Object.hasOwn(note.tips, word) ? note.tips[word] : '').find(Boolean);
  return { title: notes[0].title, plan: (notes.find((note) => note.plan === 'spell') ?? notes[0]).plan, ...(tip ? { tip } : {}) };
}
export function mixUpsOf(memory: LearnerMemory | undefined, word: string): MixUp[] {
  return activeNotes(memory).flatMap((note) => note.pairs ?? []).filter((pair) => pair.word === word);
}

/** Two devices: the note written later wins, every review is kept, and an article counts from its first reading. */
export function mergeMemory(local: LearnerMemory | undefined, remote: LearnerMemory | undefined): LearnerMemory | undefined {
  if (!local || !remote) return structuredClone(local ?? remote);
  const notes = new Map(local.notes.map((note) => [note.id, note]));
  for (const note of remote.notes) { const mine = notes.get(note.id); if (!mine || note.updated_at > mine.updated_at) notes.set(note.id, structuredClone(note)); }
  const reviews = new Map([...remote.reviews, ...local.reviews].map((review) => [review.id, review]));
  const read = { ...remote.read };
  for (const [id, at] of Object.entries(local.read)) if (!Object.hasOwn(read, id) || at < read[id]) read[id] = at;
  const facts = [...new Map([...remote.facts ?? [], ...local.facts ?? []].map((fact) => [fact.id, fact])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-MAX_FACTS);
  return { ...(facts.length ? { facts } : {}), notes: [...notes.values()], reviews: [...reviews.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)), read };
}
