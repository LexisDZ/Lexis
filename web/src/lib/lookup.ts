/**
 * Offline tap-to-translate: word and sentence boundaries in running text, and
 * lookups in the bundled ECDICT subset. Pure apart from the lazy dictionary import.
 */
export interface LookupPack { format: string; source_url: string; license: string; version: string; count: number; entries: string; forms: string; }
export interface DictionaryEntry { word: string; phonetic: string; senses: string[]; }
export interface Dictionary { source_url: string; license: string; version: string; entries: Map<string, [string, string]>; forms: Map<string, string>; /** Upstream frequency rank, 1 = most common. */ ranks: Map<string, number>; }
export interface TextSpan { start: number; end: number; text: string; }

const WORD = /[A-Za-z]+(?:[-'’][A-Za-z]+)*/g;
// CJK text and full-width punctuation end an English run, as a line break does.
const CJK = /[　-〿㐀-鿿＀-￯]/;
const CLOSERS = '"\'”’)]';
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'vs', 'etc', 'e.g', 'i.e', 'no', 'fig', 'jr', 'sr']);
// Too common to be worth a gloss row under a sentence.
export const FUNCTION_WORDS = new Set('a an the of to in on at by for with from and or but if as is am are was were be been being it its this that these those i you he she we they me him her us them my your his our their do does did not no so than then there here have has had will would can could may might shall should must'.split(' '));

export function parseDictionary(pack: LookupPack): Dictionary {
  if (pack?.format !== 'lexis.lookup-dictionary.v1' || typeof pack.entries !== 'string' || typeof pack.forms !== 'string') throw new Error('查词词典格式无效。');
  const entries = new Map<string, [string, string]>(), ranks = new Map<string, number>();
  for (const line of pack.entries.split('\n')) {
    const [word, phonetic, text, rank] = line.split('\t');
    if (word && text) entries.set(word, [phonetic, text]);
    if (Number(rank) > 0) ranks.set(word, Number(rank));
  }
  const forms = new Map<string, string>();
  for (const line of pack.forms.split('\n')) {
    const [form, lemma] = line.split('\t');
    if (form && lemma) forms.set(form, lemma);
  }
  return { source_url: pack.source_url, license: pack.license, version: pack.version, entries, forms, ranks };
}

const PLAIN: Record<string, string> = { 'ә': 'ə', '@': 'ə', 'є': 'e', 'ε': 'e', 'ɛ': 'e', '^': 'ɡ', g: 'ɡ', ':': 'ː', "'": 'ˈ', 'ˊ': 'ˈ', ',': 'ˌ', '.': 'ˌ' };
/** Upstream writes these with the sound of "think". */
const VOICED = new Set('the this that these those they them their theirs there then than though thus therefore with within without'.split(' '));
const PAIRS: Array<[RegExp, string]> = [[/əː/g, 'ɜː'], [/[ɒɔ]ː/g, 'ɔː'], [/ei/g, 'eɪ'], [/ai/g, 'aɪ'], [/[ɒɔ]i/g, 'ɔɪ'], [/au/g, 'aʊ'], [/[əo]u/g, 'əʊ'], [/iə/g, 'ɪə'], [/uə/g, 'ʊə'], [/ɔ(?![ɪː])/g, 'ɒ']];
/**
 * The dictionary's pronunciation in the symbols of today's textbooks: 'sә:vis becomes ˈsɜːvɪs. Half of its entries use
 * an older set and typewriter signs. Only the first variant is kept; an entry that holds just an ending gives nothing.
 */
export function modernPhonetic(raw: string, word = ''): string {
  // The words that came with the app bring today's symbols and their own slashes.
  if (/^\s*\/.*\/\s*$/.test(raw)) return raw.replace(/\//g, '').trim();
  let text = raw.replace(/(?!^)[,.](?=\s*['ˈ-]).*$/, '').replace(/[\\?]/g, '').replace(/[（(\[][^)）\]]*[)）\]]/g, '').split(/[;；=]|[,.]\s/)[0].replace(/,[^,'ˈ]*-\s*$/, '').trim();
  if (!text || /[-㐀-鿿]/.test(text[0]) || /[㐀-鿿]/.test(text)) return '';
  text = [...text].map((char) => PLAIN[char] ?? char).join('');
  if (VOICED.has(word.toLowerCase())) text = text.replace('θ', 'ð');
  for (const [pattern, sound] of PAIRS) text = text.replace(pattern, sound);
  // The short vowels last: a long or double one was taken care of above. A final one keeps its sign, as in ˈsɪti.
  return text.replace(/i(?!ː|$|[ -])/g, 'ɪ').replace(/u(?!ː)/g, 'ʊ').replace(/ˌ+$/, '');
}
/** A dictionary line cut down to what can be asked: up to three senses, without labels. Short entries stay as they are. */
export function briefMeaning(text: string): string {
  if (text.length <= 20 && !/[a-z]+\.|\[|[,，]/.test(text)) return text;
  const parts = [...new Set(text.replace(/\\n/g, '\n').split(/[\n,，;；、/]/).filter((part) => !/^\s*\[/.test(part)).map((part) => part.replace(/\[[^\]]*\]|[(（][^)）]*[)）]|\b[a-z]+\./g, '').trim()).filter((part) => /[㐀-鿿]/.test(part)))];
  let brief = '';
  for (const part of parts.slice(0, 3)) { if (brief && brief.length + part.length > 18) break; brief += (brief ? '；' : '') + part; }
  return brief || text;
}

let loading: Promise<Dictionary> | null = null;
/** Loaded on first use as its own bundle chunk; never fetched over the network. */
export function loadDictionary(): Promise<Dictionary> {
  loading ??= import('./ecdict-lookup.json')
    .then((module) => parseDictionary(((module as { default?: LookupPack }).default ?? module) as LookupPack))
    .catch((error) => { loading = null; throw error; });
  return loading;
}

function entry(dictionary: Dictionary, word: string): DictionaryEntry | null {
  const hit = dictionary.entries.get(word);
  return hit ? { word, phonetic: hit[0], senses: hit[1].split('\\n') } : null;
}
function find(dictionary: Dictionary, token: string): DictionaryEntry | null {
  const lower = token.toLowerCase();
  return entry(dictionary, token) ?? entry(dictionary, lower) ?? entry(dictionary, lower[0].toUpperCase() + lower.slice(1)) ?? entry(dictionary, token.toUpperCase());
}
/** Regular endings, tried only when upstream lists no form link. Every guess must itself be a headword. */
function stems(lower: string): string[] {
  const out: string[] = [];
  const cut = (ending: string, ...replacements: string[]) => {
    if (lower.length > ending.length + 1 && lower.endsWith(ending)) for (const replacement of replacements) out.push(lower.slice(0, -ending.length) + replacement);
  };
  cut("n't", '');
  cut('ies', 'y'); cut('ves', 'f', 'fe'); cut('es', '', 'e'); cut('s', '');
  cut('ied', 'y'); cut('ed', '', 'e'); cut('ing', '', 'e');
  cut('iest', 'y'); cut('ier', 'y'); cut('est', '', 'e'); cut('er', '', 'e');
  cut('ily', 'y'); cut('ly', '');
  for (const ending of ['ed', 'ing', 'er', 'est']) {
    const base = lower.slice(0, -ending.length);
    if (lower.endsWith(ending) && base.length > 2 && base.at(-1) === base.at(-2)) out.push(base.slice(0, -1));
  }
  return out;
}

/**
 * The tapped form first, then its base form. An empty list means the bundled
 * dictionary has nothing; the caller says so instead of guessing a meaning.
 */
export function lookupWord(dictionary: Dictionary, raw: string): DictionaryEntry[] {
  const token = raw.trim().replace(/’/g, "'").replace(/'s$/i, '');
  if (!token || !/^[A-Za-z]/.test(token)) return [];
  const results: DictionaryEntry[] = [];
  const add = (item: DictionaryEntry | null) => { if (item && !results.some((existing) => existing.word === item.word)) results.push(item); };
  const linked = (form: string) => { const lemma = dictionary.forms.get(form.toLowerCase()); return lemma ? entry(dictionary, lemma) : null; };
  add(find(dictionary, token));
  add(linked(token));
  if (!results.length) for (const stem of stems(token.toLowerCase())) { add(find(dictionary, stem)); if (results.length) break; }
  if (!results.length && token.includes('-')) for (const part of token.split('-')) if (part.length > 1) add(find(dictionary, part) ?? linked(part));
  return results.slice(0, 3);
}

/**
 * The headwords a tapped token can enter the library as, the tapped form first.
 * Upstream links some words to an unrelated base (number → numb, evening → even),
 * so the learner picks; the app never swaps one word for another silently.
 */
export function learnableForms(dictionary: Dictionary, raw: string): DictionaryEntry[] {
  const results = lookupWord(dictionary, raw);
  if (!results.length || (raw.includes('-') && !results[0].word.includes('-'))) return [];
  return results.filter((item) => /^[a-z]+(?:[-'][a-z]+)*$/.test(item.word));
}

/** The English word covering `offset` (a caret position, so the end boundary counts). */
export function wordAt(text: string, offset: number): TextSpan | null {
  for (const match of text.matchAll(WORD)) {
    const start = match.index, end = start + match[0].length;
    if (start > offset) break;
    if (offset <= end) return { start, end, text: match[0] };
  }
  return null;
}

function endsSentence(run: string, index: number): boolean {
  const char = run[index];
  if (!'.!?…'.includes(char)) return false;
  let next = index + 1;
  while (next < run.length && CLOSERS.includes(run[next])) next++;
  if (next < run.length && !/\s/.test(run[next])) return false;
  if (char !== '.') return true;
  const before = run.slice(0, index).match(/[A-Za-z.]+$/)?.[0].toLowerCase() ?? '';
  return !ABBREVIATIONS.has(before) && !/^[a-z]$/.test(before);
}

/** The English sentence around `offset`. Chinese text, line breaks and sentence punctuation all bound it. */
export function sentenceAt(text: string, offset: number): TextSpan | null {
  const position = Math.max(0, Math.min(offset, text.length));
  let runStart = position, runEnd = position;
  while (runStart > 0 && text[runStart - 1] !== '\n' && !CJK.test(text[runStart - 1])) runStart--;
  while (runEnd < text.length && text[runEnd] !== '\n' && !CJK.test(text[runEnd])) runEnd++;
  const run = text.slice(runStart, runEnd), local = position - runStart;
  let start = 0, end = run.length;
  for (let index = 0; index < run.length; index++) {
    if (!endsSentence(run, index)) continue;
    let close = index + 1;
    while (close < run.length && CLOSERS.includes(run[close])) close++;
    if (close <= local) start = close;
    else { end = close; break; }
  }
  while (start < end && !/[A-Za-z0-9"'“‘(\[]/.test(run[start])) start++;
  while (end > start && /[\s:：·•—–-]/.test(run[end - 1])) end--;
  const sentence = run.slice(start, end);
  return /[A-Za-z]/.test(sentence) ? { start: runStart + start, end: runStart + end, text: sentence } : null;
}

export function wordsIn(text: string): string[] { return text.match(WORD) ?? []; }

/** A capital that does not begin a sentence, on a word that is rare or unknown in small letters. */
export function isName(dictionary: Dictionary, sentence: string, token: string): boolean {
  if (!/^[A-Z][a-z]+$/.test(token)) return false;
  const at = sentence.search(new RegExp('\\b' + token + '\\b')), opens = at <= 0 || /[.!?:"“‘(]\s*$/.test(sentence.slice(0, at)), rank = dictionary.ranks.get(token) ?? dictionary.ranks.get(token.toLowerCase()) ?? dictionary.ranks.get(dictionary.forms.get(token.toLowerCase()) ?? '') ?? Infinity;
  return opens ? rank > 20000 : rank > 3000;
}
/** One short gloss per content word, in reading order: the offline stand-in for a sentence translation. */
export function glossSentence(dictionary: Dictionary, sentence: string, limit = 14): Array<{ token: string; word: string; gloss: string }> {
  const seen = new Set<string>(), rows: Array<{ token: string; word: string; gloss: string }> = [];
  for (const token of wordsIn(sentence)) {
    const key = token.toLowerCase();
    // A name in the middle of a sentence has no meaning to gloss, whatever rare word is spelled the same.
    if (seen.has(key) || FUNCTION_WORDS.has(key) || token.length < 2 || isName(dictionary, sentence, token)) continue;
    seen.add(key);
    const results = lookupWord(dictionary, token);
    if (!results.length) continue;
    const best = results[0];
    const gloss = best.senses[0];
    rows.push({ token, word: best.word, gloss: gloss.length > 42 ? gloss.slice(0, 42) + '…' : gloss });
    if (rows.length >= limit) break;
  }
  return rows;
}
