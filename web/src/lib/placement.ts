/**
 * The two-minute check: an English word, four meanings, and "don't know". Recognition only, from bands of a frequency
 * list, so the result is a rough count of common words and never a level or an exam score.
 */
import bank from './placement.json';
import { markKnown } from './local-runtime';
import { emptyExtension, type Placement } from './learning-extension';
import { localTransaction } from './local-store';

export interface Question { band: number; word: string; answer: string; options: string[]; }
interface Band { from: number; to: number; words: string[][]; }
const BANDS = bank.bands as Band[];
const PER_BAND = 6;
/** Four choices give one right answer in four by luck; "don't know" makes real guesses rarer than that. */
const LUCK = 0.25;

const shuffle = <T,>(list: T[], random: () => number): T[] => { const copy = [...list]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; };
export function bandQuestions(band: number, random: () => number = Math.random): Question[] {
  const near = [...BANDS[band].words, ...(BANDS[band - 1]?.words ?? []), ...(BANDS[band + 1]?.words ?? [])];
  return shuffle(BANDS[band].words, random).slice(0, PER_BAND).map(([word, answer]) => {
    // Wrong choices of the same kind of word, so the ending of the Chinese does not give the answer away.
    const kind = (meaning: string) => meaning.endsWith('的'), others = shuffle(near.map(([, meaning]) => meaning).filter((meaning) => meaning !== answer), random);
    const wrong = [...others.filter((meaning) => kind(meaning) === kind(answer)), ...others].filter((meaning, at, all) => all.indexOf(meaning) === at).slice(0, 3);
    return { band, word, answer, options: shuffle([answer, ...wrong], random) };
  });
}
/** Where somebody starts, by how they describe themselves. */
export function firstBand(level: string): number { return ({ 刚开始: 0, 能读简单句: 1, 能读短文: 2, 能表达复杂观点: 3 } as Record<string, number>)[level] ?? 1; }

export type Answers = Array<{ band: number; word: string; right: boolean }>;
/** Up while most of a band is known, down while little is; null when both edges are found. */
export function nextBand(answers: Answers): number | null {
  const share = (band: number) => { const mine = answers.filter((item) => item.band === band); return mine.length ? mine.filter((item) => item.right).length / mine.length : null; };
  const asked = BANDS.map((_, band) => band).filter((band) => share(band) !== null), low = Math.min(...asked), high = Math.max(...asked);
  if (share(high)! >= 0.6 && high + 1 < BANDS.length) return high + 1;
  if (share(low)! < 0.8 && low > 0) return low - 1;
  return null;
}
/** Known share of each band times its size; bands below the lowest one asked count as known, those above the highest as not. */
export function estimateWords(answers: Answers): number {
  const asked = answers.map((item) => item.band), low = Math.min(...asked);
  const total = BANDS.reduce((sum, band, at) => {
    const mine = answers.filter((item) => item.band === at), size = band.to - band.from + 1;
    if (!mine.length) return sum + (at < low ? size : 0);
    const right = mine.filter((item) => item.right).length / mine.length;
    return sum + size * Math.max(0, (right - LUCK * (1 - right)) );
  }, 0);
  return Math.max(100, Math.round(total / 100) * 100);
}
/** Keeps the count and marks the words answered right as known. */
export async function savePlacement(answers: Answers): Promise<Placement> {
  const placement: Placement = { at: new Date().toISOString(), words: estimateWords(answers), asked: answers.length, right: answers.filter((item) => item.right).length };
  await localTransaction(true, (state) => { const extension = state.extension ?? emptyExtension(); extension.placement = placement; state.extension = extension; });
  await markKnown(answers.filter((item) => item.right).map((item) => item.word));
  return placement;
}
