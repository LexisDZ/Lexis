'use client';
import { useEffect, useRef, useState } from 'react';
import { MAX_MATERIAL, neededWords, onlyLink, pickWords, readPhoto, readShared, saveMaterial, sensesInText, type MaterialWord } from '@/lib/material';
import { wordsIn } from '@/lib/lookup';
import type { Router } from '../app/router';

/** The learner's own text: shared from another app, pasted or photographed. Words first, then the text itself. */
export function MaterialScreen({ text: given, aiEnabled, newLimit, router, onChanged }: { text?: string; aiEnabled: boolean; /** New words left for today. */ newLimit: number; router: Router; onChanged: () => void }) {
  const first = useRef(given ? readShared(given) : null), linkOnly = Boolean(first.current && onlyLink(first.current));
  const [needed, setNeeded] = useState<Array<{ word: string; meaning_zh: string }>>([]);
  const [title, setTitle] = useState(first.current?.title ?? '');
  const [text, setText] = useState(linkOnly ? '' : first.current?.text ?? '');
  const [words, setWords] = useState<MaterialWord[] | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  async function act(label: string, run: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setMessage('');
    try { await run(); } catch (error) { setMessage(error instanceof Error ? error.message : '没有成功，请重试。'); } finally { lock.current = false; setBusy(''); }
  }
  const choose = (body: string) => act('正在挑词…', async () => {
    if (wordsIn(body).length < 5) throw Error('这段英文太短了。');
    const found = await pickWords(body);
    setWords(found);
    neededWords(body, found.map((item) => item.word)).then(setNeeded).catch(() => setNeeded([]));
    // The dictionary lists every sense; a model can tell which one this text means. Without it, the first ones stand.
    if (aiEnabled && found.length) setWords(await sensesInText(found).catch(() => found));
  });
  useEffect(() => { if (first.current && !linkOnly && wordsIn(first.current.text).length >= 5) choose(first.current.text); }, []);
  const photo = (file: File | undefined) => file && act('正在读照片…', async () => { const found = await readPhoto(file); setText(found); setTitle((now) => now || wordsIn(found).slice(0, 6).join(' ')); });

  if (words) {
    const kept = words.filter((item) => !left.includes(item.word));
    return <section className="stack">
      <p className="lead">{words.length ? `这 ${words.length} 个值得学：你大概不会，别处也常见。会的就去掉勾。` : '这篇里没有挑到新词，直接读吧。'}</p>
      {words.length ? <div className="menu-group">{words.map((item) => <label className="pick-row" key={item.word}><input type="checkbox" checked={!left.includes(item.word)} onChange={(event) => setLeft(event.target.checked ? left.filter((word) => word !== item.word) : [...left, item.word])} /><span><strong>{item.word}</strong> {item.meaning_zh}{item.sentence ? <small>{item.sentence}</small> : null}</span></label>)}</div> : null}
      {needed.length ? <div className="panel stack"><h2>读懂这篇还需要</h2><dl className="glossary-list">{needed.map((item) => <div key={item.word}><dt>{item.word}</dt><dd>{item.meaning_zh}</dd></div>)}</dl><small>这些不常用，不用背，读的时候在文章开头能看到。</small></div> : null}
      <label>标题<input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <button className="primary-button big center" disabled={Boolean(busy)} onClick={() => act('正在保存…', async () => { const id = await saveMaterial(title, text, kept, first.current?.url, needed); onChanged(); router.replace({ name: 'reader', source: 'personal', id }); })}>{busy || (kept.length ? `学这 ${kept.length} 个词，去读原文` : '去读原文')}</button>
      {kept.length ? <p className="tip center">这些词排在新词的最前面{newLimit ? kept.length > newLimit ? '，一天学不完的排到后面几天' : '' : '，今天的新词学够了，从明天开始'}。</p> : null}
      {message ? <p role="alert" className="hook-box">{message}</p> : null}
      <button className="text-button center" disabled={Boolean(busy)} onClick={() => setWords(null)}>改一下原文</button>
    </section>;
  }
  return <section className="stack">
    {linkOnly ? <div className="hook-box"><p>只收到了标题和网址，没有正文：那个 App 分享时只给了这些。</p><p>打开网页，长按选中要读的部分，点“复制”，再回来粘贴。</p><a className="text-button" href={first.current!.url} target="_blank" rel="noreferrer">打开网页</a></div> : <p className="lead">放进一段英文：新闻、邮件、课本、说明书都行。</p>}
    <div className="panel stack">
      <label>英文<textarea rows={8} maxLength={MAX_MATERIAL} value={text} disabled={Boolean(busy)} placeholder="粘贴在这里" onChange={(event) => setText(event.target.value)} /></label>
      <button className="primary-button" disabled={Boolean(busy) || !text.trim()} onClick={() => { setTitle(title || readShared(text).title); choose(text); }}>{busy || '挑出值得学的词'}</button>
      {aiEnabled ? <label className="file-button">拍照或选图片<input type="file" accept="image/*" disabled={Boolean(busy)} onChange={(event) => photo(event.target.files?.[0])} /></label> : <p className="tip">连接能看图片的 AI 后，还可以拍照识别。</p>}
    </div>
    {message ? <p role="alert" className="hook-box">{message}</p> : null}
    <p className="tip center">也可以在别的 App 里选中文字或点“分享”，选 Lexis。</p>
  </section>;
}
