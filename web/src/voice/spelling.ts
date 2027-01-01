/**
 * How a word nobody has listed is probably read: for every letter the sounds it has in the dictionary, given the letters
 * around it. `build-pronunciation.mjs` counts them into a sorted table; 6 of 10 unseen words come out exactly right.
 */
export const find = (table: string, key: string): string | undefined => {
  let low = 0, high = table.length;
  while (low < high) {
    const middle = (low + high) >> 1, start = middle ? table.lastIndexOf('\n', middle - 1) + 1 : 0, tab = table.indexOf('\t', start), here = table.slice(start, tab), next = table.indexOf('\n', tab), end = next < 0 ? table.length : next;
    if (here === key) return table.slice(tab + 1, end);
    if (key < here) high = start; else low = end + 1;
  }
};
/** From the letter alone to its wider and wider surroundings. `last` is what the letter before gave, `set` whether the main stress is placed. */
export function contexts(word: string, at: number, last: string, set: boolean): string[] {
  const near = (step: number) => word[at + step] ?? (at + step === -1 || at + step === word.length ? '#' : ''), path = [word[at]];
  for (const part of [near(1), Number(set) + near(-1), near(2), last, near(-2), near(3), near(-3)]) path.push(path.at(-1) + ',' + part);
  return path;
}
type Counts = Array<[string, number]>;
const counts = (table: string, key: string): Counts | undefined => find(table, key)?.split(' ').map((part) => { const at = part.lastIndexOf('='); return [part.slice(0, at), Number(part.slice(at + 1))]; });
const WIDTH = 6;
export function guess(table: string, word: string): string | null {
  let paths = [{ sounds: '', last: '', set: false, score: 0 }];
  for (let at = 0; at < word.length; at++) {
    const next: typeof paths = [];
    for (const path of paths) {
      let mixed = new Map<string, number>();
      for (const key of contexts(word, at, path.last, path.set)) {
        const found = counts(table, key);
        if (!found) break;
        const total = found.reduce((sum, [, count]) => sum + count, 0), kinds = mixed.size ? found.length : 0, wider = new Map([...mixed].map(([sounds, share]) => [sounds, share * kinds / (total + kinds)]));
        for (const [sounds, count] of found) wider.set(sounds, (wider.get(sounds) ?? 0) + count / (total + kinds));
        mixed = wider;
      }
      for (const [sounds, share] of mixed) if (!(path.set && sounds.includes('ˈ'))) next.push({ sounds: path.sounds + sounds, last: sounds, set: path.set || sounds.includes('ˈ'), score: path.score + Math.log(share) });
    }
    paths = next.sort((a, b) => b.score - a.score).slice(0, WIDTH);
  }
  return (paths.find((path) => path.set) ?? null)?.sounds ?? null;
}
/** Whether these sounds can come from these letters at all. Catches a reading that belongs to another word. */
export function fits(table: string, word: string, sounds: string): boolean {
  const plain = (text: string) => text.replace(/[ˈˌː]/g, ''), wanted = plain(sounds), spelt = word.toLowerCase().replace(/[^a-z]/g, '');
  // Hardly any word is written with more than two and a half letters for a sound.
  if (wanted.length < spelt.length * .4) return false;
  let reach = new Map([[0, 0]]);
  for (const letter of spelt) {
    const seen = counts(table, letter) ?? [], total = seen.reduce((sum, [, count]) => sum + count, 0), options = new Set(seen.filter(([, count]) => count > total * .002).map(([given]) => plain(given))), next = new Map<number, number>();
    const go = (to: number, odd: number) => { if (odd <= 1 && odd < (next.get(to) ?? 9)) next.set(to, odd); };
    for (const [from, odd] of reach) {
      for (const given of options) if (wanted.startsWith(given, from)) go(from + given.length, odd);
      go(from, odd + 1); go(Math.min(wanted.length, from + 1), odd + 1);
    }
    reach = next;
  }
  return reach.has(wanted.length);
}
