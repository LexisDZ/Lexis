'use client';
import { useEffect, useRef, useState } from 'react';
import { chooseSlow, chooseVoice, slowVoice, SYSTEM_VOICE, voiceChoice, VOICES, type VoiceChoice } from '@/lib/voice';
import { voiceAhead } from '@/lib/voice-ahead';
import { AppIcon } from '../AppIcon';
import { speakToEnd, stopSpeaking } from '../practice/audio';

const SAMPLE = 'Hello! Shall we learn a few new words today?';
/** Which voice reads English, and how fast. Choosing one lets it speak. */
export function VoiceScreen() {
  const [choice, setChoice] = useState<VoiceChoice>(VOICES[0].id);
  const [slow, setSlow] = useState(false);
  const [message, setMessage] = useState('');
  const turn = useRef(0);
  useEffect(() => { setChoice(voiceChoice()); setSlow(slowVoice()); return () => { turn.current++; stopSpeaking(); }; }, []);
  async function sample() {
    const mine = ++turn.current, on = () => turn.current === mine;
    setMessage('');
    // Only the first time takes a moment.
    const timer = setTimeout(() => { if (on()) setMessage('正在准备声音…'); }, 900);
    try { await speakToEnd(SAMPLE); if (on()) setMessage(''); } catch (error) { if (on()) setMessage(error instanceof Error ? error.message : '朗读不可用。'); } finally { clearTimeout(timer); }
    if (on()) voiceAhead(500);
  }
  const choose = (next: VoiceChoice) => { chooseVoice(next); setChoice(next); sample(); };
  const pace = (next: boolean) => { chooseSlow(next); setSlow(next); sample(); };
  return <section className="stack">
    <div className="menu-group" role="radiogroup" aria-label="朗读声音">
      {[...VOICES, { id: SYSTEM_VOICE, name: '手机自带' } as const].map(({ id, name }) => <button key={id} className="menu-row pick-row" role="radio" aria-checked={choice === id} onClick={() => choose(id)}>
        <AppIcon name="volume" size={23} /><span className="menu-text"><strong>{name}</strong></span>{choice === id ? <AppIcon name="check" size={20} /> : <span />}
      </button>)}
    </div>
    <div className="segmented" role="group" aria-label="语速">{[false, true].map((value) => <button key={String(value)} aria-pressed={slow === value} onClick={() => pace(value)}>{value ? '慢一点' : '正常'}</button>)}</div>
    <p className="tip center" role="status">{message || (choice === SYSTEM_VOICE ? '好不好听取决于这台手机装了什么语音。' : `声音在本机生成，不联网。${choice.startsWith('a') ? '音标仍是英式的。' : ''}`)}</p>
  </section>;
}
