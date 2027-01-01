/**
 * What the phone's recogniser understood, laid over the sentence that was to be read. It can only say "not heard":
 * noise, a quiet voice or the recogniser itself may be the reason, so nothing here is called a mistake.
 */
import { wordsIn } from './lookup';

export interface SaidWord { text: string; heard: boolean; }
const SAME: Record<string, string> = { "i'm": 'i am', "it's": 'it is', "don't": 'do not', "can't": 'can not', cannot: 'can not', "won't": 'will not', "didn't": 'did not', "doesn't": 'does not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "haven't": 'have not', "hasn't": 'has not', "couldn't": 'could not', "wouldn't": 'would not', "shouldn't": 'should not', "you're": 'you are', "we're": 'we are', "they're": 'they are', "i've": 'i have', "i'll": 'i will', "that's": 'that is', "let's": 'let us', "he's": 'he is', "she's": 'she is', "there's": 'there is', "what's": 'what is', "you'll": 'you will', "we'll": 'we will' };
const NUMBERS: Record<string, string> = { '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten', '11': 'eleven', '12': 'twelve' };
const sounds = (word: string) => { const lower = word.toLowerCase().replace(/’/g, "'"); return (SAME[lower] ?? NUMBERS[lower] ?? lower).split(/[\s-]+/); };
/** Each word of `sentence` with whether it was heard, in order: the longest common run of both texts. */
export function compareSpoken(sentence: string, heard: string): SaidWord[] {
  const words = wordsIn(sentence), wanted = words.flatMap((word, at) => sounds(word).map((sound) => ({ sound, at }))), got = (heard.match(/[A-Za-z0-9]+(?:[-'’][A-Za-z]+)*/g) ?? []).flatMap(sounds);
  const table = Array.from({ length: wanted.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  for (let i = wanted.length - 1; i >= 0; i--) for (let j = got.length - 1; j >= 0; j--) table[i][j] = wanted[i].sound === got[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const missed = new Set<number>();
  for (let i = 0, j = 0; i < wanted.length;) {
    if (j < got.length && wanted[i].sound === got[j]) { i++; j++; } else if (j < got.length && table[i][j + 1] >= table[i + 1][j]) j++; else { missed.add(wanted[i].at); i++; }
  }
  return words.map((text, at) => ({ text, heard: !missed.has(at) }));
}
