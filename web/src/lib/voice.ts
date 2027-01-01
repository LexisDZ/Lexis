/**
 * The app's own voice on this side of the worker (`src/voice/worker.ts`): which one the learner chose, asking for clips,
 * playing them, and having the clips of the coming words made ahead. Whatever fails here, the system voice takes over.
 */
import { Capacitor } from '@capacitor/core';
import type { Reply, Request, Say, Style, Taught, VoiceName } from '../voice/worker';

export type { Say, Taught } from '../voice/worker';
export const VOICES: Array<{ id: VoiceName; name: string }> = [{ id: 'bf_isabella', name: '英音女声' }, { id: 'bm_fable', name: '英音男声' }, { id: 'af_heart', name: '美音女声' }, { id: 'am_puck', name: '美音男声' }];
export const SYSTEM_VOICE = 'system';
export type VoiceChoice = VoiceName | typeof SYSTEM_VOICE;
const CHOICE = 'lexis-voice', SLOW = 'lexis-voice-slow';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Lasts until the app is closed. */ } };
export const voiceChoice = (): VoiceChoice => { const saved = read(CHOICE); return saved === SYSTEM_VOICE || VOICES.some((voice) => voice.id === saved) ? saved as VoiceChoice : VOICES[0].id; };
export const voiceName = (choice = voiceChoice()) => VOICES.find((voice) => voice.id === choice)?.name ?? '手机自带';
export const slowVoice = () => read(SLOW) === '1';
export function chooseVoice(choice: VoiceChoice) { write(CHOICE, choice); }
export function chooseSlow(slow: boolean) { write(SLOW, slow ? '1' : '0'); }
/** The system voice is asked to go at the same pace. */
export const systemRate = () => slowVoice() ? .7 : .85;
const style = (): Style | null => { const voice = voiceChoice(); return voice === SYSTEM_VOICE ? null : { voice, speed: slowVoice() ? .8 : 1 }; };

type Answer = Extract<Reply, { id: number }>;
let worker: Worker | null = null, failures = 0, last = 0, warm = false, resting: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (answer: Answer | null) => void>();
let onUnknown: (words: string[]) => void = () => {};
/** Told about words that no dictionary has, so that somebody may find out how they are read. */
export function whenUnknown(listener: (words: string[]) => void) { onUnknown = listener; }
function stop() { worker?.terminate(); worker = null; warm = false; for (const done of waiting.values()) done(null); waiting.clear(); }
/** The model holds some memory: it is given back when the app is out of sight for a while. */
function rest() { clearTimeout(resting); if (document.hidden) resting = setTimeout(() => { if (document.hidden && !waiting.size) stop(); }, 180_000); }
let watching = false;
function start(): Worker | null {
  // Twice without a sound is enough: the system voice reads until the app is started again.
  if (failures > 1) return null;
  if (worker) return worker;
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' || typeof window === 'undefined') return null;
  worker = new Worker('/voice/worker.js', { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if ('type' in data) { onUnknown(data.words); return; }
    if ('ok' in data) { if (data.ok) { warm = true; failures = 0; } else if (data.reason === 'failed') failures++; }
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  // An old WebView may not know module workers or this kind of WebAssembly.
  worker.onerror = () => { failures++; stop(); };
  if (!watching) document.addEventListener('visibilitychange', rest);
  watching = true;
  return worker;
}
const post = (request: Request) => start()?.postMessage(request);
type Task = { type: 'say'; say: Say; style: Style; guess?: boolean; keep?: boolean } | { type: 'teach'; words: Taught[] };
function ask(task: Task, patience: number): Promise<Answer | null> {
  const id = ++last;
  return new Promise((done) => {
    const timer = setTimeout(() => { waiting.delete(id); done(null); }, patience);
    waiting.set(id, (answer) => { clearTimeout(timer); done(answer); });
    if (start()) post({ ...task, id }); else { clearTimeout(timer); waiting.delete(id); done(null); }
  });
}

// ---- Playing.
let sound: AudioContext | null = null, playing: { source: AudioBufferSourceNode; end: () => void } | null = null, quiet: ReturnType<typeof setTimeout> | undefined;
export function hush() {
  if (!playing) return;
  const { source, end } = playing;
  playing = null;
  try { source.stop(); } catch { /* Had not begun. */ }
  end();
}
/** True once it was heard to its end or stopped; false when the browser does not let it sound. */
async function play(pcm: Int16Array): Promise<boolean> {
  hush();
  clearTimeout(quiet);
  sound ??= new AudioContext();
  if (sound.state !== 'running') await Promise.race([sound.resume().catch(() => {}), new Promise((done) => setTimeout(done, 400))]);
  if (sound.state !== 'running') return false;
  const buffer = sound.createBuffer(1, Math.max(1, pcm.length), 24000), samples = buffer.getChannelData(0), source = sound.createBufferSource();
  for (let at = 0; at < pcm.length; at++) samples[at] = pcm[at] / 32768;
  source.buffer = buffer;
  source.connect(sound.destination);
  await new Promise<void>((end) => { const over = () => { clearTimeout(late); if (playing?.source === source) playing = null; end(); }, late = setTimeout(over, buffer.duration * 1000 + 3000); playing = { source, end: over }; source.onended = over; source.start(); });
  // The audio device sleeps when nothing follows.
  quiet = setTimeout(() => { if (!playing) sound?.suspend().catch(() => {}); }, 5000);
  return true;
}

/** Sentences in pieces the voice reads well: not a lone "Yes.", not half a page. The first one starts sooner when it is short. */
export function pieces(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["”')]*(?=\s|$)|[.!?…]+|$)/g) ?? [], out: string[] = [];
  let open = '';
  for (const sentence of sentences) {
    const next = (open ? open + sentence : sentence).trimStart();
    // A dot inside "3.5" or "e.g." is no end, and a short form of address does not close a sentence.
    if (!/\s$/.test(open) && open && !/^\s/.test(sentence)) { open = next; continue; }
    if (open && next.length > (out.length ? 160 : 60) && open.trim().length >= 25 && !/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.$/.test(open.trim())) { out.push(open.trim()); open = sentence.trimStart(); } else open = next;
  }
  if (open.trim()) out.push(open.trim());
  // One sentence of a whole page: cut where it breathes.
  return out.flatMap((piece) => piece.length <= 280 ? [piece] : piece.match(/.{1,240}(?:[,;:—]\s|\s|$)/g)?.map((part) => part.trim()).filter(Boolean) ?? [piece]);
}

export type Outcome = { how: 'spoken' | 'stopped' } | { how: 'unknown'; words: string[] } | { how: 'unavailable' };
const single = (text: string) => !/\s/.test(text.trim());
/** Reads a text to its end. `on` says whether it is still wanted. Pieces that follow are made while one is heard. */
export async function sayIt(say: Say, on: () => boolean, { guess = false, then }: { guess?: boolean; /** Read right after this one: its beginning is made ready. */ then?: string } = {}): Promise<Outcome> {
  const how = style();
  if (!how || !start()) return { how: 'unavailable' };
  post({ type: 'drop' });
  // The first time the model has to be read in; nobody should wait longer than this for a word.
  const parts = single(say.text) ? [say.text.trim()] : pieces(say.text), want = (at: number) => ask({ type: 'say', say: { text: parts[at], inside: at ? undefined : say.inside }, style: how, guess, keep: parts[at].length <= 160 }, warm ? 6000 : Capacitor.isNativePlatform() ? 7000 : 4500);
  let next = want(0);
  for (let at = 0; at < parts.length; at++) {
    const answer = await next;
    if (!on()) return { how: 'stopped' };
    if (!answer || !('ok' in answer)) return { how: 'unavailable' };
    if (!answer.ok) return answer.reason === 'unknown' ? { how: 'unknown', words: answer.words ?? [] } : answer.reason === 'dropped' ? { how: 'stopped' } : { how: 'unavailable' };
    if (at + 1 < parts.length) next = want(at + 1);
    else if (then) post({ type: 'ahead', items: [{ text: pieces(then)[0] ?? '' }], style: how, next: true });
    if (!await play(answer.pcm)) return { how: 'unavailable' };
    if (!on()) return { how: 'stopped' };
  }
  return { how: 'spoken' };
}
/** Clips for what comes next today, made in the background. In a browser only once the voice is in use: it is a download there. */
export function makeAhead(items: Say[]) {
  const how = style();
  if (how && (warm || Capacitor.isNativePlatform())) post({ type: 'ahead', items, style: how });
}
export async function teachSounds(words: Taught[]): Promise<string[]> {
  const answer = await ask({ type: 'teach', words }, 30_000);
  return answer && 'taught' in answer ? answer.taught : [];
}
