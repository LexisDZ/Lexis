/**
 * Word packs that come with the app, for days without a model. Written offline by an AI and checked against the
 * dictionary by web/scripts/build-word-packs.mjs, so entries carry the same marks as words the agent wrote.
 */
import { saveAgentWords, settledWords } from './ai-vocabulary';
import { emptyExtension, type CatalogEntry } from './learning-extension';
import { localTransaction, readLocalState, type LocalState } from './local-store';
import { loadDictionary } from './lookup';
import { wordBuild } from './word-family';

export const PACK_VERSION = 'word-pack-v1';
export interface PackInfo { id: string; title: string; goal: string; detail: string; count: number; }
/** `words` of a pack are names only; each word has one entry, whatever packs it is in. */
interface PackFile { author: string; written_at: string; packs: Array<PackInfo & { words: string }>; entries: Map<string, PackWord>; }
export interface PackWord { word: string; meaning_zh: string; example: string; collocations: string[]; /** A small situation to write about in which the word comes up. */ task: string; }

let loading: Promise<PackFile> | null = null;
/** Its own chunk, read only when a pack is chosen or runs out. */
export function loadPacks(): Promise<PackFile> {
  loading ??= import('./word-packs.json').then((module) => {
    const file = ((module as { default?: unknown }).default ?? module) as Omit<PackFile, 'entries'> & { entries: string };
    return { ...file, entries: new Map(file.entries.split('\n').map((line) => { const [word, meaning_zh, example, phrases, task] = line.split('\t'); return [word, { word, meaning_zh, example, collocations: phrases.split('; '), task }] as const; })) };
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
export const packWords = (file: PackFile, pack: { words: string }): PackWord[] => pack.words.split(' ').map((word) => file.entries.get(word)!);

/** What the learner can say they study for, each with the pack to begin with. */
export const GOALS = ['日常交流', '旅行', '工作', '四级', '六级', '雅思', '读论文'] as const;
const PATHS: Record<string, string[]> = {
  日常交流: ['daily', 'travel', 'work', 'cet4', 'cet6', 'ielts', 'paper'], 旅行: ['travel', 'daily', 'work', 'cet4', 'cet6', 'ielts', 'paper'],
  工作: ['work', 'daily', 'travel', 'cet4', 'cet6', 'paper', 'ielts'], 四级: ['cet4', 'cet6', 'work', 'paper', 'ielts', 'travel', 'daily'],
  六级: ['cet6', 'cet4', 'paper', 'ielts', 'work', 'travel', 'daily'], 雅思: ['ielts', 'paper', 'cet6', 'cet4', 'work', 'travel', 'daily'], 读论文: ['paper', 'cet6', 'ielts', 'cet4', 'work', 'travel', 'daily'],
};
/** Packs for a goal, best first. A goal in the learner's own words is matched by what it mentions. */
export function packOrder(goal: string, level: string): string[] {
  const known = PATHS[goal] ?? PATHS[/四级|cet-?4/i.test(goal) ? '四级' : /六级|考研|cet-?6/i.test(goal) ? '六级' : /雅思|托福|ielts|toefl|留学/i.test(goal) ? '雅思' : /旅|出国|出差|travel/i.test(goal) ? '旅行' : /论文|学术|科研|paper/i.test(goal) ? '读论文' : /工作|职场|面试|商务/.test(goal) ? '工作' : /考/.test(goal) ? '四级' : '日常交流'];
  // Somebody at the very start learns the first three hundred words, then everyday ones, whatever the goal.
  return level === '刚开始' ? ['starter', ...(['daily', 'travel', 'work'].includes(known[0]) ? [known[0]] : ['daily']), ...known].filter((id, at, all) => all.indexOf(id) === at) : [...known, 'starter'];
}

const BUILT_IN_BATCH = '内置词库补充';
/** A pack holds up to three thousand words. They come in as they are needed, so the library shows what is near. */
export const PORTION = 40;
/** Which words of a pack come next: those the two-minute check does not already count as known, in the pack's own order. */
function nextPortion(words: PackWord[], taken: Set<string>, ranks: Map<string, number>, counted: number): PackWord[] {
  const open = words.filter((item) => !taken.has(item.word)), likelyKnown = (item: PackWord) => (ranks.get(item.word) ?? Infinity) < counted * 0.6;
  return [...open.filter((item) => !likelyKnown(item)), ...open.filter(likelyKnown)].slice(0, PORTION);
}
/** Puts the next words of a pack into learning, the first time also the pack itself. Words already in the library keep their entry. Returns how many are new. */
export async function addPack(id: string): Promise<number> {
  const file = await loadPacks(), pack = file.packs.find((item) => item.id === id);
  if (!pack) throw Error('没有这个词包。');
  const dictionary = await loadDictionary(), state = await readLocalState(), batch = 'pack-' + id;
  // The same rule as for saving, so a portion holds only words that can really be added.
  const taken = settledWords(state);
  const entries = nextPortion(packWords(file, pack), taken, dictionary.ranks, state.extension?.placement?.words ?? 0).map((item): CatalogEntry => {
    const build = wordBuild(dictionary, item.word);
    return {
      word: item.word, meaning_zh: item.meaning_zh, example: item.example, phonetic: dictionary.entries.get(item.word)?.[0] ?? '', cefr: '未标注', ielts_band: 0, frequency_rank: 0,
      roots: build ? [build.label] : [], family: build ? [build.base] : [], collocations: item.collocations, memory_hooks: [], topics: [pack.title], prerequisites: [],
      source_url: 'urn:lexis:ai:' + batch, license: 'AI 编写，随应用自带；释义取自 ECDICT（MIT）', content_version: PACK_VERSION, reviewed: true, reviewed_by: 'agent', quality_status: 'unverified',
      generation: { batch_id: batch, model_id: 'bundled', model: file.author, api_format: '随应用自带', created_at: file.written_at, prompt_version: PACK_VERSION, goal: pack.goal, topic: pack.title, level: '未标注',
        reason: `来自自带词包“${pack.title}”。`, screening: { dictionary: dictionary.source_url, version: dictionary.version, rank: dictionary.ranks.get(item.word) ?? null } },
    };
  });
  const added = entries.length ? await saveAgentWords(entries, (state.restoreEpoch ?? '').split('#')[0], `自带词包：${pack.title}`) : [];
  await localTransaction(true, (current) => {
    const extension = current.extension ?? emptyExtension();
    extension.packs = [...new Set([...extension.packs ?? [], id])];
    current.extension = extension;
    // The twelve demo words were only there because nothing else was. Those never met make way.
    const met = new Set(Object.values(current.progress).map((progress) => progress.word));
    current.batches = current.batches.map((item) => item.trigger_reason === BUILT_IN_BATCH ? { ...item, words: item.words.filter((word) => met.has(word)) } : item).filter((item) => item.words.length);
  });
  return added.length;
}

export const isPackWord = (card: { content_version?: string }) => card.content_version === PACK_VERSION;
/** Words in learning that were never asked and that the learner did not mark as known. */
export function waitingWords(state: LocalState): string[] {
  const met = new Set(Object.values(state.progress).map((progress) => progress.word)), known = state.extension?.known ?? {};
  return [...new Set(state.batches.flatMap((batch) => batch.words))].filter((word) => !met.has(word) && !Object.hasOwn(known, word));
}
/** More words by themselves when a pack user is about to run out: first the rest of the packs in use, then the next one for the goal. */
export async function ensureWords(): Promise<void> {
  const state = await readLocalState(), extension = state.extension;
  if (!extension?.packs?.length || !extension.profile.newLimit || waitingWords(state).length >= extension.profile.newLimit * 2) return;
  let order = packOrder(extension.profile.goal, extension.profile.level);
  // The first three hundred words are for somebody at the start, not for one who has learnt a while.
  if (order[0] === 'starter' && !extension.packs.includes('starter') && new Set(Object.values(state.progress).map((item) => item.word)).size > 60) order = [...order.slice(1), 'starter'];
  // The goal's own pack goes first, also when the goal is new; then the rest of the packs in use, then others.
  const inUse = [...extension.packs].sort((a, b) => order.indexOf(a) - order.indexOf(b)), next = order.filter((id) => !extension.packs!.includes(id));
  for (const id of new Set([order[0], ...inUse, ...next])) if (await addPack(id)) return;
}
/** Situations for the writing exercise, by word. */
export async function writingTask(word: string): Promise<string> { try { return (await loadPacks()).entries.get(word)?.task ?? ''; } catch { return ''; } }
