'use client';
import { useEffect, useRef, useState } from 'react';
import { approveWord, getLearningHub, importCatalog, savePersonalHook } from '@/lib/learning-hub';
import { hookOf } from '@/lib/local-content';
import { saveBackupFile } from '@/lib/backup-files';
import bundledPack from '@/lib/ecdict-common.json';
import { AiVocabularyPanel } from '../AiVocabularyPanel';
import { CatalogEditor } from '../CatalogEditor';
import { speakText } from '../practice/audio';
import { useAiEnabled } from '../app/hooks';
import type { LibrarySection } from '../app/router';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
const PACK_TEMPLATE = { format: 'lexis.content-pack.v1', source_url: 'https://example.org/your-licensed-source', license: '填写真实许可', version: '1', words: [{ word: 'example', meaning_zh: '例子', example: 'This is an example.', collocations: ['an example of'], topics: ['daily'] }] };

/** Words in three states: waiting for review, already learning, and ways to add more. */
export function LibraryScreen({ initialSection, onChanged, onOpenAiSettings }: {
  initialSection?: LibrarySection;
  /** Called when the set of learnable words changes, because the running queue is then stale. */
  onChanged: () => void;
  onOpenAiSettings: () => void;
}) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [section, setSection] = useState<LibrarySection | null>(initialSection ?? null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const aiEnabled = useAiEnabled();

  async function refresh() {
    const next = await getLearningHub();
    setHub(next);
    setSection((value) => value ?? (next.extension.catalog.some((word) => !word.reviewed) ? 'pending' : 'learned'));
  }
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

  if (!hub) return <p className="loading" role="status">{message || '正在读取词库…'}</p>;
  const matches = (word: string, meaning: string) => !query || word.includes(query.toLowerCase()) || meaning.includes(query);
  const allPending = hub.extension.catalog.filter((word) => !word.reviewed);
  const pending = allPending.filter((word) => matches(word.word, word.meaning_zh));
  // Words the learner or the agent added come before the built-in demo words.
  const added = new Set(hub.extension.catalog.map((word) => word.word));
  const learned = hub.words.filter((word) => matches(word.word, word.meaning_zh)).sort((a, b) => Number(added.has(b.word)) - Number(added.has(a.word)));

  return <section className="stack learning-hub">
    <p className="library-summary">{hub.words.length} 个可练习词 · {allPending.length} 个待核对词</p>
    <div className="segmented" role="group" aria-label="词库分类">
      <button aria-pressed={section === 'pending'} onClick={() => setSection('pending')}>待核对{allPending.length ? ` ${allPending.length}` : ''}</button>
      <button aria-pressed={section === 'learned'} onClick={() => setSection('learned')}>学习中</button>
      <button aria-pressed={section === 'add'} onClick={() => setSection('add')}>添加新词</button>
    </div>
    {message ? <p role="status" className="hook-box">{message}</p> : null}
    {section !== 'add' ? <label className="search-field"><span className="sr-only">搜索单词</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索英文或中文" /></label> : null}

    {section === 'pending' ? <>
      {!allPending.length ? <div className="panel empty-state"><h2>没有待核对的词</h2><p>导入的词书和候选包会先到这里，确认释义后进入学习。开启 AI 时，查词加入的词会自动写好词条并进入学习（每天最多处理一次）；和正在学的词容易混淆的，要等那个词记牢。</p><button className="primary-button" onClick={() => setSection('add')}>添加新词</button></div> : null}
      {pending.slice(0, 30).map((word) => <article className="panel stack" key={word.word}>
        <h3>{word.word} · {word.generation ? 'AI 生成，待核对' : '待核对'}</h3>
        <p>{word.meaning_zh}</p>
        {word.example ? <p>{word.example}</p> : null}
        {word.generation ? <div className="hook-box"><p>选词理由：{word.generation.reason}</p><p>搭配：{word.collocations.join(' · ')}</p><p>记忆场景：{word.memory_hooks.join('；')}</p><small>模型：{word.generation.model} · {word.generation.prompt_version}</small></div> : null}
        <small>来源：{word.source_url}<br />许可：{word.license} · 版本 {word.content_version}</small>
        <button className="primary-button" disabled={busy} onClick={() => action(() => approveWord(word.word))}>我已核对此词，加入学习</button>
        <CatalogEditor card={word} onSaved={async () => { await refresh(); onChanged(); }} />
      </article>)}
      {pending.length > 30 ? <p className="task-instruction">先显示前 30 个，可用搜索查找其他词。</p> : null}
    </> : null}

    {section === 'learned' ? <>
      {learned.slice(0, 50).map((word) => {
        const entry = hub.extension.catalog.find((item) => item.word === word.word);
        const hook = hookOf(hub.extension.hooks, word.word) ?? '';
        return <details className="fold" key={word.word}><summary>{word.word}{entry?.reviewed_by === 'agent' ? <span className="badge tone-blue">AI 选词</span> : null}<span className="fold-meta">{word.meaning_zh}</span></summary><div className="stack">
          <button className="secondary-button" onClick={() => speakText(word.word, setMessage)}>听发音</button>
          <p>{word.example}</p>
          <p>搭配：{word.collocations.join(' · ') || '暂缺'}</p>
          <p>词族：{word.family.join(' · ') || '暂缺'}</p>
          <p>构词：{word.roots.join(' · ') || '暂缺'}{word.roots.length ? entry?.reviewed_by === 'agent' ? '（按词形和词典释义推断，不是词源）' : '（需核对来源）' : ''}</p>
          <p>{word.memory_hooks.join('；')}</p>
          {entry?.reviewed_by === 'agent' ? <div className="hook-box"><p>选词理由：{entry.generation!.reason}</p><small>AI 选词：释义已与词典对照，例句和搭配未经人工核对。模型：{entry.generation!.model}{entry.generation!.screening?.rank ? ` · 词频第 ${entry.generation!.screening.rank} 位（ECDICT）` : ''}</small></div> : null}
          <small>{word.provenance ?? '来源未核实'}</small>
          <label>属于你的联想<textarea maxLength={2000} defaultValue={hook} onBlur={(event) => { if (event.target.value.trim() !== hook) action(() => savePersonalHook(word.word, event.target.value), false); }} placeholder="一个画面、一段经历、一个容易混淆的词…" /></label>
          {entry ? <CatalogEditor card={entry} onSaved={async () => { await refresh(); onChanged(); }} /> : null}
        </div></details>;
      })}
      {learned.length > 50 ? <p className="task-instruction">先显示前 50 个，可用搜索查找其他词。</p> : null}
    </> : null}

    {section === 'add' ? <>
      <div className="panel stack">
        <h3>加载常见词 1000</h3>
        <p>开源词典聚合数据，非人工审核课程；保留原释义和版本，未虚构例句与 CEFR。加载后逐词核对。</p>
        <button className="secondary-button" disabled={busy} onClick={() => action(async () => {
          const count = await importCatalog(JSON.stringify(bundledPack));
          setMessage('已加载 ' + count + ' 个候选词，请逐词核对后加入学习。');
          setSection('pending');
        })}>加载 ECDICT 常见词 1000</button>
      </div>
      {aiEnabled === false
        ? <div className="panel stack"><h3>让 AI 选词</h3><p>开启联网 AI 后，可以按你的目标自动选词并加入学习。</p><button className="secondary-button" onClick={onOpenAiSettings}>去开启 AI</button></div>
        : <AiVocabularyPanel profile={hub.extension.profile} onSaved={async (text) => { setQuery(''); await refresh(); onChanged(); setMessage(text); setSection('learned'); }} />}
      <details className="fold"><summary>导入有来源的词书</summary><div className="stack">
        <p>JSON 格式 lexis.content-pack.v1。导入后先核对释义、例句、来源和许可，再逐词确认进入学习。</p>
        <input type="file" accept=".json,application/json" aria-label="导入词书" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) action(async () => {
            if (file.size > 10 * 1024 * 1024) throw Error('文件过大。');
            const count = await importCatalog(await file.text());
            setMessage('已导入 ' + count + ' 个候选词。');
            setSection('pending');
          });
        }} />
        <button className="secondary-button" onClick={() => action(() => saveBackupFile(JSON.stringify(PACK_TEMPLATE, null, 2)), false)}>下载词书格式模板</button>
      </div></details>
    </> : null}
  </section>;
}
