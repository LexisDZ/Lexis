/**
 * Which known-looking word a word is built from, e.g. departure = depart + -ure.
 * A spelling rule confirmed by the dictionary, not etymology: the shorter word must
 * be a headword, at least about as common, and share meaning. Latin and Greek roots
 * are left out because the app has no licensed source for them.
 */
import type { Dictionary } from './lookup';
import { senseParts } from './word-screening';

const SUFFIXES = ['ization', 'ation', 'ition', 'ment', 'ement', 'ness', 'ship', 'hood', 'less', 'ful', 'able', 'ible', 'ance', 'ence', 'ity', 'ion', 'ive', 'ous', 'ial', 'al', 'ist', 'ism', 'ize', 'ise', 'ure', 'ant', 'ent', 'ary', 'ery', 'er', 'or', 'ly', 'th', 'en', 'ic', 'y'];
const PREFIXES = ['counter', 'under', 'inter', 'super', 'trans', 'over', 'anti', 'fore', 'semi', 'self', 'mis', 'dis', 'non', 'pre', 'sub', 'out', 'un', 'in', 'im', 'il', 'ir', 're', 'en', 'co'];
// Characters that appear in glosses of unrelated words and prove nothing about meaning.
const EMPTY = new Set('的地得了者人性物使有不无非能可以为一是在被把所用上下中大小通');

export interface WordBuild { base: string; affix: string; label: string; }

function meaning(dictionary: Dictionary, word: string): Set<string> {
  const text = dictionary.entries.get(word)?.[1] ?? '';
  // Main senses only: later lines and specialist [labels] would match almost anything.
  return new Set(text.split('\\n').filter((line) => !line.startsWith('[')).slice(0, 2).flatMap((line) => senseParts(line).slice(0, 3)).join('').split('').filter((char) => !EMPTY.has(char)));
}

export function wordBuild(dictionary: Dictionary, word: string): WordBuild | null {
  const rank = dictionary.ranks.get(word) ?? 60000;
  const own = meaning(dictionary, word);
  const fits = (base: string, sharedNeeded: number) => {
    const baseRank = dictionary.ranks.get(base);
    if (base.length < 3 || !baseRank || baseRank > rank * 4) return false;
    let shared = 0;
    for (const char of meaning(dictionary, base)) if (own.has(char)) shared++;
    return shared >= sharedNeeded;
  };
  for (const suffix of SUFFIXES) {
    if (!word.endsWith(suffix)) continue;
    const stem = word.slice(0, -suffix.length);
    const bases = [stem, stem + 'e', ...(suffix === 'ly' ? [stem + 'le'] : []), ...(stem.endsWith('i') ? [stem.slice(0, -1) + 'y'] : []), ...(stem.at(-1) === stem.at(-2) ? [stem.slice(0, -1)] : [])];
    // Short stems match by accident, so three letters are never enough on their own.
    const base = bases.find((item) => item !== word && item.length >= 4 && fits(item, 1)) ?? (['er', 'ful', 'less', 'ly'].includes(suffix) ? bases.find((item) => item.length === 3 && fits(item, 2)) : undefined);
    if (base) return { base, affix: '-' + suffix, label: `${base} + -${suffix}` };
  }
  for (const prefix of PREFIXES) {
    if (!word.startsWith(prefix)) continue;
    const base = word.slice(prefix.length);
    if (base.length >= 4 && fits(base, 1)) return { base, affix: prefix + '-', label: `${prefix}- + ${base}` };
  }
  return null;
}
