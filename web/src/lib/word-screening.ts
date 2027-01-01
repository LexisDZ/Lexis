/**
 * Which proposed words are worth learning now. Pure and offline: the model only
 * proposes, and everything here can be tested without one.
 */
import { isIndependentRecall } from './local-content';
import { FUNCTION_WORDS, lookupWord, type Dictionary, type DictionaryEntry } from './lookup';
import type { LearningExtension } from './learning-extension';
import type { AttemptRecord } from './types';

/** Frequency ranks worth proposing. A product choice per self-rated start, not a CEFR or vocabulary-size measurement. */
export interface RankBand { floor: number; ceiling: number; }
const BANDS: Record<string, RankBand> = {
  刚开始: { floor: 1, ceiling: 2500 },
  能读简单句: { floor: 1000, ceiling: 5000 },
  能读短文: { floor: 2500, ceiling: 9000 },
  能表达复杂观点: { floor: 5000, ceiling: 20000 },
};
const UNKNOWN_START: RankBand = { floor: 500, ceiling: 6000 };
export const START_LEVELS = ['未诊断', ...Object.keys(BANDS)];

/**
 * Words the learner already knew when first asked show where new ones should
 * start, so the floor rises to the middle of those ranks. It never falls: a miss
 * on a new word is expected and says nothing about the level. New words are shown
 * before they are asked, so most of this comes from words marked as known.
 */
export function rankBand(level: string, attempts: AttemptRecord[], dictionary: Dictionary, checked?: number, marked: Array<{ word: string; at: string }> = []): RankBand & { evidence: number } {
  // The two-minute check says more than a self-rating: start a little below the last word it found known.
  const start = checked ? { floor: Math.max(1, Math.round(checked * 0.8)), ceiling: Math.max(2500, checked * 3) } : BANDS[level] ?? UNKNOWN_START;
  const met = new Set<string>(), known: Array<{ rank: number }> = [];
  for (const attempt of attempts) {
    if (attempt.task_type !== 'meaning_to_form' || attempt.phase === 'reconstruction' || met.has(attempt.word)) continue;
    met.add(attempt.word);
    const rank = dictionary.ranks.get(attempt.word);
    if (rank && isIndependentRecall(attempt)) known.push({ rank });
  }
  const middle = (ranks: number[]) => ranks.length ? ranks.sort((a, b) => a - b)[Math.floor(ranks.length / 2)] : 0, recent = known.slice(-20).map(({ rank }) => rank);
  // One rare word everybody in the trade knows says little; ten marked words within reach say something.
  const said = marked.map(({ word }) => dictionary.ranks.get(word) ?? 0).filter((rank) => rank > 0 && rank <= start.ceiling * 1.5).slice(-20);
  const floor = Math.max(start.floor, recent.length >= 3 ? middle([...recent]) : 0, said.length >= 10 ? middle(said) : 0);
  return { floor, ceiling: Math.max(start.ceiling, floor * 4), evidence: recent.length + (said.length >= 10 ? said.length : 0) };
}

/** Words the learner marked as known while learning. Those from the two-minute check are left out: its result already counts them. */
export function saidKnown(extension: Pick<LearningExtension, 'known' | 'placement'> | undefined): Array<{ word: string; at: string }> {
  const tested = extension?.placement ? Date.parse(extension.placement.at) : NaN;
  return Object.entries(extension?.known ?? {}).filter(([, at]) => !(Math.abs(Date.parse(at) - tested) < 60000)).map(([word, at]) => ({ word, at })).sort((a, b) => a.at.localeCompare(b.at));
}
/** Chinese senses without part-of-speech and domain labels, for comparing meanings. */
export function senseParts(text: string): string[] {
  return text.replace(/\\n/g, '\n').split(/[\n,，;；、/]/)
    .map((part) => part.replace(/\[[^\]]*\]|[(（][^)）]*[)）]|\b[a-z]+\./g, '').replace(/[^㐀-鿿]/g, ''))
    .filter((part) => part.length > 0);
}

/** Whether a written meaning is one the dictionary lists: a shared sense, or one contained in the other. */
export function isGrounded(meaning: string, entry: DictionaryEntry): boolean {
  const listed = entry.senses.flatMap(senseParts);
  return senseParts(meaning).some((part) => listed.some((sense) => sense === part || (Math.min(sense.length, part.length) >= 2 && (sense.includes(part) || part.includes(sense)))));
}

/** One letter changed, added, dropped or swapped: easy to mix up, and short words differ by one letter all the time. */
export function looksAlike(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let tail = 0;
  while (tail < Math.min(a.length, b.length) - start && a.at(-1 - tail) === b.at(-1 - tail)) tail++;
  const left = a.slice(start, a.length - tail), right = b.slice(start, b.length - tail);
  return Math.max(left.length, right.length) <= 1 || (left.length === 2 && right.length === 2 && left[0] === right[1] && left[1] === right[0]);
}

type Glossed = { word: string; meaning_zh: string };
export type Contrast = 'meaning' | 'spelling';
const mainCache = new Map<string, string[]>();
/** The senses a learner meets first. Long dictionary lists share rare senses with almost everything. */
function mainSenses(meaning: string): string[] {
  let senses = mainCache.get(meaning);
  if (!senses) mainCache.set(meaning, senses = senseParts(meaning).slice(0, 3));
  return senses;
}
/** Why two different words could be mixed up: one Chinese prompt fits both, or one letter separates them. */
export function contrast(a: Glossed, b: Glossed): Contrast | null {
  if (a.word === b.word) return null;
  const other = mainSenses(b.meaning_zh);
  if (mainSenses(a.meaning_zh).some((sense) => other.includes(sense))) return 'meaning';
  return looksAlike(a.word, b.word) ? 'spelling' : null;
}

export interface Screened {
  chosen: DictionaryEntry[];
  dropped: { known: number; unlisted: number; confusable: number; surplus: number };
}

/**
 * Keeps up to `count` words: in the dictionary, not already in the library, not
 * clashing with a word being learned, and closest to the learner's rank band.
 * A clash matters twice here: recall prompts show only the Chinese meaning, so two
 * words sharing one cannot be told apart and the right answer could be marked wrong.
 */
export function screenWords(proposed: string[], options: {
  dictionary: Dictionary; band: RankBand; count: number;
  library: Set<string>; learning: Array<{ word: string; meaning_zh: string }>;
  /** Words the learner asked for by looking them up. They go first, whatever their frequency. */
  wanted?: Set<string>;
}): Screened {
  const { dictionary, band, count, library, learning } = options;
  const dropped = { known: 0, unlisted: 0, confusable: 0, surplus: 0 };
  const candidates = new Map<string, DictionaryEntry>();
  for (const raw of proposed) {
    const [form, base] = lookupWord(dictionary, raw.trim().toLowerCase());
    // "tickets" has its own unranked entry but means "ticket", so the headword is learned.
    // "customs" (海关) is not the plural of "custom" (习俗): a different first sense keeps the form.
    const plural = base && !dictionary.ranks.has(form.word) && senseParts(base.senses[0])[0] === senseParts(form.senses[0])[0];
    const entry = plural ? base : form;
    if (!entry || !/^[a-z]{2,}(?:[-'][a-z]+)*$/.test(entry.word) || !senseParts(entry.senses[0]).length) dropped.unlisted++;
    else if (library.has(entry.word) || FUNCTION_WORDS.has(entry.word)) dropped.known++;
    else candidates.set(entry.word, entry);
  }
  // Distance in factors of frequency, 0 inside the band. The sort is stable, so the model's own order breaks ties.
  const distance = (word: string) => {
    if (options.wanted?.has(word)) return -1;
    const rank = dictionary.ranks.get(word) ?? dictionary.ranks.get(dictionary.forms.get(word) ?? '') ?? 60000;
    return rank < band.floor ? Math.log(band.floor / rank) : rank > band.ceiling ? Math.log(rank / band.ceiling) : 0;
  };
  const taken = learning.map((card) => ({ word: card.word, senses: new Set(senseParts(card.meaning_zh)) }));
  const chosen: DictionaryEntry[] = [];
  for (const entry of [...candidates.values()].sort((a, b) => distance(a.word) - distance(b.word))) {
    if (chosen.length >= count) { dropped.surplus++; continue; }
    const senses = senseParts(entry.senses[0]).slice(0, 3);
    if (taken.some((other) => looksAlike(entry.word, other.word) || senses.some((sense) => other.senses.has(sense)))) { dropped.confusable++; continue; }
    chosen.push(entry);
    taken.push({ word: entry.word, senses: new Set(senses) });
  }
  return { chosen, dropped };
}
