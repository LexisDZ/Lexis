'use client';
import { useEffect, useState } from 'react';
import { addPack, loadPacks, packOrder, packWords } from '@/lib/word-packs';
import type { getLearningHub } from '@/lib/learning-hub';

type Hub = Awaited<ReturnType<typeof getLearningHub>>;
/** The packs that come with the app, those for the learner's goal first. The words are readable before anything is added. */
export function PackList({ hub, busy, onAdd }: { hub: Hub; busy: boolean; onAdd: (run: () => Promise<unknown>) => void }) {
  const [file, setFile] = useState<Awaited<ReturnType<typeof loadPacks>> | null>(null);
  useEffect(() => { loadPacks().then(setFile).catch(() => {}); }, []);
  const packs = file?.packs ?? [];
  const { profile, packs: mine = [], known = {} } = hub.extension, order = packOrder(profile.goal, profile.level), met = new Set(Object.values(hub.progress).map((item) => item.word));
  return <div className="menu-group">{[...packs].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map((pack) => {
    const words = packWords(file!, pack), learnt = words.filter((item) => met.has(item.word) || Object.hasOwn(known, item.word)).length, added = mine.includes(pack.id);
    return <details className="word-row" key={pack.id}><summary><strong>{pack.title}</strong><span>{added ? `学过 ${learnt} / ${pack.count}` : `${pack.count} 个词`}</span></summary><div className="more-list">
      <p>{pack.detail}</p>
      <p className="pack-words">{words.slice(0, 24).map((item) => `${item.word} ${item.meaning_zh}`).join('、')}…</p>
      {added ? <p>已经在学了，每天自动排几个，快学完时自动补上后面的。</p> : <button className="primary-button" disabled={busy} onClick={() => onAdd(() => addPack(pack.id))}>学这一包</button>}
    </div></details>;
  })}</div>;
}
