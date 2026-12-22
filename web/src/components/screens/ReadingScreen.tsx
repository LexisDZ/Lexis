'use client';
import { useEffect, useRef, useState } from 'react';
import { getReadingPassages } from '@/lib/api';
import { getLearningHub } from '@/lib/learning-hub';
import { builtInArticles, type BuiltInArticle } from '@/lib/articles';
import { generateReading } from '@/lib/learning-agents';
import type { ReadingMaterial } from '@/lib/learning-extension';
import type { ReadingPassage } from '@/lib/types';
import { useAiEnabled } from '../app/hooks';
import { MenuRow } from './TodayScreen';

const LENGTHS = [[120, '短'], [200, '适中'], [300, '长']] as const;

/** One button to get an article written from the learner's own words, then one list of everything readable. */
export function ReadingScreen({ onOpen, onOpenAiSettings, onAddOwn }: {
  onOpen: (source: 'builtin' | 'personal', id: string) => void;
  onOpenAiSettings: () => void;
  onAddOwn: () => void;
}) {
  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [items, setItems] = useState<ReadingMaterial[]>([]);
  const [bundled, setBundled] = useState<BuiltInArticle[]>([]);
  const [read, setRead] = useState<Record<string, string>>({});
  const [panel, setPanel] = useState<'none' | 'generate'>('none');
  const [topic, setTopic] = useState('');
  const [length, setLength] = useState(200);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const aiEnabled = useAiEnabled();

  async function load() {
    const [nextPassages, hub, articles] = await Promise.all([getReadingPassages(), getLearningHub(), builtInArticles()]);
    const packs = hub.extension.packs ?? [], place = (pack: string) => { const at = packs.indexOf(pack); return at < 0 ? packs.length : at; };
    setPassages(nextPassages);
    setBundled([...articles].sort((a, b) => place(a.pack) - place(b.pack)));
    setRead(hub.extension.memory?.read ?? {});
    setTopic((now) => now || hub.extension.lesson?.topic || hub.extension.profile.interests.slice(0, 200) || '日常生活与旅行');
    setItems(hub.extension.readings ?? []);
  }
  useEffect(() => { load().catch(() => setMessage('资料读取失败')); }, []);

  async function generate() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const article = await generateReading(topic, length);
      onOpen('personal', article.id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '生成失败');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="stack">
    {panel !== 'generate' ? <button className="primary-button big center" onClick={() => setPanel('generate')}>用我在背的词写一篇</button>
      : aiEnabled === false
      ? <div className="panel stack"><h2>先连接一个 AI</h2><p>写文章要用到联网的大模型。下面的文章不用联网，现在就能读。</p><button className="primary-button" onClick={onOpenAiSettings}>去连接 AI</button></div>
      : <div className="panel stack">
        <label>想读什么<input maxLength={200} value={topic} disabled={busy} onChange={(event) => setTopic(event.target.value)} /></label>
        <div className="segmented" role="group" aria-label="文章长度">{LENGTHS.map(([words, label]) => <button key={words} aria-pressed={length === words} disabled={busy} onClick={() => setLength(words)}>{label}</button>)}</div>
        <button className="primary-button" disabled={busy || !topic.trim()} onClick={generate}>{busy ? '正在写，写完会先自查一遍…' : '写一篇'}</button>
        <small>会把你的目标、程度、兴趣和最近背的词发给你连接的 AI。</small>
        <button className="text-button center" disabled={busy} onClick={() => setPanel('none')}>收起</button>
      </div>}
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    <button className="secondary-button" onClick={onAddOwn}>读自己的文章</button>
    {items.length ? <div className="menu-group">{items.map((item) => <MenuRow key={item.id} title={item.title} detail={item.generation ? 'AI 写的，用了你在背的词' : '我添加的'} value={Object.hasOwn(read, item.id) ? '读过' : undefined} icon={item.generation ? 'spark' : 'note'} onClick={() => onOpen('personal', item.id)} />)}</div> : null}
    <h2 className="section-title">自带的短文</h2>
    <div className="menu-group">
      {bundled.map((item) => <MenuRow key={item.id} title={item.title} detail={item.level} value={Object.hasOwn(read, item.id) ? '读过' : undefined} icon="book" onClick={() => onOpen('builtin', item.id)} />)}
      {passages.map((passage) => <MenuRow key={passage.id} title={passage.title} detail="较难" value={Object.hasOwn(read, passage.id) ? '读过' : undefined} icon="book" onClick={() => onOpen('builtin', passage.id)} />)}
    </div>
  </section>;
}
