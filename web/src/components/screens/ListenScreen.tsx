'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { builtInArticles, difficultyFor, nextArticle } from '@/lib/articles';
import { getLearningHub } from '@/lib/learning-hub';
import { dateAfter, localDate } from '@/lib/local-content';
import { briefMeaning } from '@/lib/lookup';
import { keepAwake } from '@/lib/system-look';
import { AppIcon } from '../AppIcon';
import { speakToEnd, stopSpeaking } from '../practice/audio';
import type { Router } from '../app/router';

interface Track { kind: 'word' | 'text'; title: string; meaning: string; text: string; }
const MOST = 12;
/** Time to think of the meaning before it is said. */
const THINK = 2500, BREATH = 700;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** For the bus or the kitchen: today's words, a moment to think, the meaning, an example, then the article. No hands, no looking. */
export function ListenScreen({ router }: { router: Router }) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [told, setTold] = useState(false);
  const [message, setMessage] = useState('');
  const turn = useRef(0), silentChinese = useRef(false);

  useEffect(() => {
    (async () => {
      const hub = await getLearningHub(), { extension } = hub, today = localDate(), known = extension.known ?? {}, card = new Map(hub.words.map((word) => [word.word, word]));
      // Met today first, then what the schedule brings back soon, then the latest ones.
      const met = [...new Set([...hub.attempts].reverse().map((attempt) => attempt.word))], fresh = met.filter((word) => hub.attempts.some((attempt) => attempt.word === word && localDate(new Date(attempt.created_at)) === today));
      const soon = Object.values(hub.progress).filter((item) => item.due_at <= dateAfter(2)).map((item) => item.word);
      const words = [...new Set([...fresh, ...soon, ...met])].filter((word) => card.has(word) && !Object.hasOwn(known, word)).slice(0, MOST).map((word): Track => { const { example, meaning_zh } = card.get(word)!; return { kind: 'word', title: word, meaning: briefMeaning(meaning_zh), text: example }; });
      const read = extension.memory?.read ?? {}, own = extension.readings ?? [], bundled = await builtInArticles().catch(() => []);
      const article = own.find((item) => item.id === extension.lesson?.article) ?? bundled.find((item) => Object.hasOwn(read, item.id) && localDate(new Date(read[item.id])) === today) ?? nextArticle(bundled, extension.packs ?? [], read, difficultyFor(extension.profile.level, extension.placement?.words));
      setTracks([...words, ...(article ? article.text.split(/\n+/).filter((line) => line.trim()).slice(0, 8).map((text, index): Track => ({ kind: 'text', title: article.title, meaning: article.translation?.[index] ?? '', text })) : [])]);
    })().catch(() => { setMessage('学习资料暂时无法读取。'); setTracks([]); });
    return () => { turn.current++; stopSpeaking(); keepAwake(false); };
  }, []);

  async function play(from: number) {
    const mine = ++turn.current, on = () => turn.current === mine, list = tracks!;
    setPlaying(true);
    setMessage('');
    keepAwake(true);
    const chinese = async (text: string) => { if (!text || silentChinese.current) { await sleep(1200); return; } try { await speakToEnd(text, 'zh'); } catch { silentChinese.current = true; if (on()) setMessage('这台设备没有中文语音，意思只显示在屏幕上。'); await sleep(1200); } };
    try {
      for (let index = from; index < list.length; index++) {
        const track = list[index];
        setAt(index);
        setTold(track.kind === 'text');
        if (track.kind === 'word') {
          await speakToEnd(track.title, 'en', { inside: track.text }); if (!on()) return;
          await sleep(THINK); if (!on()) return;
          setTold(true);
          await chinese(track.meaning); if (!on()) return;
          await sleep(300); if (!on()) return;
          await speakToEnd(track.title, 'en', { inside: track.text }); if (!on()) return;
        }
        if (track.text) { await speakToEnd(track.text, 'en', { then: list[index + 1]?.kind === 'text' ? list[index + 1].text : undefined }); if (!on()) return; }
        await sleep(BREATH); if (!on()) return;
      }
      setAt(0);
      setMessage('都播完了。');
    } catch (error) { if (on()) setMessage(error instanceof Error ? error.message : '朗读不可用。'); }
    if (on()) { setPlaying(false); keepAwake(false); }
  }
  function pause() { turn.current++; stopSpeaking(); setPlaying(false); keepAwake(false); }

  const words = useMemo(() => tracks?.filter((track) => track.kind === 'word').length ?? 0, [tracks]);
  if (!tracks) return <p className="loading" role="status">正在准备…</p>;
  const track = tracks[at];
  if (!track) return <section className="panel empty-state"><h2>还没有可以听的</h2><p>背几个词之后，这里会把它们连着播给你听。</p><button className="primary-button" onClick={() => router.replace({ name: 'session' })}>去背词</button></section>;
  return <section className="listen-page">
    <p className="tip center">{words} 个词{tracks.length > words ? '，然后是一篇文章' : ''}。先听到词，想一想，再听意思。</p>
    <div className="listen-card">
      {track.kind === 'word' ? <><h2 className="prompt-word">{track.title}</h2><p className={`answer-meaning ${told ? '' : 'veiled'}`}>{told ? track.meaning : '想一想…'}</p>{told && track.text ? <p className="answer-example">{track.text}</p> : null}</>
        : <><h3>{track.title}</h3><p className="reading-paragraph">{track.text}</p>{track.meaning ? <p className="reading-chinese">{track.meaning}</p> : null}</>}
    </div>
    <div className="listen-controls">
      <button className="icon-button" aria-label="上一个" disabled={!at} onClick={() => playing ? play(at - 1) : setAt(at - 1)}><AppIcon name="back" /></button>
      <button className="primary-button round" aria-label={playing ? '暂停' : '播放'} onClick={() => playing ? pause() : play(at)}><AppIcon name={playing ? 'pause' : 'play'} size={30} /></button>
      <button className="icon-button" aria-label="下一个" disabled={at >= tracks.length - 1} onClick={() => playing ? play(at + 1) : setAt(at + 1)}><AppIcon name="arrow" /></button>
    </div>
    <p className="tip center">{at + 1} / {tracks.length}{playing ? ' · 播放时屏幕会一直亮着' : ''}</p>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
  </section>;
}
