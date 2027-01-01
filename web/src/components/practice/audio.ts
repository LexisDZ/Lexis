'use client';
import { useEffect, useRef, useState } from 'react';
import { hasNativeAudio, nativeAudio } from '@/lib/learning-audio';
import { hush, sayIt, systemRate } from '@/lib/voice';
import { findSounds } from '@/lib/word-sounds';

/** Counts what was asked for, so that something slower to begin never talks over what came after it. */
let turn = 0, systemTalks = 0;
function quietSystem() {
  if (!systemTalks) return;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if (hasNativeAudio()) nativeAudio.cancel().catch(() => {});
}
/** The phone's or the browser's own voice: for Chinese, and wherever the app's voice cannot read or is switched off. A voice that never reports back must not hold up what comes after it. */
function systemSpeaks(text: string, lang: 'en' | 'zh'): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const mine = systemTalks = turn;
  const silent = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('朗读没有回应，请检查系统的语音设置。')), 8000 + text.length * (lang === 'zh' ? 450 : 190)); });
  return Promise.race([systemUntilDone(text, lang), silent]).finally(() => { clearTimeout(timer); if (systemTalks === mine) systemTalks = 0; });
}
function systemUntilDone(text: string, lang: 'en' | 'zh'): Promise<void> {
  if (hasNativeAudio()) return nativeAudio.speak({ text, wait: true, lang, rate: lang === 'zh' ? 1 : systemRate() });
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) { reject(Error('此设备没有可用朗读，请使用支持语音的系统 WebView。')); return; }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
    utterance.rate = lang === 'zh' ? 1 : systemRate();
    utterance.onend = () => resolve();
    utterance.onerror = (event) => event.error === 'canceled' || event.error === 'interrupted' ? resolve() : reject(Error('朗读失败，请安装系统英语语音包。'));
    speechSynthesis.speak(utterance);
  });
}
/** English in the app's own voice first. `inside` is a sentence with the word in it: "a record" and "to record" sound different. */
async function speak(text: string, lang: 'en' | 'zh', { inside, then, onNote }: { inside?: string; then?: string; onNote?: (message: string) => void } = {}): Promise<void> {
  const mine = ++turn, on = () => turn === mine;
  hush();
  quietSystem();
  if (lang === 'en') {
    const outcome = await sayIt({ text, inside }, on, { then });
    if (outcome.how === 'spoken' || outcome.how === 'stopped' || !on()) return;
    if (outcome.how === 'unknown') {
      // A word to be learnt is not read by guesswork while another voice may know it.
      findSounds(outcome.words);
      try { await systemSpeaks(text, lang); } catch (error) {
        const rough = on() ? await sayIt({ text, inside }, on, { guess: true }) : null;
        if (rough && rough.how !== 'spoken' && rough.how !== 'stopped') throw error;
        if (on()) onNote?.('发音词典里没有这个词，读音是按拼写推测的。');
        return;
      }
      if (on()) onNote?.('发音词典里没有这个词，用的是手机自带的语音。');
      return;
    }
  }
  await systemSpeaks(text, lang);
}
/** Speaks and comes back at once; `onNote` hears what went wrong, or that a word was read in another way. */
export function speakText(text: string, onNote: (message: string) => void, inside?: string) {
  speak(text, 'en', { inside, onNote }).catch((error) => onNote(error?.message ?? '朗读不可用'));
}
/** Speaks and waits until it is over; rejects when speech is not available, resolves early when it is stopped. `then` is made ready meanwhile. */
export const speakToEnd = (text: string, lang: 'en' | 'zh' = 'en', more: { inside?: string; then?: string } = {}): Promise<void> => speak(text, lang, more);
/** Reads an article one paragraph after another; `at` is the paragraph being read. */
export function useReadAloud(paragraphs: string[], onError: (message: string) => void) {
  const [at, setAt] = useState<number | null>(null);
  const round = useRef(0);
  const stop = () => { round.current++; setAt(null); stopSpeaking(); };
  useEffect(() => () => { round.current++; stopSpeaking(); }, []);
  async function play(from = 0) {
    const mine = ++round.current;
    try {
      for (let index = from; index < paragraphs.length; index++) {
        if (round.current !== mine) return;
        setAt(index);
        await speakToEnd(paragraphs[index], 'en', { then: paragraphs[index + 1] });
      }
    } catch (error) { if (round.current === mine) onError(error instanceof Error ? error.message : '朗读失败。'); }
    if (round.current === mine) setAt(null);
  }
  return { at, play, stop };
}

type Recognition = { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void; onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (event: { error: string }) => void; onend: () => void };
const recognizer = () => { const host = window as unknown as Record<string, new () => Recognition>; return host.SpeechRecognition ?? host.webkitSpeechRecognition; };
/** Speech to text by the system or the browser. Either may send the sound to its own maker's service. */
export const canListen = () => hasNativeAudio() || (typeof window !== 'undefined' && Boolean(recognizer()));
export async function listenOnce(): Promise<string> {
  stopSpeaking();
  if (hasNativeAudio()) return (await nativeAudio.listen()).text;
  return new Promise((resolve, reject) => {
    const Recognizer = recognizer();
    if (!Recognizer) { reject(Error('这个浏览器听不了，请打字。')); return; }
    const recognition = new Recognizer();
    let heard = '';
    recognition.lang = 'en-US'; recognition.interimResults = false; recognition.maxAlternatives = 1;
    recognition.onresult = (event) => { heard = event.results[0]?.[0]?.transcript ?? ''; };
    recognition.onerror = (event) => reject(Error(event.error === 'not-allowed' ? '没有麦克风权限。' : event.error === 'no-speech' ? '没有听到声音，再说一次。' : '没有听清，再说一次或直接打字。'));
    recognition.onend = () => heard ? resolve(heard) : reject(Error('没有听清，再说一次或直接打字。'));
    recognition.start();
  });
}

export function stopSpeaking() {
  turn++;
  hush();
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if (hasNativeAudio()) nativeAudio.cancel().catch(() => {});
}

/** Microphone recording capped at 60s; native on Android, MediaRecorder in the browser. */
export function useRecorder(onError: (message: string) => void) {
  const [audio, setAudio] = useState('');
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const objectUrl = useRef('');

  useEffect(() => () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    stopSpeaking();
  }, []);

  async function toggle() {
    if (hasNativeAudio()) {
      try {
        if (recording) {
          const result = await nativeAudio.stop();
          setAudio(result.data);
          setRecording(false);
        } else {
          await nativeAudio.start();
          setRecording(true);
        }
      } catch (e) {
        setRecording(false);
        onError(e instanceof Error ? e.message : '录音失败');
      }
      return;
    }
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('当前环境不支持录音。');
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const device = new MediaRecorder(stream.current);
      recorder.current = device;
      device.ondataavailable = (event) => chunks.push(event.data);
      device.onstop = () => {
        const blob = new Blob(chunks, { type: device.mimeType });
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = URL.createObjectURL(blob);
        setAudio(objectUrl.current);
        stream.current?.getTracks().forEach((track) => track.stop());
        setRecording(false);
      };
      device.start();
      setRecording(true);
      setTimeout(() => { if (device.state === 'recording') device.stop(); }, 60000);
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop());
      onError('无法录音，请检查麦克风权限；录音仅在本页回放，不会自动上传。');
    }
  }

  return { audio, recording, toggle, clear: () => setAudio('') };
}

/** Recordings are stored inline, so a browser object URL must become a data URL before saving. */
export async function audioToDataUrl(audio: string): Promise<string> {
  if (audio.startsWith('data:')) return audio;
  const blob = await (await fetch(audio)).blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error('录音读取失败'));
    reader.readAsDataURL(blob);
  });
}
