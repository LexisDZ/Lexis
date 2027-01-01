/** Words that no dictionary of the voice has: the learner's own model says how they are built or read, the device checks it. */
import { cleanJson } from './agent-learning-contracts';
import { loadModelConfig, runAgent } from './model-connection';
import { teachSounds, type Taught } from './voice';

const ASKED = 'lexis-asked-sounds', MOST = 20;
const word = (value: unknown): value is string => typeof value === 'string' && /^[a-z]{2,40}$/i.test(value);
const signs = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 80;
export function soundsPrompt(words: string[]): string {
  return JSON.stringify({
    task: 'Say how these English words are read aloud. They are missing from a pronunciation dictionary: rare, new or made-up words and names. Return JSON only.', words,
    rules: ['parts: only when the word is made of two or more ordinary English words, those words in order, spelt as they stand in it; joined together they must give the word exactly. Otherwise leave it out.', 'gb and us: the usual reading in IPA, British and American, one main stress ˈ before its syllable, no slashes.', 'For a made-up word give the reading most speakers would choose from the spelling.', 'One item for every word, in the order given.'],
    output_contract: { words: [{ word: 'roommate', parts: ['room', 'mate'], gb: 'ˈruːmmeɪt', us: 'ˈruːmmeɪt' }] },
  });
}
export function parseSounds(raw: string, asked: string[]): Taught[] {
  const value = JSON.parse(cleanJson(raw)), wanted = new Set(asked.map((item) => item.toLowerCase()));
  if (!Array.isArray(value?.words)) throw Error('读音格式无效。');
  const good = (value.words as Array<Record<string, unknown>>).filter((item) => word(item?.word) && wanted.has(item.word.toLowerCase()) && signs(item.gb) && signs(item.us));
  if (!good.length) throw Error('读音格式无效。');
  return good.map((item) => ({ word: (item.word as string).toLowerCase(), gb: item.gb as string, us: item.us as string, ...(Array.isArray(item.parts) && item.parts.length > 1 && item.parts.every(word) ? { parts: item.parts as string[] } : {}) }));
}
const asked = (): string[] => { try { const saved = JSON.parse(localStorage.getItem(ASKED) ?? '[]'); return Array.isArray(saved) ? saved.filter((item) => typeof item === 'string') : []; } catch { return []; } };
const waiting = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** Collected for a moment, asked about together and only once each. `learnt` hears which words can be read now. */
export function findSounds(words: string[], learnt: (words: string[]) => void = () => {}): void {
  const before = new Set(asked());
  for (const item of words) if (word(item) && !before.has(item.toLowerCase())) waiting.add(item.toLowerCase());
  if (!waiting.size) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const batch = [...waiting].slice(0, MOST);
    batch.forEach((item) => waiting.delete(item));
    try {
      if (!(await loadModelConfig()).enabled) return;
      const result = await runAgent('content_compiler', soundsPrompt(batch), (text) => { try { return parseSounds(text, batch).length > 0; } catch { return false; } });
      const taught = await teachSounds(parseSounds(result.text, batch));
      try { localStorage.setItem(ASKED, JSON.stringify([...asked(), ...batch].slice(-400))); } catch { /* Asked again another day. */ }
      if (taught.length) learnt(taught);
    } catch { /* Optional: the system voice reads the word meanwhile. */ }
    if (waiting.size) findSounds([], learnt);
  }, 1500);
}
