'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ReadingExplanation } from '@/lib/agent-learning-contracts';
import { explainInReading, translateSentence } from '@/lib/learning-agents';
import { addLookupWord, getLearningHub } from '@/lib/learning-hub';
import { glossSentence, learnableForms, loadDictionary, lookupWord, sentenceAt, wordAt, wordsIn, type Dictionary, type DictionaryEntry } from '@/lib/lookup';
import { AppIcon } from '../AppIcon';
import { speakText } from '../practice/audio';

/** What a screen can add to lookups that start inside one of its elements. */
export interface LookupScope {
  /** Called for every lookup inside the element, e.g. to record that help was used. */
  onLookup?: (kind: 'word' | 'sentence') => void;
  /** An extra button on the sentence sheet, e.g. "retell this sentence". */
  sentenceAction?: { label: string; run: (sentence: string) => void };
}
type Registered = { element: HTMLElement; options: RefObject<LookupScope> };
const LookupContext = createContext<{ register: (entry: Registered) => () => void } | null>(null);

/** Returns a ref callback; lookups that begin inside that element get the given options. */
export function useLookupScope(options: LookupScope) {
  const context = useContext(LookupContext);
  const latest = useRef(options);
  latest.current = options;
  return useCallback((element: HTMLElement | null) => {
    if (!element || !context) return;
    return context.register({ element, options: latest });
  }, [context]);
}

const INTERACTIVE = 'button, a, input, textarea, select, option, summary, audio, video, [role="button"], [role="radio"], [contenteditable="true"]';
const SKIPPED_TEXT = 'button, input, textarea, select, script, style, audio, video, [data-no-lookup], [hidden]';
const HIGHLIGHT = 'lexis-lookup';
const DOUBLE_TAP_MS = 420;
const NO_TAP = { time: -Infinity, x: 0, y: 0, word: '', spent: false };

function isBlock(element: Element) {
  return !/^(inline|contents|ruby)/.test(getComputedStyle(element).display);
}
function blockOf(node: Node): Element {
  let element = node.parentElement;
  while (element && element.parentElement && !isBlock(element)) element = element.parentElement;
  return element ?? document.body;
}
function caretAt(x: number, y: number): { node: Text; offset: number } | null {
  const source = document as unknown as {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const position = source.caretPositionFromPoint?.(x, y);
  if (position?.offsetNode.nodeType === Node.TEXT_NODE) return { node: position.offsetNode as Text, offset: position.offset };
  const range = source.caretRangeFromPoint?.(x, y);
  if (range?.startContainer.nodeType === Node.TEXT_NODE) return { node: range.startContainer as Text, offset: range.startOffset };
  return null;
}
function paint(range: Range | null) {
  const registry = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const Highlighter = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !Highlighter) return;
  if (range) registry.set(HIGHLIGHT, new Highlighter(range)); else registry.delete(HIGHLIGHT);
}

interface Hit { node: Text; word: string; wordRange: Range; sentence: string; sentenceRange: Range; }

/** The English word under a point, plus the sentence around it even when that spans several text nodes. */
function hitAt(x: number, y: number, target: Element): Hit | null {
  const caret = caretAt(x, y);
  if (!caret || !target.contains(caret.node)) return null;
  const span = wordAt(caret.node.data, caret.offset);
  if (!span) return null;
  const wordRange = document.createRange();
  wordRange.setStart(caret.node, span.start);
  wordRange.setEnd(caret.node, span.end);
  // A caret is returned for the nearest text even when the tap landed on blank space.
  if (![...wordRange.getClientRects()].some((rect) => x >= rect.left - 3 && x <= rect.right + 3 && y >= rect.top - 3 && y <= rect.bottom + 3)) return null;

  const block = blockOf(caret.node);
  const pieces: Array<{ node: Text; start: number }> = [];
  let text = '', anchor = -1;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).matches(SKIPPED_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).tagName === 'BR' || isBlock(node as Element)) text += '\n';
      continue;
    }
    if (node === caret.node) anchor = text.length;
    pieces.push({ node: node as Text, start: text.length });
    text += (node as Text).data;
  }
  const found = anchor < 0 ? null : sentenceAt(text, anchor + span.start);
  if (!found) return { node: caret.node, word: span.text, wordRange, sentence: span.text, sentenceRange: wordRange };
  const locate = (offset: number, end: boolean) => {
    for (let index = pieces.length - 1; index >= 0; index--) {
      const piece = pieces[index];
      if (end ? piece.start < offset : piece.start <= offset) return { node: piece.node, offset: Math.min(piece.node.data.length, offset - piece.start) };
    }
    return null;
  };
  const from = locate(found.start, false), to = locate(found.end, true);
  const sentenceRange = document.createRange();
  if (from && to) { sentenceRange.setStart(from.node, from.offset); sentenceRange.setEnd(to.node, to.offset); }
  return { node: caret.node, word: span.text, wordRange, sentence: found.text.replace(/\s+/g, ' ').trim(), sentenceRange: from && to ? sentenceRange : wordRange };
}

type TextView = { id: number; kind: 'word' | 'sentence'; word: string; sentence: string; action: LookupScope['sentenceAction'] | null; parent?: TextView };
type View = TextView | { id: number; kind: 'notice'; message: string };
type Library = { words: Map<string, string>; pending: Set<string> };
type Translation = { status: 'loading' } | { status: 'done'; text: string; model: string; fallback: boolean; saved: boolean } | { status: 'disabled' } | { status: 'error'; message: string };
type Explanation = { status: 'loading' } | { status: 'done'; value: ReadingExplanation; model: string; fallback: boolean } | { status: 'error'; message: string };

/**
 * App-wide lookup: tap any English word for its dictionary meaning, tap twice for
 * the sentence. It listens at the document, so screens need no wiring; a prompt
 * that tests recall opts out with `data-no-lookup`.
 */
export function LookupProvider({ routeKey, onOpenAiSettings, onLibraryChanged, children }: {
  routeKey: string;
  onOpenAiSettings: () => void;
  onLibraryChanged: () => void;
  children: ReactNode;
}) {
  const [view, setView] = useState<View | null>(null);
  const [dictionary, setDictionary] = useState<Dictionary | null>(null);
  const [dictionaryError, setDictionaryError] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [space, setSpace] = useState(0);
  const [settled, setSettled] = useState(true);
  const sheet = useRef<HTMLElement>(null);
  const scopes = useRef(new Set<Registered>());
  const ranges = useRef<{ word: Range; sentence: Range } | null>(null);
  const lastTap = useRef(NO_TAP);
  const serial = useRef(0);
  const current = useRef(0);

  const [context] = useState(() => ({
    register(entry: Registered) { scopes.current.add(entry); return () => { scopes.current.delete(entry); }; },
  }));

  const close = useCallback(() => {
    lastTap.current = NO_TAP;
    current.current = 0;
    ranges.current = null;
    paint(null);
    setView(null);
  }, []);

  const openDictionary = useCallback(() => {
    setDictionaryError(false);
    loadDictionary().then(setDictionary).catch(() => setDictionaryError(true));
  }, []);

  const show = useCallback((next: View) => {
    current.current = next.id;
    setTranslation(null);
    setExplanation(null);
    setAdded([]);
    setMessage('');
    setView(next);
    if (next.kind === 'notice') return;
    openDictionary();
    getLearningHub().then((hub) => setLibrary({
      words: new Map(hub.words.map((word) => [word.word, word.meaning_zh])),
      pending: new Set(hub.extension.catalog.filter((word) => !word.reviewed).map((word) => word.word)),
    })).catch(() => {});
    if (next.kind === 'sentence') {
      const owner = next.id;
      setTranslation({ status: 'loading' });
      translateSentence(next.sentence)
        .then((result) => { if (current.current === owner) setTranslation({ status: 'done', ...result }); })
        .catch((reason) => {
          if (current.current !== owner) return;
          const text = reason instanceof Error ? reason.message : '翻译失败，请重试。';
          setTranslation(text.includes('AI 未启用') ? { status: 'disabled' } : { status: 'error', message: text });
        });
    }
  }, [openDictionary]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
      const target = event.target;
      if (sheet.current?.contains(target)) return;
      if (target.closest(INTERACTIVE)) { close(); return; }
      const hit = hitAt(event.clientX, event.clientY, target);
      if (!hit) { close(); return; }
      const blocked = target.closest('[data-no-lookup]');
      if (blocked) {
        const notice = blocked.getAttribute('data-no-lookup');
        if (notice) show({ id: ++serial.current, kind: 'notice', message: notice }); else close();
        return;
      }
      // A drag selection is the reader's own gesture; a double click only ever selects the word itself.
      const selected = window.getSelection()?.toString().trim() ?? '';
      if (selected.length > hit.word.length + 2) return;
      if (target.closest('label')) event.preventDefault();

      const previous = lastTap.current;
      const again = event.timeStamp - previous.time < DOUBLE_TAP_MS && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 28 && previous.word === hit.word;
      lastTap.current = { time: event.timeStamp, x: event.clientX, y: event.clientY, word: hit.word, spent: again };
      // The second tap already opened the sentence; a third or fourth in the same burst must not flip it back.
      if (again && previous.spent) return;
      const kind = again && wordsIn(hit.sentence).length > 1 ? 'sentence' : 'word';
      if (again && kind === 'word') return;
      if (kind === 'sentence') window.getSelection()?.removeAllRanges();

      let action: LookupScope['sentenceAction'] | null = null;
      for (const scope of scopes.current) {
        if (!scope.element.contains(hit.node)) continue;
        scope.options.current.onLookup?.(kind);
        action = scope.options.current.sentenceAction ?? action;
      }
      ranges.current = { word: hit.wordRange, sentence: hit.sentenceRange };
      paint(kind === 'sentence' ? hit.sentenceRange : hit.wordRange);
      show({ id: ++serial.current, kind, word: hit.word, sentence: hit.sentence, action });
    }
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') close(); }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
  }, [close, show]);

  useEffect(() => close, [routeKey, close]);

  // The Android shell asks this before it navigates back, so the back key closes an open sheet first.
  useEffect(() => {
    const host = window as unknown as { lexisHandleBack?: () => boolean };
    host.lexisHandleBack = () => {
      if (!current.current) return false;
      close();
      return true;
    };
    return () => { delete host.lexisHandleBack; };
  }, [close]);

  // Warm the dictionary shortly after start, so a first tap is instant and still works if the network drops later.
  useEffect(() => {
    const timer = setTimeout(() => { loadDictionary().then(setDictionary).catch(() => {}); }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // A notice is only a nudge; it leaves on its own.
  useEffect(() => {
    if (view?.kind !== 'notice') return;
    const timer = setTimeout(close, 2600);
    return () => clearTimeout(timer);
  }, [view, close]);

  // Reserve scroll room for the sheet and keep the tapped text visible above it.
  useEffect(() => {
    const element = sheet.current;
    if (!view || !element) { setSpace(0); return; }
    const observer = new ResizeObserver(() => setSpace(element.offsetHeight));
    observer.observe(element);
    // Until the double-tap window has passed, the sheet lets taps through and the page
    // stays put; otherwise the second tap would land on the sheet or on scrolled text.
    setSettled(view.kind !== 'word');
    const timer = setTimeout(() => {
      setSettled(true);
      const range = ranges.current && (view.kind === 'sentence' ? ranges.current.sentence : ranges.current.word);
      if (!range) return;
      const bottom = range.getBoundingClientRect().bottom, top = element.getBoundingClientRect().top;
      if (bottom > top - 12) window.scrollBy({ top: bottom - top + 28, behavior: 'smooth' });
    }, view.kind === 'word' ? DOUBLE_TAP_MS + 40 : 80);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [view?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function explain(target: TextView) {
    const owner = target.id;
    setExplanation({ status: 'loading' });
    explainInReading(target.kind === 'word' ? target.word : target.sentence, target.sentence, target.kind === 'word' ? 'word' : 'sentence')
      .then((result) => { if (current.current === owner) setExplanation({ status: 'done', ...result }); })
      .catch((reason) => { if (current.current === owner) setExplanation({ status: 'error', message: reason instanceof Error ? reason.message : '讲解失败，请重试。' }); });
  }

  function openAiSettings() { close(); onOpenAiSettings(); }

  function body(target: TextView) {
    const entries = dictionary && target.kind === 'word' ? lookupWord(dictionary, target.word) : [];
    const forms = dictionary && target.kind === 'word' ? learnableForms(dictionary, target.word) : [];
    const own = target.kind === 'word' && library ? [target.word, target.word.toLowerCase(), ...forms.map((form) => form.word)].find((word) => library.words.has(word)) : undefined;
    const statusOf = (word: string) => !library ? 'unknown' : library.words.has(word) ? 'learning' : library.pending.has(word) || added.includes(word) ? 'pending' : 'new';
    const exact = entries[0]?.word.toLowerCase() === target.word.toLowerCase() ? entries[0] : null;
    const glosses = dictionary && target.kind === 'sentence' ? glossSentence(dictionary, target.sentence) : [];

    async function add(form: DictionaryEntry) {
      if (!dictionary) return;
      try {
        await addLookupWord({ word: form.word, phonetic: form.phonetic, meaning_zh: form.senses.join('；') }, dictionary);
        setAdded((words) => [...words, form.word]);
        setMessage('已把 ' + form.word + ' 加入词库。开启 AI 时会自动写好词条并开始学习（每天最多处理一次）；也可以现在到“待核对”确认。');
        onLibraryChanged();
      } catch (reason) {
        setMessage(reason instanceof Error ? reason.message : '加入失败，请重试。');
      }
    }

    return <>
      <div className="lookup-head">
        <div className="lookup-title">
          {target.kind === 'word' ? <><strong className="lookup-word">{target.word}</strong>{exact?.phonetic ? <span className="phonetic">/{exact.phonetic}/</span> : null}</> : <strong>句子翻译</strong>}
        </div>
        <button className="icon-button plain" aria-label="朗读" onClick={() => speakText(target.kind === 'word' ? target.word : target.sentence, setMessage)}><AppIcon name="volume" size={20} /></button>
        <button className="icon-button plain" aria-label="关闭释义" onClick={close}><AppIcon name="close" size={20} /></button>
      </div>

      {target.kind === 'sentence' ? <p className="lookup-quote">{target.sentence}</p> : null}
      {target.parent ? <button className="text-button lookup-back" onClick={() => { const parent = target.parent!; current.current = parent.id; if (ranges.current) paint(ranges.current.sentence); setExplanation(null); setMessage(''); setView(parent); }}>← 回到整句</button> : null}

      {target.kind === 'sentence' && translation ? <div className="lookup-translation">
        {translation.status === 'loading' ? <p role="status" className="muted">正在翻译这句话…</p> : null}
        {translation.status === 'done' ? <><p>{translation.text}</p><small>{translation.saved ? '本机已保存的翻译' : `${translation.model} · AI 候选翻译`}{translation.fallback ? ' · 已转主模型' : ''}</small></> : null}
        {translation.status === 'disabled' ? <div className="lookup-gate"><span>整句翻译需要联网 AI；下面是离线的逐词释义。</span><button className="text-button" onClick={openAiSettings}>去开启 AI</button></div> : null}
        {translation.status === 'error' ? <div role="alert" className="lookup-gate"><span>{translation.message}</span><button className="text-button" onClick={() => show({ ...target, id: ++serial.current })}>重试</button></div> : null}
      </div> : null}

      {own ? <p className="lookup-own"><span className="badge tone-blue">词库</span>{library!.words.get(own)}</p> : null}
      {!dictionary && !dictionaryError ? <p role="status" className="muted">正在打开词典…</p> : null}
      {dictionaryError ? <div role="alert" className="lookup-gate"><span>词典没有加载成功。</span><button className="text-button" onClick={openDictionary}>重试</button></div> : null}

      {dictionary && target.kind === 'word' ? entries.length
        ? <div className="lookup-entries">{entries.map((item) => <div key={item.word}>
          {item !== exact ? <p className="lookup-lemma">{item.word}{item.phonetic ? <span className="phonetic">/{item.phonetic}/</span> : null}</p> : null}
          {item.senses.map((sense) => <p key={sense}>{sense}</p>)}
        </div>)}</div>
        : <p className="muted">本机词典里没有这个词。开启 AI 后可以用下面的“AI 语境讲解”。</p> : null}

      <div className="lookup-actions">
        {forms.map((form) => {
          const status = statusOf(form.word);
          // With one form there is nothing to tell apart; with two the learner sees which word each button means.
          const name = forms.length > 1 ? form.word + ' ' : '';
          return status === 'new' ? <button key={form.word} className="secondary-button" onClick={() => add(form)}>{name ? `加入 ${form.word}` : '加入生词本'}</button>
            : status === 'pending' ? <span key={form.word} className="badge">{name}已在待核对词库</span>
            : status === 'learning' ? <span key={form.word} className="badge tone-green">{name}学习中</span> : null;
        })}
        {target.kind === 'sentence' && target.action ? <button className="primary-button" onClick={() => { const action = target.action!; close(); action.run(target.sentence); }}>{target.action.label}</button> : null}
        {explanation?.status !== 'done' ? <button className="secondary-button" disabled={explanation?.status === 'loading'} onClick={() => explain(target)}>{explanation?.status === 'loading' ? '正在讲解…' : target.kind === 'word' ? 'AI 语境讲解' : 'AI 句子讲解'}</button> : null}
      </div>

      {glosses.length ? <ul className="gloss-list" aria-label="逐词释义">{glosses.map((row) => <li key={row.token}>
        <button onClick={() => show({ id: ++serial.current, kind: 'word', word: row.token, sentence: target.sentence, action: target.action, parent: target })}><strong>{row.token}</strong><span>{row.gloss}</span></button>
      </li>)}</ul> : null}

      {explanation?.status === 'error' ? <div role="alert" className="lookup-gate"><span>{explanation.message}</span>{explanation.message.includes('AI 未启用') ? <button className="text-button" onClick={openAiSettings}>去开启 AI</button> : null}</div> : null}
      {explanation?.status === 'done' ? <div className="lookup-explanation">
        <small>{explanation.fallback ? '已转主模型 · ' : ''}{explanation.model} · AI 候选解释</small>
        <h3>语境译义</h3><p>{explanation.value.translation}</p>
        <h3>{target.kind === 'word' ? '这个词怎么用' : '句子如何理解'}</h3><p>{explanation.value.explanation}</p><p>{explanation.value.usage}</p>
        <div className="hook-box"><strong>试着用一用</strong><p>{explanation.value.practice}</p></div>
        <small>{explanation.value.uncertainty}</small>
      </div> : null}

      {message ? <p role="status" className="lookup-message">{message}</p> : null}
      {dictionary && (entries.length || glosses.length) ? <small className="lookup-source">词典释义来自 ECDICT，未逐条审核。</small> : null}
    </>;
  }

  return <LookupContext.Provider value={context}>
    {children}
    {view ? <div aria-hidden="true" style={{ height: space }} /> : null}
    {view ? <aside ref={sheet} className={`lookup-sheet ${view.kind === 'notice' ? 'notice' : ''} ${settled ? '' : 'passthrough'}`} role="dialog" aria-live="polite" aria-label={view.kind === 'sentence' ? '句子翻译' : view.kind === 'word' ? '单词释义' : '提示'}>
      {view.kind === 'notice' ? <p>{view.message}</p> : body(view)}
    </aside> : null}
  </LookupContext.Provider>;
}
