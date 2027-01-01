import { memoryField, type LearnerMemory } from './learner-memory';
import { emptyExtension, validateExtension, type CatalogEntry } from './learning-extension';
import { localTransaction, readLocalState, type LocalState } from './local-store';
import { activateCatalog, firmWords, WORDS } from './local-content';
import { loadDictionary, type Dictionary, type DictionaryEntry } from './lookup';
import { wordBuild } from './word-family';
import { isGrounded, rankBand, saidKnown, screenWords, type Screened } from './word-screening';

/** v3: the model proposes, this device screens, meanings must come from the dictionary, and both steps read the learner memory. */
export const VOCABULARY_PROMPT_VERSION = 'vocabulary-json-v3';
export interface VocabularyRequest { goal: string; topic: string; level: string; count: number; }
export interface GeneratedWord { word: string; meaning_zh: string; example: string; collocations: string[]; memory_hook: string; reason: string; }
export interface ModelInfo { modelId: string; model?: string; apiFormat?: string; }
/** Runs one prompt; `check` rejects a malformed answer so the caller can fall back to its main model. */
export type AskModel = (input: string, check: (text: string) => boolean) => Promise<ModelInfo & { text: string }>;
const WORD = /^[a-z]{2,30}(?:[-'][a-z]+)*$/;

export function validateVocabularyRequest(request: VocabularyRequest): void {
  for (const key of ['goal', 'topic', 'level'] as const) if (typeof request[key] !== 'string' || !request[key].trim() || request[key].length > 200) throw Error('请填写不超过 200 字的目标、主题和程度。');
  if (!Number.isInteger(request.count) || request.count < 1 || request.count > 12) throw Error('每次最多选 12 个单词。');
}
function readJson(raw: string): { words?: unknown } | null {
  return JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
}
const accepts = (parse: (text: string) => unknown) => (text: string) => { try { parse(text); return true; } catch { return false; } };

/** What the device knows about the learner's vocabulary, so that the model does not propose words that are screened out again. */
export interface Reach { recognised?: number; band?: { floor: number; ceiling: number }; }
export function proposalPrompt(request: VocabularyRequest, exclude: string[], memory?: LearnerMemory, reach: Reach = {}): string {
  return JSON.stringify({
    task: 'Propose single English words that are genuinely useful for this learner and topic. Words only; another step writes the entries.',
    learner: { goal: request.goal, topic: request.topic, self_reported_level: request.level, ...(reach.recognised ? { common_words_recognised: reach.recognised } : {}), ...(reach.band ? { suitable_frequency_ranks: { from: Math.round(reach.band.floor), to: Math.round(reach.band.ceiling), meaning: '1 is the most common English word' } } : {}) },
    ...memoryField(memory),
    propose: request.count * 3 + 2, exclude,
    output_contract: { words: ['lowercase English lemma'] },
    rules: ['Return only JSON.', 'Base forms only: no phrases, names, abbreviations or inflected forms.', 'Most useful first.', ...(reach.band ? ['Most words should lie within suitable_frequency_ranks: this learner knows the more common ones, and rarer ones are not worth the time yet.'] : []), 'Avoid several words with the same meaning.', 'Do not repeat excluded words.', 'If learner_memory is supplied, let about a third of the words give practice on a weakness it names, when they are useful for the topic too.'],
  });
}
export function parseProposal(raw: string): string[] {
  const words = readJson(raw)?.words;
  if (!Array.isArray(words)) throw Error('候选词格式不符。');
  const clean = [...new Set(words.filter((word): word is string => typeof word === 'string').map((word) => word.trim().toLowerCase()))].filter((word) => WORD.test(word));
  if (clean.length < 3) throw Error('候选词太少。');
  return clean.slice(0, 60);
}

export function entryPrompt(request: VocabularyRequest, chosen: DictionaryEntry[], wanted: Set<string> = new Set(), builds: Map<string, string> = new Map(), memory?: LearnerMemory): string {
  return JSON.stringify({
    task: 'Write one study entry for each supplied word, for this learner. Pick the dictionary sense that fits the topic.',
    learner: { goal: request.goal, topic: request.topic, self_reported_level: request.level },
    ...memoryField(memory),
    words: chosen.map((entry) => ({ word: entry.word, dictionary_senses: entry.senses, ...(builds.has(entry.word) ? { built_from: builds.get(entry.word) } : {}), ...(wanted.has(entry.word) ? { met_by_learner: true } : {}) })),
    output_contract: { words: [{ word: 'the supplied word', meaning_zh: '从 dictionary_senses 中选出的中文义项', example: 'An original sentence containing the exact word in that sense.', collocations: ['a phrase containing the exact word'], memory_hook: '具体场景联想，不虚构词源', reason: '与学习目标相关的选词理由' }] },
    rules: ['Return only JSON with exactly the supplied words.', 'meaning_zh must use wording from dictionary_senses; never add a sense that is not listed.', 'For met_by_learner words, use the most common listed sense even if it is unrelated to the topic; never skip them.', 'For other words, if no listed sense fits how this topic uses the word, return {"word":"...","skip":true} for it. Never force an unrelated sense.', 'Give 1 to 4 collocations. The example and every collocation must contain the exact word form supplied.', 'Keep the example easier than the word itself.', 'If built_from is supplied you may use it in memory_hook; never add any other word origin.', 'Do not invent dictionary citations, URLs, frequency, CEFR, licensing or etymology.', 'Keep each field concise.', 'If learner_memory is supplied and a weakness applies to a word, let memory_hook or the example help with it.'],
  });
}
/** Reads the answer entry by entry: a skipped, malformed or unrequested one is left out without costing the others. */
export function parseGeneratedWords(raw: string, expected: string[]): GeneratedWord[] {
  const words = readJson(raw)?.words;
  if (!Array.isArray(words)) throw Error('生成格式不符。');
  const missing = new Set(expected);
  return words.flatMap((item: Record<string, unknown> | null) => {
    const word = typeof item?.word === 'string' ? item.word.trim().toLowerCase() : '';
    if (!item || item.skip === true || !missing.has(word)) return [];
    const field = (key: string, max: number) => { const value = item[key]; return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : ''; };
    const contains = (text: string) => new RegExp('(^|[^a-z])' + word + '([^a-z]|$)', 'i').test(text);
    const entry = {
      word, meaning_zh: field('meaning_zh', 300), example: field('example', 500), memory_hook: field('memory_hook', 500), reason: field('reason', 300),
      collocations: (Array.isArray(item.collocations) ? item.collocations : []).filter((text): text is string => typeof text === 'string' && text.length <= 150 && contains(text)).slice(0, 4),
    };
    if (!entry.meaning_zh || !entry.memory_hook || !entry.reason || !contains(entry.example) || !entry.collocations.length) return [];
    missing.delete(word);
    return [entry];
  });
}

/** Names the batches the learner asked for in a talk; those words come before other new ones. */
export const ASKED_FOR = '聊天时让 Agent 加的';
/** Active entries, marked as the agent's work: nothing here claims that a person has checked them. */
export function generatedCatalog(words: GeneratedWord[], request: VocabularyRequest, model: ModelInfo, dictionary: Dictionary): CatalogEntry[] {
  validateVocabularyRequest(request);
  const batch = crypto.randomUUID(), created = new Date().toISOString();
  return words.map((item) => ({ item, build: wordBuild(dictionary, item.word) })).map(({ item, build }) => ({
    word: item.word, meaning_zh: item.meaning_zh, example: item.example, phonetic: dictionary.entries.get(item.word)?.[0] ?? '', cefr: '未标注', ielts_band: 0, frequency_rank: 0,
    roots: build ? [build.label] : [], family: build ? [build.base] : [], collocations: item.collocations, memory_hooks: [item.memory_hook], topics: [request.topic], prerequisites: [],
    source_url: 'urn:lexis:ai:' + batch, license: 'AI 生成；使用受所配置服务条款约束，未作许可保证', content_version: VOCABULARY_PROMPT_VERSION,
    reviewed: true, reviewed_by: 'agent', quality_status: 'unverified',
    generation: {
      batch_id: batch, model_id: model.modelId, model: model.model ?? model.modelId, api_format: model.apiFormat ?? '未记录', created_at: created, prompt_version: VOCABULARY_PROMPT_VERSION,
      goal: request.goal, topic: request.topic, level: request.level, reason: item.reason,
      screening: { dictionary: dictionary.source_url, version: dictionary.version, rank: dictionary.ranks.get(item.word) ?? null },
    },
  }));
}
/** Changes only when data is restored or merged. Editing a card appends to the epoch, which is no reason to discard new words. */
function restoredAt(state: LocalState): string { return (state.restoreEpoch ?? '').split('#')[0]; }
/** Adds the words to the catalog and to the learning pool in one step. */
export function saveAgentWords(entries: CatalogEntry[], expectedEpoch: string, reason = '选词 Agent 筛选后加入'): Promise<string[]> {
  const copy = structuredClone(entries), test = emptyExtension();
  test.catalog = copy;
  validateExtension(test);
  if (copy.some((card) => card.reviewed_by !== 'agent')) throw Error('只能保存选词 Agent 筛选过的词。');
  return localTransaction(true, (state) => {
    if (restoredAt(state) !== expectedEpoch) throw Error('数据已恢复或合并，请重新选词。');
    const extension = state.extension ?? emptyExtension(), existing = settledWords(state);
    const fresh = copy.filter((card) => !existing.has(card.word));
    if (!fresh.length) return [];
    // A waiting candidate for the same word gives way to the written entry.
    const replaced = new Set(fresh.map((card) => card.word));
    extension.catalog = [...fresh, ...extension.catalog.filter((card) => !replaced.has(card.word))];
    validateExtension(extension);
    state.extension = extension;
    activateCatalog(extension.catalog);
    const words = fresh.map((card) => card.word);
    state.batches.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), theme: fresh[0].topics[0], target_size: words.length, trigger_reason: reason, words, exhausted: false });
    return words;
  });
}

/** An untouched ECDICT candidate. The agent may write it up; other packs and entries the learner edited are left alone. */
function isOpenCandidate(card: CatalogEntry): boolean {
  return !card.reviewed && !card.generation && !card.content_version.startsWith('revision:') && card.source_url.startsWith('https://github.com/skywind3000/ECDICT/tree/' + card.content_version)
    && !card.example && !card.collocations.length && !card.memory_hooks.length;
}
/** Candidates the learner added by looking a word up, oldest first. The bundled list carries frequency ranks; these do not. */
export function lookedUpWords(state: LocalState): string[] {
  return (state.extension?.catalog ?? []).filter((card) => isOpenCandidate(card) && card.frequency_rank === 0).map((card) => card.word);
}
/** Words that have an entry of their own, which nothing the agent writes may replace. */
export function settledWords(state: LocalState): Set<string> {
  return new Set([...WORDS.map((card) => card.word), ...Object.keys(state.extension?.known ?? {}), ...(state.extension?.catalog.filter((card) => !isOpenCandidate(card)).map((card) => card.word) ?? [])]);
}
/** What the model is told to skip: words being learned, newest first, then the newest catalog entries. */
export function excludedWords(state: LocalState): string[] {
  return [...new Set([...state.batches.flatMap((batch) => batch.words).reverse(), ...(state.extension?.catalog.filter((card) => !isOpenCandidate(card)).map((card) => card.word) ?? [])])].slice(0, 300);
}

export type AgentStep = 'propose' | 'write' | 'save';
export interface AgentResult { added: string[]; dropped: Screened['dropped']; /** No dictionary sense fitted the topic, or the entry written was incomplete or not backed by one. */ ungrounded: number; }
/**
 * The whole job without a person in the loop: propose, screen on this device,
 * write entries for the few that pass, check the meanings against the dictionary,
 * and put them into learning. At most two proposal rounds and one writing round.
 * With `lookedUpOnly`, nothing is proposed: only words the learner looked up are written, or just those in `only`.
 */
export async function chooseWords(request: VocabularyRequest, ask: AskModel, onStep: (step: AgentStep) => void = () => {}, lookedUpOnly = false, reason?: string, only?: string[]): Promise<AgentResult> {
  validateVocabularyRequest(request);
  const state = await readLocalState(), dictionary = await loadDictionary();
  const firm = firmWords(state.attempts);
  const active = new Set(state.batches.flatMap((batch) => batch.words));
  const options = {
    // A few spares, because the writing step may find that a word has no sense for this topic.
    dictionary, count: request.count + Math.ceil(request.count / 3), band: rankBand(request.level, state.attempts, dictionary, state.extension?.placement?.words, saidKnown(state.extension)),
    library: settledWords(state), wanted: new Set(lookedUpWords(state).filter((word) => !only || only.includes(word))), learning: WORDS.filter((card) => active.has(card.word) && !firm.has(card.word)),
  };
  onStep('propose');
  const exclude = excludedWords(state);
  // Words the learner looked up come first; the model is asked only for the places they leave open.
  let proposed = [...options.wanted];
  let screened = screenWords(proposed, options);
  for (let round = 0; !lookedUpOnly && round < 2 && screened.chosen.length < request.count; round++) {
    // A second list helps when the first was mostly known words. A failure must not waste what already passed.
    try {
      const more = parseProposal((await ask(proposalPrompt(request, [...proposed, ...exclude].slice(0, 360), state.extension?.memory, { recognised: state.extension?.placement?.words, band: options.band }), accepts(parseProposal))).text);
      proposed = [...new Set([...proposed, ...more])];
      screened = screenWords(proposed, options);
    } catch (error) { if (!screened.chosen.length) throw error; break; }
  }
  if (!screened.chosen.length && lookedUpOnly) return { added: [], dropped: screened.dropped, ungrounded: 0 };
  if (!screened.chosen.length) throw Error('这个主题下没有找到合适的新词，换个主题再试。');

  onStep('write');
  const expected = screened.chosen.map((entry) => entry.word);
  const builds = new Map(expected.flatMap((word) => { const build = wordBuild(dictionary, word); return build ? [[word, build.label] as const] : []; }));
  const senses = new Map(screened.chosen.map((entry) => [entry.word, entry]));
  const grounded = (words: GeneratedWord[]) => words.filter((item) => isGrounded(item.meaning_zh, senses.get(item.word)!));
  const skipped = (text: string) => { const words = readJson(text)?.words; return Array.isArray(words) ? words.filter((item) => item?.skip === true).length : 0; };
  // Worth a second model only when fewer than half of the entries that were attempted are usable.
  const parse = (text: string) => { const words = grounded(parseGeneratedWords(text, expected)); if (words.length * 2 < expected.length - skipped(text)) throw Error('词条不完整或释义与词典不符。'); return words; };
  const answer = await ask(entryPrompt(request, screened.chosen, options.wanted, builds, state.extension?.memory), accepts(parse));
  const kept = parse(answer.text);

  onStep('save');
  const added = await saveAgentWords(generatedCatalog(kept.slice(0, request.count), request, answer, dictionary), restoredAt(state), reason);
  return { added, dropped: screened.dropped, ungrounded: expected.length - kept.length };
}
