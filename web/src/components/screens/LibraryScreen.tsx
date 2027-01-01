'use client';
import { useEffect, useRef, useState } from 'react';
import { approveWord, getLearningHub, importCatalog, savePersonalHook } from '@/lib/learning-hub';
import { dueLabel, hookOf } from '@/lib/local-content';
import { saveBackupFile } from '@/lib/backup-files';
import bundledPack from '@/lib/ecdict-common.json';
import shortMeanings from '@/lib/common-meanings.json';
import { briefMeaning } from '@/lib/lookup';
import { AiVocabularyPanel } from '../AiVocabularyPanel';
import { AppIcon } from '../AppIcon';
import { CatalogEditor } from '../CatalogEditor';
import { speakText } from '../practice/audio';
import { PackList } from '../PackList';
import { useAiEnabled } from '../app/hooks';
import { markKnown } from '@/lib/api';
import { firmness, FIRMNESS, type Firmness } from '@/lib/habits';
import { isPackWord } from '@/lib/word-packs';
import type { CatalogEntry } from '@/lib/learning-extension';
import type { WordCard } from '@/lib/types';
import type { Router } from '../app/router';
import { MenuRow } from './TodayScreen';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const PACK_TEMPLATE = { format: 'lexis.content-pack.v1', source_url: 'https://example.org/your-licensed-source', license: '填写真实许可', version: '1', words: [{ word: 'example', meaning_zh: '例子', example: 'This is an example.', collocations: ['an example of'], topics: ['daily'] }] };

const PAGE = 10;

/** The words on this device, and one lock around everything that changes them. */
function useWords(onChanged: () => void) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function refresh() { setHub(await getLearningHub()); }
  useEffect(() => { refresh().catch(() => setMessage('学习资料暂时无法读取。')); }, []);

  async function action(run: () => Promise<unknown>, changesQueue = true) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await run();
      await refresh();
      if (changesQueue) onChanged();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { hub, message, setMessage, busy, action, refresh };
}

/** Where a word comes from, in words the learner can use. */
function originOf(word: WordCard, entry?: CatalogEntry): string {
  const rank = entry?.generation?.screening?.rank, often = rank ? `词频第 ${rank} 位（ECDICT）。` : '';
  if (entry && isPackWord(entry)) return `${entry.generation!.reason}释义对照过词典，例句由 AI 编写，没有人工核对。${often}`;
  if (entry?.reviewed_by === 'agent') return `AI 选的词：${entry.generation!.reason} 释义对照过词典，例句和搭配没有人工核对。模型：${entry.generation!.model}。${often}`;
  if (!entry || word.provenance === 'legacy_seed_unverified') return '应用自带的示范词，来源还没核对。';
  return word.provenance?.includes('skywind3000/ECDICT') ? '释义来自开源词典 ECDICT，你看过之后加入。' : `来源：${word.provenance}`;
}
const FILTERS: Firmness[] = ['new', 'growing', 'firm', 'waiting', 'known'];
/** Words being learnt. Everything else about the library is one tap away, on a screen of its own. */
export function LibraryScreen({ router, onChanged }: { router: Router; onChanged: () => void }) {
  const { hub, message, setMessage, action, refresh } = useWords(onChanged);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Firmness | null>(null);
  if (!hub) return <p className="loading" role="status">{message || '正在打开词库…'}</p>;
  const firm = firmness({ attempts: hub.attempts, extension: hub.extension, progress: hub.progress }), kinds = new Map(hub.words.map((word) => [word.word, firm(word.word)]));
  const catalog = hub.extension.catalog;
  const pending = catalog.filter((word) => !word.reviewed).length;
  // Words in progress come first, the ones waiting and the ones already known last.
  const order: Firmness[] = ['new', 'growing', 'firm', 'waiting', 'known'], entries = new Map(catalog.map((word) => [word.word, word]));
  const words = hub.words.filter((word) => (!filter || kinds.get(word.word) === filter) && (!query || word.word.includes(query.toLowerCase()) || word.meaning_zh.includes(query)))
    .sort((a, b) => order.indexOf(kinds.get(a.word)!) - order.indexOf(kinds.get(b.word)!) || Number(entries.has(b.word)) - Number(entries.has(a.word)));

  return <section className="stack">
    <div className="menu-group">
      <MenuRow title="添加新词" icon="plus" onClick={() => router.push({ name: 'add-words' })} />
      {pending ? <MenuRow title="确认新词" value={`${pending} 个`} icon="check" onClick={() => router.push({ name: 'review-words' })} /> : null}
    </div>
    <input className="search-field" type="search" aria-label="搜索单词" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`搜索 ${hub.words.length} 个在学的词`} />
    <div className="chip-row" role="group" aria-label="按记得多牢筛选">{FILTERS.map((kind) => { const count = [...kinds.values()].filter((item) => item === kind).length; return count ? <button key={kind} className="chip" aria-pressed={filter === kind} onClick={() => setFilter(filter === kind ? null : kind)}><i className={`firm-dot ${kind}`} />{FIRMNESS[kind]} {count}</button> : null; })}</div>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {words.length ? <div className="menu-group">{words.slice(0, 50).map((word) => {
      const entry = entries.get(word.word), kind = kinds.get(word.word)!;
      const hook = hookOf(hub.extension.hooks, word.word) ?? '';
      return <details className="word-row" key={word.word}><summary><strong>{word.word}</strong><span>{briefMeaning(word.meaning_zh)}</span><i className={`firm-dot ${kind}`} title={FIRMNESS[kind]} /></summary><div className="more-list">
        <p>{FIRMNESS[kind]}{hub.progress[`word:${word.word}:meaning_to_form`] ? `，${dueLabel(hub.progress[`word:${word.word}:meaning_to_form`].due_at)}再问` : ''}</p>
        <div className="card-actions"><button className="secondary-button" onClick={() => speakText(word.word, setMessage, word.example || undefined)}>听发音</button>
        <button className="secondary-button" onClick={() => action(() => markKnown([word.word], kind !== 'known'))}>{kind === 'known' ? '还是要背' : '早就会了'}</button></div>
        {word.example ? <div><h3>例句</h3><p>{word.example}</p></div> : null}
        {word.collocations.length ? <div><h3>搭配</h3><p>{word.collocations.join(' · ')}</p></div> : null}
        {word.family.length ? <div><h3>词族</h3><p>{word.family.join(' · ')}</p></div> : null}
        {word.roots.length ? <div><h3>构词</h3><p>{word.roots.join(' · ')}{entry?.reviewed_by === 'agent' ? '（按词形推断，不是词源）' : '（来源还没核对）'}</p></div> : null}
        {word.memory_hooks.length ? <div><h3>联想</h3><p>{word.memory_hooks.join('；')}</p></div> : null}
        <label>我的联想<textarea maxLength={2000} defaultValue={hook} onBlur={(event) => { if (event.target.value.trim() !== hook) action(() => savePersonalHook(word.word, event.target.value), false); }} placeholder="一个画面，一段经历…" /></label>
        {entry ? <CatalogEditor card={entry} onSaved={async () => { await refresh(); onChanged(); }} /> : null}
        <small>{originOf(word, entry)}</small>
      </div></details>;
    })}</div> : <p className="loading">没有找到。</p>}
    {words.length > 50 ? <p className="tip">先显示前 50 个，其他的可以搜索。</p> : null}
  </section>;
}

/** Imported and looked-up words wait here. The learner reads a short page of meanings, unticks what is wrong, and adds the rest. */
export function ReviewWordsScreen({ router, onChanged }: { router: Router; onChanged: () => void }) {
  const { hub, message, setMessage, busy, action, refresh } = useWords(onChanged);
  const [query, setQuery] = useState('');
  const [left, setLeft] = useState<string[]>([]);
  if (!hub) return <p className="loading" role="status">{message || '正在打开…'}</p>;
  // Words the learner added come first. Then easy ones for a beginner, the less common ones for anybody else.
  const { level } = hub.extension.profile;
  const upward = level === '刚开始' || level === '未诊断';
  const pending = hub.extension.catalog.filter((word) => !word.reviewed)
    .sort((a, b) => Number(a.frequency_rank > 0) - Number(b.frequency_rank > 0) || (upward ? 1 : -1) * (a.frequency_rank - b.frequency_rank));
  const page = pending.filter((word) => !left.includes(word.word) && (!query || word.word.includes(query.toLowerCase()) || word.meaning_zh.includes(query))).slice(0, PAGE);
  if (!pending.length) return <section className="stack"><div className="panel empty-state">
    <span className="empty-icon"><AppIcon name="check" size={34} /></span><h2>都确认完了</h2>
    <button className="primary-button" onClick={() => router.push({ name: 'add-words' })}>添加新词</button>
  </div>{message ? <p role="status" className="hook-box">{message}</p> : null}</section>;
  return <section className="stack">
    <p className="lead">看一遍释义，没问题就一起加入。</p>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    <div className="menu-group">{page.map((word) => <details className="word-row" key={word.word}><summary><strong>{word.word}</strong><span>{word.meaning_zh}</span></summary><div className="more-list">
      {word.example ? <p>{word.example}</p> : null}
      {word.collocations.length ? <div><h3>搭配</h3><p>{word.collocations.join(' · ')}</p></div> : null}
      {word.memory_hooks.length ? <div><h3>联想</h3><p>{word.memory_hooks.join('；')}</p></div> : null}
      {word.generation ? <div><h3>AI 为什么选它</h3><p>{word.generation.reason}（{word.generation.model}）</p></div> : null}
      <div className="card-actions">
        <button className="secondary-button" disabled={busy} onClick={() => setLeft([...left, word.word])}>先不加</button>
        <button className="secondary-button" disabled={busy} onClick={() => action(() => approveWord(word.word))}>只加这个</button>
      </div>
      <CatalogEditor card={word} onSaved={async () => { await refresh(); onChanged(); }} />
      <small>来源：{word.source_url}<br />{word.license} · 版本 {word.content_version}</small>
    </div></details>)}</div>
    {page.length ? <button className="primary-button big center" disabled={busy} onClick={() => action(async () => {
      for (const word of page) await approveWord(word.word);
      setMessage(`已加入 ${page.length} 个词。`);
    })}>{busy ? '正在加入…' : `加入这 ${page.length} 个词`}</button> : <p className="loading">没有找到。</p>}
    <input className="search-field" type="search" aria-label="搜索单词" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`在 ${pending.length} 个词里找`} />
    {left.length ? <button className="text-button center" onClick={() => setLeft([])}>显示跳过的 {left.length} 个</button> : null}
  </section>;
}

/** Three ways to get words, the easiest first. */
export function AddWordsScreen({ router, onChanged, onOpenAiSettings }: { router: Router; onChanged: () => void; onOpenAiSettings: () => void }) {
  const { hub, message, setMessage, busy, action } = useWords(onChanged);
  const aiEnabled = useAiEnabled();
  if (!hub) return <p className="loading" role="status">{message || '正在打开…'}</p>;
  return <section className="stack">
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {aiEnabled === false
      ? <div className="panel stack"><h2>让 AI 选词</h2><p>说出目标，AI 就选好词直接开始背。需要先连接一个 AI。</p><button className="primary-button" onClick={onOpenAiSettings}>去连接 AI</button></div>
      : <AiVocabularyPanel profile={hub.extension.profile} onSaved={async (text) => { onChanged(); setMessage(text); window.scrollTo({ top: 0, behavior: 'instant' }); }} />}
    <h2 className="section-title">自带词包，不用联网</h2>
    <PackList hub={hub} busy={busy} onAdd={(run) => action(async () => { await run(); setMessage('加好了，从今天的新词开始学。'); })} />
    <button className="secondary-button" onClick={() => router.push({ name: 'material' })}>从自己的文章里挑词</button>
    <details className="fold"><summary>常用 1000 词</summary><div className="stack">
      <p>按词频排的基础词，不用联网。你看过释义再加入。</p>
      <button className="secondary-button" disabled={busy} onClick={() => action(async () => {
        // One or two senses that can be asked, picked from the same dictionary line.
        const short = shortMeanings.meanings as Record<string, string>;
        await importCatalog(JSON.stringify({ ...bundledPack, words: bundledPack.words.map((card) => ({ ...card, meaning_zh: Object.hasOwn(short, card.word) ? short[card.word] : card.meaning_zh })) }));
        router.push({ name: 'review-words' });
      })}>{busy ? '正在打开…' : '挑词'}</button>
      <small>释义来自开源词典 ECDICT，没有逐条审核。</small>
    </div></details>
    <details className="fold"><summary>导入自己的词书</summary><div className="stack">
      <p>JSON 文件，格式见模板。导入后同样要看过释义再加入。</p>
      <input type="file" accept=".json,application/json" aria-label="导入词书" disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) action(async () => {
          if (file.size > 10 * 1024 * 1024) throw Error('文件过大。');
          await importCatalog(await file.text());
          router.push({ name: 'review-words' });
        });
      }} />
      <button className="secondary-button" onClick={() => action(() => saveBackupFile(JSON.stringify(PACK_TEMPLATE, null, 2)), false)}>下载模板</button>
    </div></details>
  </section>;
}
