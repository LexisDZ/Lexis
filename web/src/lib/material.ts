/**
 * The learner's own text: what somebody shared to the app, pasted, or photographed. The device picks the words worth
 * learning from it, with the sentence each one stands in; the text itself becomes an article to read afterwards.
 */
import { cleanJson } from './agent-learning-contracts';
import { emptyExtension } from './learning-extension';
import { approveWord, importCatalog, saveReading } from './learning-hub';
import { inflected, WORDS } from './local-content';
import { readLocalState } from './local-store';
import { loadDictionary, sentenceAt, wordsIn } from './lookup';
import { runAgent } from './model-connection';
import { rankBand, screenWords, senseParts, isGrounded } from './word-screening';

export const MAX_MATERIAL = 50000;
/** Stands in when there is no address. Must be http(s): installed versions check that, and would refuse a whole backup over it. */
export const OWN_TEXT = 'https://localhost/own-text';
export interface MaterialWord { word: string; phonetic: string; meaning_zh: string; senses: string[]; sentence: string; }
/** The first dictionary line, cut to what fits on a card. */
const shortMeaning = (senses: string[]) => senseParts(senses[0]).slice(0, 3).join('；') || senses[0].slice(0, 60);
export async function pickWords(text: string, count = 10): Promise<MaterialWord[]> {
  const state = await readLocalState(), dictionary = await loadDictionary(), extension = state.extension ?? emptyExtension();
  const tokens = wordsIn(text), small = new Set(tokens.filter((token) => /^[a-z]/.test(token))), times = new Map<string, number>(), first = new Map<string, string>();
  for (const token of tokens) {
    // A word only ever written with a capital is a name.
    if (/^[A-Z]/.test(token) && !small.has(token.toLowerCase())) continue;
    const key = token.toLowerCase();
    times.set(key, (times.get(key) ?? 0) + 1);
    if (!first.has(key)) first.set(key, token);
  }
  const band = rankBand(extension.profile.level, state.attempts, dictionary, extension.placement?.words), active = new Set(state.batches.flatMap((batch) => batch.words));
  // Words far below the learner's level are known; a short text is no reason to teach them.
  const rankOf = (word: string) => dictionary.ranks.get(dictionary.forms.get(word) ?? '') ?? dictionary.ranks.get(word) ?? Infinity;
  const proposed = [...times].filter(([word]) => rankOf(word) >= band.floor * 0.6).sort((a, b) => b[1] - a[1] || (dictionary.ranks.get(a[0]) ?? 1e6) - (dictionary.ranks.get(b[0]) ?? 1e6)).map(([word]) => { const base = dictionary.forms.get(word); return base && dictionary.ranks.has(base) && inflected(base).test(word) ? base : word; });
  const { chosen } = screenWords(proposed, { dictionary, band, count, library: new Set([...WORDS.map((card) => card.word), ...Object.keys(extension.known ?? {})]), learning: WORDS.filter((card) => active.has(card.word)) });
  return chosen.map((entry) => {
    const at = text.search(inflected(entry.word)), sentence = at < 0 ? '' : sentenceAt(text, at)?.text.replace(/\s+/g, ' ') ?? '';
    return { word: entry.word, phonetic: entry.phonetic, meaning_zh: shortMeaning(entry.senses), senses: entry.senses, sentence: sentence.length <= 300 ? sentence : '' };
  });
}
/** With a model: the listed sense each word has in this text. Anything not in the dictionary is ignored. */
export async function sensesInText(words: MaterialWord[]): Promise<MaterialWord[]> {
  if (!words.length) return words;
  const input = JSON.stringify({ task: 'For each word pick the dictionary sense it has in its sentence. Return JSON only.', words: words.map(({ word, senses, sentence }) => ({ word, dictionary_senses: senses, sentence })), rules: ['meaning_zh: one to three senses copied from dictionary_senses, joined with ；.'], output_contract: { words: [{ word: 'the word', meaning_zh: '释义' }] } });
  const read = (raw: string) => { const list = JSON.parse(cleanJson(raw))?.words; if (!Array.isArray(list)) throw Error('格式不符'); return new Map(list.map((item: { word?: string; meaning_zh?: string }) => [item?.word, item?.meaning_zh])); };
  const picked = read((await runAgent('content_compiler', input, (raw) => { try { read(raw); return true; } catch { return false; } })).text);
  return words.map((item) => { const meaning = picked.get(item.word); return typeof meaning === 'string' && meaning.length <= 100 && isGrounded(meaning, item) ? { ...item, meaning_zh: meaning.trim() } : item; });
}
/** Saves the text and puts the ticked words, whose meanings were on screen, into learning. Returns the article's id. */
export async function saveMaterial(title: string, text: string, words: MaterialWord[], source = ''): Promise<string> {
  const reading = await saveReading({ title: title.trim().slice(0, 200) || '我的文章', text: text.trim().slice(0, MAX_MATERIAL), source_url: /^https?:\/\//.test(source.trim()) ? source.trim() : OWN_TEXT, license: '用户自行添加，仅在本机使用', version: '1' });
  if (words.length) {
    const dictionary = await loadDictionary();
    await importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: dictionary.source_url, license: dictionary.license, version: dictionary.version, words: words.map((item) => ({ word: item.word, phonetic: item.phonetic, meaning_zh: item.meaning_zh, topics: [title.trim().slice(0, 80) || '我的文章'], ...(inflected(item.word).test(item.sentence) ? { example: item.sentence } : {}) })) }));
    for (const item of words) await approveWord(item.word);
  }
  return reading.id;
}
/** Splits a shared text into a title, an address and the body, as far as that can be told. */
export function readShared(raw: string): { title: string; text: string; url: string } {
  const url = raw.match(/https?:\/\/\S+/)?.[0] ?? '', text = raw.replace(url, '').trim(), [head, ...rest] = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const titled = head && rest.length && head.length <= 120 && !/[.!?]$/.test(head);
  return { title: titled ? head : (wordsIn(text).slice(0, 6).join(' ') || '我的文章'), text: titled ? rest.join('\n') : text, url };
}
/** Shrinks a photo and has the connected model copy the English out of it. */
export async function readPhoto(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file), scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
  const result = await runAgent('reading_tutor', 'Copy all English text in this picture exactly, paragraph by paragraph, without page numbers, headers or notes of your own. If there is no English text, answer NONE.', (raw) => raw.trim().length > 0, 90000, { mime: 'image/jpeg', data });
  const text = result.text.trim();
  if (text === 'NONE' || wordsIn(text).length < 3) throw Error('照片里没有找到英文。');
  return text;
}
