/**
 * Whether a typed answer that is not the expected word is the same word spelled
 * another way, or the word with one letter wrong. The dictionary decides: "adopt"
 * typed for "adapt" is another word, "adpat" is a slip.
 */
import { loadDictionary, type Dictionary } from './lookup';
import { looksAlike, senseParts } from './word-screening';

export type Spelling = 'same' | 'slip' | 'other';
/** British spellings to American ones. Loose on purpose: a match must also share a dictionary sense. */
const REGIONAL: Array<[RegExp, string]> = [
  [/ys(e|ed|es|er|ers|ing)$/, 'yz$1'], [/is(e|ed|es|er|ers|ing|ation|ations)$/, 'iz$1'],
  [/our/, 'or'], [/tre(s?)$/, 'ter$1'], [/bre(s?)$/, 'ber$1'], [/ogue(s?)$/, 'og$1'], [/ence(s?)$/, 'ense$1'], [/ll(ed|ing|er|ers)$/, 'l$1'],
];
const american = (word: string) => REGIONAL.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), word);
const ENDING = /^(?:s|es|d|ed|ing)$/;

/** The regular ending `form` adds to `word`, also after a dropped e or a doubled letter; empty when it does not. */
function inflects(word: string, form: string): boolean {
  if (form.startsWith(word)) return ENDING.test(form.slice(word.length)) || ['ed', 'ing'].some((ending) => form === word + word.at(-1) + ending);
  if (word.endsWith('e')) return form === word.slice(0, -1) + 'ing';
  return word.endsWith('y') && ['ies', 'ied'].some((ending) => form === word.slice(0, -1) + ending);
}
/** Cheap test first, so that the dictionary is loaded only for an answer that could count. */
function comparable(word: string, answer: string): boolean {
  return american(word) === american(answer) || inflects(word, answer) || (word.length >= 5 && looksAlike(word, answer));
}
export function compareSpelling(dictionary: Dictionary, word: string, answer: string): Spelling {
  if (word === answer) return 'same';
  const own = dictionary.entries.get(answer), target = dictionary.entries.get(word);
  const senses = own && target ? senseParts(own[1]) : [];
  const shared = Boolean(target) && senseParts(target![1]).some((sense) => senses.includes(sense));
  if (own && shared && american(word) === american(answer)) return 'same';
  // Of the regular endings only -ing is also linked to unrelated words (evening → even), so there the meanings must agree.
  if (inflects(word, answer) && dictionary.forms.get(answer) === word && (!own || shared || !answer.endsWith('ing'))) return 'same';
  if (own || dictionary.forms.has(answer)) return 'other';
  return word.length >= 5 && looksAlike(word, answer) ? 'slip' : 'other';
}
/** Needs only bundled data. Without the dictionary nothing is excused, as before. */
export async function checkSpelling(word: string, answer: string): Promise<Spelling> {
  if (!comparable(word, answer)) return 'other';
  try { return compareSpelling(await loadDictionary(), word, answer); } catch { return 'other'; }
}
