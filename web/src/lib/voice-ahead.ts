/** The words of today and tomorrow as clips before they are needed: planned for today, coming back, then new in the library. */
import { getLearningHub } from './learning-hub';
import { dateAfter } from './local-content';
import { makeAhead, whenUnknown, type Say } from './voice';
import { findSounds } from './word-sounds';

const WORDS = 60;
export async function comingWords(): Promise<Say[]> {
  const hub = await getLearningHub(), { extension } = hub, known = extension.known ?? {}, card = new Map(hub.words.map((word) => [word.word, word])), met = new Set(hub.attempts.map((attempt) => attempt.word));
  const due = Object.values(hub.progress).filter((item) => item.due_at <= dateAfter(1)).sort((a, b) => a.due_at.localeCompare(b.due_at)).map((item) => item.word);
  // The latest additions stand last in the library, whoever added or imported them.
  const fresh = hub.words.filter((word) => !met.has(word.word)).map((word) => word.word).reverse();
  return [...new Set([...(extension.lesson?.words ?? []), ...due, ...fresh])].filter((word) => card.has(word) && !Object.hasOwn(known, word)).slice(0, WORDS)
    .flatMap((word): Say[] => { const { example } = card.get(word)!; return [{ text: word, inside: example || undefined }, ...(example ? [{ text: example }] : [])]; });
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** Waits until the start or the change that called it has settled. */
export function voiceAhead(delay = 4000): void {
  clearTimeout(timer);
  timer = setTimeout(() => { comingWords().then(makeAhead).catch(() => {}); }, delay);
}
whenUnknown((words) => findSounds(words, () => voiceAhead(500)));
