/**
 * Reads an article before the learner does: too many rare words, sentences that are too long, or a target word left
 * out send it back to its author once. Counts only; "easy enough" here means mostly common or already met words.
 */
import { FUNCTION_WORDS, wordsIn, type Dictionary } from './lookup';
import type { RankBand } from './word-screening';

export interface ArticleFit { words: number; /** Rare words the learner has not met, most of all the ones to replace. */ hard: string[]; share: number; longest: number; missing: string[]; ok: boolean; }
/** Reading for meaning works when nearly every word is known; one in twenty is already hard going. */
const MOST_HARD = 0.05;
export interface Reach { /** Words up to this frequency rank count as common for this learner. */ rank: number; sentence: number; }
export function reachOf(band: RankBand, checked?: number): Reach {
  const rank = Math.max(1500, checked ? Math.round(checked * 1.5) : Math.round((band.floor + band.ceiling) / 2));
  return { rank, sentence: rank < 2500 ? 16 : rank < 5000 ? 22 : rank < 9000 ? 28 : 36 };
}
export function inspectArticle(text: string, { dictionary, reach, met, targets }: { dictionary: Dictionary; reach: Reach; met: Set<string>; targets: string[] }): ArticleFit {
  const tokens = wordsIn(text), lower = new Set(tokens.filter((token) => /^[a-z]/.test(token))), counted: string[] = [], hard = new Map<string, number>();
  for (const token of tokens) {
    const word = token.toLowerCase().replace(/['’]s$/, '');
    counted.push(word);
    // A capital that never appears in small letters is a name, or a word too seldom used here to matter.
    if (word.length < 3 || FUNCTION_WORDS.has(word) || (/^[A-Z]/.test(token) && !lower.has(word)) || /['’]/.test(word)) continue;
    const base = dictionary.forms.get(word) ?? '', parts = word.split('-');
    if ([word, base, ...parts].some((form) => form && (met.has(form) || targets.includes(form)))) continue;
    const rank = Math.min(...[word, base, ...(parts.length > 1 ? parts : [])].map((form) => dictionary.ranks.get(form) ?? Infinity));
    if (rank > reach.rank) hard.set(word, (hard.get(word) ?? 0) + 1);
  }
  const longest = Math.max(0, ...text.split(/[.!?…]+["'”’)]*\s+|\n+/).map((sentence) => wordsIn(sentence).length));
  const missing = targets.filter((word) => !new RegExp('(^|[^a-z])' + word + '([^a-z]|$)', 'i').test(text));
  const share = counted.length ? [...hard.values()].reduce((sum, count) => sum + count, 0) / counted.length : 0;
  return { words: counted.length, hard: [...hard].sort((a, b) => b[1] - a[1]).map(([word]) => word), share, longest, missing, ok: share <= MOST_HARD && longest <= reach.sentence && !missing.length };
}
/** Lower is better: a missing target weighs most, then rare words, then long sentences. */
export const roughness = (fit: ArticleFit, reach: Reach) => fit.missing.length + Math.max(0, fit.share - MOST_HARD) * 10 + Math.max(0, fit.longest - reach.sentence) / 40;
/** What to tell the author, in its own terms. */
export function complaints(fit: ArticleFit, reach: Reach): string[] {
  return [
    ...(fit.missing.length ? [`These target words are missing in their exact form: ${fit.missing.join(', ')}.`] : []),
    ...(fit.share > MOST_HARD ? [`Too many words this learner probably does not know. Replace these with common ones, or make their meaning clear from the sentence: ${fit.hard.slice(0, 20).join(', ')}.`] : []),
    ...(fit.longest > reach.sentence ? [`The longest sentence has ${fit.longest} words. Keep every sentence under ${reach.sentence} words.`] : []),
  ];
}
