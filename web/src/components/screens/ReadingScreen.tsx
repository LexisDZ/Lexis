'use client';
import { useEffect, useRef, useState } from 'react';
import { getReadingPassages } from '@/lib/api';
import { getLearningHub, saveReading } from '@/lib/learning-hub';
import { generateReading } from '@/lib/learning-agents';
import type { ReadingMaterial } from '@/lib/learning-extension';
import type { ReadingPassage } from '@/lib/types';
import { AppIcon } from '../AppIcon';
import { useAiEnabled } from '../app/hooks';

const EMPTY_DRAFT = { title: '', text: '', source_url: '', license: '', version: '1' };

/** One list of everything readable. Getting more articles is a side action, not the first thing you see. */
export function ReadingScreen({ onOpen, onOpenAiSettings }: {
  onOpen: (source: 'builtin' | 'personal', id: string) => void;
  onOpenAiSettings: () => void;
}) {
  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [items, setItems] = useState<ReadingMaterial[]>([]);
  const [panel, setPanel] = useState<'none' | 'generate' | 'add'>('none');
  const [topic, setTopic] = useState('日常生活与旅行');
  const [length, setLength] = useState(200);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const aiEnabled = useAiEnabled();

  async function load() {
    const [nextPassages, hub] = await Promise.all([getReadingPassages(), getLearningHub()]);
    setPassages(nextPassages);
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

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await saveReading(draft);
      await load();
      setPanel('none');
      setDraft(EMPTY_DRAFT);
      setMessage('文章已保存');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '保存失败');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="stack">
    <div className="action-pair">
      <button className="secondary-button" aria-expanded={panel === 'generate'} onClick={() => setPanel(panel === 'generate' ? 'none' : 'generate')}><AppIcon name="spark" size={18} />AI 生成</button>
      <button className="secondary-button" aria-expanded={panel === 'add'} onClick={() => setPanel(panel === 'add' ? 'none' : 'add')}><AppIcon name="plus" size={18} />添加文章</button>
    </div>

    {panel === 'generate' ? (aiEnabled === false
      ? <div className="panel stack"><h3>需要先开启 AI</h3><p>阅读创作 Agent 需要联网模型。内置文章和你添加的文章不受影响。</p><button className="primary-button" onClick={onOpenAiSettings}>去开启 AI</button></div>
      : <div className="panel stack">
        <h3>围绕正在学的词，读一篇新文章</h3>
        <label>文章主题<input maxLength={200} value={topic} disabled={busy} onChange={(event) => setTopic(event.target.value)} /></label>
        <label>目标篇幅<select aria-label="文章篇幅" value={length} disabled={busy} onChange={(event) => setLength(Number(event.target.value))}>{[120, 200, 300].map((n) => <option key={n} value={n}>{n} 词左右</option>)}</select></label>
        <p>阅读创作 Agent 使用学习目标、自评程度、兴趣和近期目标词，生成原创候选文章、理解题与迁移任务。需要联网。</p>
        <button className="primary-button" disabled={busy || !topic.trim()} onClick={generate}>{busy ? '正在创作并保存…' : 'AI 生成阅读文章'}</button>
      </div>) : null}

    {panel === 'add' ? <form className="panel stack" onSubmit={add}>
      <h3>添加一篇文章</h3>
      <label>标题<input required maxLength={200} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label>有权使用的英文正文<textarea required maxLength={50000} rows={6} value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })} /></label>
      <label>来源链接<input required type="url" value={draft.source_url} onChange={(event) => setDraft({ ...draft, source_url: event.target.value })} /></label>
      <label>许可或使用依据<input required maxLength={500} value={draft.license} onChange={(event) => setDraft({ ...draft, license: event.target.value })} /></label>
      <button className="primary-button" disabled={busy}>保存阅读材料</button>
    </form> : null}

    {message ? <p role="status" className="hook-box">{message}</p> : null}

    {items.length ? <div className="menu-section">
      <h2 className="group-title">我的文章</h2>
      <div className="menu-group">{items.map((item) => <ArticleRow key={item.id} title={item.title} detail={item.generation ? 'AI 原创候选' : item.source_url} tone="violet" onClick={() => onOpen('personal', item.id)} />)}</div>
    </div> : null}

    <div className="menu-section">
      <h2 className="group-title">内置文章</h2>
      <div className="menu-group">{passages.map((passage) => <ArticleRow key={passage.id} title={passage.title} detail={`${passage.paragraphs.length} 段 · 点词查释义，可离线复述`} tone="green" onClick={() => onOpen('builtin', passage.id)} />)}</div>
    </div>
  </section>;
}

function ArticleRow({ title, detail, tone, onClick }: { title: string; detail: string; tone: string; onClick: () => void }) {
  return <button className="menu-row" aria-label={title} onClick={onClick}>
    <span className={`menu-icon tone-${tone}`}><AppIcon name="book" size={20} /></span>
    <span><strong>{title}</strong><small className="ellipsis">{detail}</small></span>
    <AppIcon name="chevron" size={18} />
  </button>;
}
