/**
 * The app's own voice: Paradee 8M, run by ONNX Runtime in a worker, so that nothing on screen waits for it.
 * Text goes in, a finished clip comes out; clips of words are kept on the device. Nothing here touches the network
 * beyond the app's own files. `web/scripts/prepare-voice.mjs` turns this into plain JavaScript in `public/voice`.
 */
import type * as Ort from 'onnxruntime-web';
import { fromIpa } from './ipa';
import { pronouncer, type Pronouncer } from './pronounce';
import { fits } from './spelling';

export interface Say { text: string; /** A sentence with the word in it: it decides between two readings. */ inside?: string; }
export type VoiceName = 'bf_isabella' | 'bm_fable' | 'af_heart' | 'am_puck';
export interface Style { voice: VoiceName; speed: number; }
/** What the learner's model says about a word: how it is built, and its signs in both accents. */
export interface Taught { word: string; parts?: string[]; gb?: string; us?: string; }
export type Request =
  | { id: number; type: 'say'; say: Say; style: Style; /** Read a word on its own from its spelling, when no other voice can. */ guess?: boolean; /** Keep the clip for the next time. */ keep?: boolean }
  | { id: number; type: 'teach'; words: Taught[] }
  | { type: 'ahead'; items: Say[]; style: Style; /** Before the ones already waiting, instead of in their place. */ next?: boolean }
  | { type: 'drop' };
export type Reply =
  | { id: number; ok: true; pcm: Int16Array; guessed: string[] }
  | { id: number; ok: false; reason: 'unknown' | 'unreadable' | 'dropped' | 'failed'; words?: string[] }
  | { id: number; taught: string[] }
  | { type: 'unknown'; words: string[] };

const RATE = 24000, LONGEST = 510, CLIPS = 500, DAY = 86_400_000;
/** Part of every key: a change of the model, the dictionaries or the rules must not leave old clips in use. */
const VERSION = 1;
const scope = self as unknown as { postMessage(message: Reply, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<Request>) => void) | null };
const here = (file: string) => new URL('./' + file, import.meta.url).href;
async function load(file: string): Promise<Response> { const response = await fetch(here(file)); if (!response.ok) throw Error(file + ' ' + response.status); return response; }

// ---- What is kept on the device: clips, and the sounds of words a dictionary lacks.
const wait = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => { request.onsuccess = () => done(request.result); request.onerror = () => failed(request.error); });
interface Clip { pcm: Int16Array; guessed: string[]; used: number; }
interface Sounds { gb?: string; us?: string; }
let opened: Promise<IDBDatabase | null> | null = null;
function store(): Promise<IDBDatabase | null> {
  return opened ??= new Promise((done) => {
    const request = indexedDB.open('lexis-voice', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('clips').createIndex('used', 'used'); request.result.createObjectStore('sounds'); };
    request.onsuccess = () => done(request.result);
    // Without a store everything still works, only not faster the second time.
    request.onerror = request.onblocked = () => done(null);
  });
}
async function kept(key: string): Promise<Clip | null> {
  const base = await store();
  if (!base) return null;
  const clips = base.transaction('clips').objectStore('clips'), clip = await wait(clips.get(key)).catch(() => null) as Clip | null;
  if (clip && Date.now() - clip.used > DAY) base.transaction('clips', 'readwrite').objectStore('clips').put({ ...clip, used: Date.now() }, key);
  return clip ?? null;
}
let written = 0;
async function keep(key: string, clip: Clip): Promise<void> {
  const base = await store();
  if (!base) return;
  const clips = base.transaction('clips', 'readwrite').objectStore('clips');
  clips.put(clip, key);
  if (written++ % 40) return;
  let over = await wait(clips.count()) - CLIPS;
  if (over <= 0) return;
  const cursor = clips.index('used').openKeyCursor();
  cursor.onsuccess = () => { const at = cursor.result; if (at && over-- > 0) { clips.delete(at.primaryKey); at.continue(); } };
}
async function forget(words: string[]): Promise<void> {
  const base = await store();
  if (!base) return;
  const clips = base.transaction('clips', 'readwrite').objectStore('clips'), cursor = clips.openCursor();
  cursor.onsuccess = () => { const at = cursor.result; if (at) { if ((at.value as Clip).guessed.some((word) => words.includes(word))) at.delete(); at.continue(); } };
}

// ---- The model and the dictionaries, each loaded when it is first needed.
type Engine = { ort: typeof Ort; session: Ort.InferenceSession; signs: Record<string, number>; voices: string[] };
let engine: Promise<Engine> | null = null;
const voice = () => engine ??= (async () => {
  const [ort, setup, model] = await Promise.all([import(/* webpackIgnore: true */ here('ort.js')) as Promise<typeof Ort>, load('voice.json').then((file) => file.json()), load('paradee_int8.onnx').then((file) => file.arrayBuffer())]);
  // One thread: more need headers that neither the Android shell nor a plain web server sends.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: here('ort-wasm.js'), wasm: here('ort-wasm.wasm') };
  return { ort, session: await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }), signs: setup.vocab, voices: setup.voices };
})().catch((error) => { engine = null; throw error; });
type Accent = { reader: Pronouncer; words: Pronouncer; letters: string; learned: Map<string, string> };
const accents = new Map<string, Promise<Accent>>();
function accent(name: 'gb' | 'us'): Promise<Accent> {
  let loading = accents.get(name);
  if (!loading) accents.set(name, loading = (async () => {
    const [words, letters, base] = await Promise.all([load(name + '.txt').then((file) => file.text()), load(name + '-letters.txt').then((file) => file.text()), store()]), learned = new Map<string, string>(), british = name === 'gb';
    if (base) {
      const sounds = base.transaction('sounds').objectStore('sounds'), [keys, values] = await Promise.all([wait(sounds.getAllKeys()), wait(sounds.getAll()) as Promise<Sounds[]>]);
      keys.forEach((key, at) => { const said = values[at][name]; if (said) learned.set(String(key), said); });
    }
    return { reader: pronouncer(words, letters, british, learned), words: pronouncer(words, letters, british), letters, learned };
  })().catch((error) => { accents.delete(name); throw error; }));
  return loading;
}
const accentOf = (name: VoiceName) => name[0] === 'b' ? 'gb' : 'us';

/** Silence off both ends, the same loudness for every clip, soft edges. */
function tidy(raw: Float32Array): Int16Array {
  const step = 240, levels: number[] = [];
  for (let at = 0; at < raw.length; at += step) { let sum = 0; const end = Math.min(raw.length, at + step); for (let index = at; index < end; index++) sum += raw[index] ** 2; levels.push(Math.sqrt(sum / (end - at))); }
  const loudest = Math.max(...levels), heard = levels.map((level) => level > loudest * .012), first = heard.indexOf(true), last = heard.lastIndexOf(true);
  if (!(loudest > 0)) return new Int16Array(0);
  const from = Math.max(0, first * step - 1200), to = Math.min(raw.length, (last + 1) * step + 2880), spoken = levels.filter((level) => level > loudest * .1);
  let peak = 0;
  for (let at = from; at < to; at++) peak = Math.max(peak, Math.abs(raw[at]));
  const gain = Math.min(10 ** (-19 / 20) / Math.sqrt(spoken.reduce((sum, level) => sum + level ** 2, 0) / spoken.length), .89 / peak), out = new Int16Array(to - from);
  for (let at = 0; at < out.length; at++) out[at] = Math.round(raw[from + at] * gain * Math.min(1, at / 120, (out.length - at) / 480) * 32767);
  return out;
}
const keyOf = (say: Say, style: Style) => [VERSION, style.voice, style.speed, say.text, say.inside ?? ''].join('\n');
type Made = Clip | { unknown: string[] } | null;
async function make(say: Say, style: Style, guess: boolean, save: boolean): Promise<Made> {
  const key = keyOf(say, style), old = await kept(key);
  if (old && (guess || !old.guessed.length || /\s/.test(say.text.trim()))) return old;
  const said = (await accent(accentOf(style.voice))).reader.say(say.text, say.inside);
  if (!said || said.sounds.length > LONGEST) return null;
  // One word on its own is there to be learnt: its sounds must be known, not worked out from the letters.
  if (said.guessed.length && !guess && !/\s/.test(say.text.trim())) return { unknown: said.guessed };
  const { ort, session, signs, voices } = await voice(), ids = [0, ...[...said.sounds].map((sign) => signs[sign]).filter((id) => id !== undefined), 0];
  const result = await session.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), speed: new ort.Tensor('float32', [style.speed], [1]), voice: new ort.Tensor('int64', [BigInt(voices.indexOf(style.voice))], [1]) });
  const clip: Clip = { pcm: tidy(Object.values(result)[0].data as Float32Array), guessed: said.guessed, used: Date.now() };
  if (save) await keep(key, clip).catch(() => {});
  return clip;
}
/** The learner's model may be wrong: parts must be words that make up this one, signs must be real ones its letters can stand for. */
async function teach({ word, parts, gb, us }: Taught): Promise<boolean> {
  const plain = word.toLowerCase(), found: Sounds = {};
  if (!/^[a-z]{2,40}$/.test(plain)) return false;
  for (const [name, ipa] of [['gb', gb], ['us', us]] as const) {
    const { words, letters, learned } = await accent(name), built = parts && parts.length > 1 && parts.join('').toLowerCase() === plain ? parts.map((part) => words.say(part)) : [];
    let sounds: string | null = null;
    if (built.length && built.every((part) => part && !part.guessed.length)) sounds = built.map((part, at) => { const plainPart = part!.sounds.replace(/\.$/, ''); return at ? plainPart.replaceAll('ˌ', '').replaceAll('ˈ', 'ˌ') : plainPart; }).join('');
    else if (ipa) { const own = fromIpa(ipa, name === 'gb'); if (own && fits(letters, plain, own)) sounds = own; }
    if (sounds) { learned.set(plain, sounds); found[name] = sounds; }
  }
  if (!found.gb && !found.us) return false;
  const base = await store();
  if (base) await wait(base.transaction('sounds', 'readwrite').objectStore('sounds').put(found, plain)).catch(() => {});
  return true;
}

// ---- One thing at a time: what somebody waits for first, then what will be needed later today.
let urgent: Array<Extract<Request, { id: number }>> = [], later: Array<{ say: Say; style: Style }> = [], busy = false;
const breath = () => new Promise((done) => setTimeout(done, 20));
async function work(): Promise<void> {
  if (busy) return;
  busy = true;
  for (;;) {
    const job = urgent.shift();
    if (job?.type === 'say') {
      const made = await make(job.say, job.style, Boolean(job.guess), Boolean(job.keep)).catch((error) => { console.warn('voice', error); return undefined; });
      if (made && 'pcm' in made) { const pcm = made.pcm.slice(); scope.postMessage({ id: job.id, ok: true, pcm, guessed: made.guessed }, [pcm.buffer]); }
      else scope.postMessage({ id: job.id, ok: false, ...(made ? { reason: 'unknown', words: made.unknown } : { reason: made === null ? 'unreadable' : 'failed' }) });
    } else if (job) {
      const taught: string[] = [];
      for (const word of job.words) if (await teach(word).catch(() => false)) taught.push(word.word.toLowerCase());
      if (taught.length) await forget(taught).catch(() => {});
      scope.postMessage({ id: job.id, taught });
    } else {
      const next = later.shift();
      if (!next) break;
      const made = await make(next.say, next.style, false, true).catch(() => null);
      if (made && 'unknown' in made) scope.postMessage({ type: 'unknown', words: made.unknown });
      await breath();
    }
  }
  busy = false;
}
scope.onmessage = ({ data }) => {
  if (data.type === 'drop') { for (const job of urgent) if (job.type === 'say') scope.postMessage({ id: job.id, ok: false, reason: 'dropped' }); urgent = urgent.filter((job) => job.type !== 'say'); return; }
  if (data.type === 'ahead') { const items = data.items.map((say) => ({ say, style: data.style })); later = data.next ? [...items, ...later] : items; }
  else urgent.push(data);
  void work();
};
