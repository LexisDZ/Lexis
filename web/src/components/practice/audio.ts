'use client';
import { useEffect, useRef, useState } from 'react';
import { hasNativeAudio, nativeAudio } from '@/lib/learning-audio';

/** Speaks English through native TTS on Android and Web Speech in the browser. */
export function speakText(text: string, onError: (message: string) => void) {
  if (hasNativeAudio()) {
    nativeAudio.speak({ text }).catch((e) => onError(e.message ?? '朗读不可用'));
    return;
  }
  if (!('speechSynthesis' in window)) {
    onError('此设备没有可用朗读，请使用支持语音的系统 WebView。');
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.85;
  utterance.onerror = () => onError('朗读失败，请安装系统英语语音包。');
  speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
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
