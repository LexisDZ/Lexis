/**
 * Weak points counted from the learner's own records. Pure and offline. Thresholds are product choices that keep
 * one bad day from becoming a "weakness"; they are not a diagnosis.
 */
import type { Count, MixUp, PlanId } from './learner-memory';
import type { PracticeEvent } from './learning-extension';
import { cleanAnswer, gapDays, WORD_MAP } from './local-content';
import type { Dictionary } from './lookup';
import type { AttemptRecord, MistakeRecord } from './types';
import { contrast, looksAlike } from './word-screening';

export interface Recall {
  word: string;
  task: 'meaning_to_form' | 'form_to_meaning' | 'listening';
  /** What was typed for the English word, cleaned; empty when nothing was. */
  typed: string;
  /** Not recalled without help. */
  missed: boolean;
  /** At least a day after the try before: only these say anything about memory. */
  spaced: boolean;
  at: string;
}
export function recallsOf(attempts: AttemptRecord[], events: PracticeEvent[] = []): Recall[] {
  const last = new Map<string, string>(), recalls: Recall[] = [];
  for (const attempt of attempts) {
    if (attempt.phase === 'reconstruction' || (attempt.task_type !== 'meaning_to_form' && attempt.task_type !== 'form_to_meaning')) continue;
    const before = last.get(attempt.target_id);
    last.set(attempt.target_id, attempt.created_at);
    if (!attempt.rating && attempt.correctness === 'unknown') continue;
    const gap = attempt.gap_days ?? (before ? gapDays(before, new Date(attempt.created_at)) : 0);
    recalls.push({
      word: attempt.word, task: attempt.task_type, typed: attempt.task_type === 'meaning_to_form' ? cleanAnswer(attempt.response ?? '') : '',
      missed: attempt.rating === 'again' || attempt.correctness === 'incorrect' || attempt.hints_used > 0, spaced: Boolean(before) && gap >= 1, at: attempt.created_at,
    });
  }
  for (const event of events) if (event.activity === 'listening') recalls.push({ word: event.target, task: 'listening', typed: '', missed: event.correctness === 'incorrect', spaced: false, at: event.created_at });
  return recalls;
}

const SLIPS = { double: '双写字母', order: '字母顺序', vowel: '元音字母', letter: '漏写或多写字母' } as const;
export type SlipKind = keyof typeof SLIPS;
/** How a misspelling differs from the word; null when it is not close enough to be one. */
export function slipKind(word: string, typed: string): SlipKind | null {
  if (!typed || word === typed || word.length < 4) return null;
  const single = (text: string) => text.replace(/(.)\1+/g, '$1');
  if (single(word) === single(typed)) return 'double';
  if (word.length === typed.length) {
    const wrong = [...word].flatMap((letter, at) => letter === typed[at] ? [] : [at]);
    if (wrong.length === 2 && wrong[1] === wrong[0] + 1 && word[wrong[0]] === typed[wrong[1]] && word[wrong[1]] === typed[wrong[0]]) return 'order';
  }
  const consonants = (text: string) => text.replace(/[aeiou]/g, '');
  if (Math.abs(word.length - typed.length) <= 1 && consonants(word) === consonants(typed) && consonants(word).length >= 2) return 'vowel';
  const [long, short] = word.length > typed.length ? [word, typed] : [typed, word];
  let at = 0;
  for (const letter of long) if (letter === short[at]) at++;
  return long.length - short.length <= 2 && long.length > short.length && at === short.length ? 'letter' : null;
}
const isWord = (dictionary: Dictionary, text: string) => WORD_MAP.has(text) || dictionary.entries.has(text) || dictionary.forms.has(text);
function slipOf(recall: Recall, dictionary: Dictionary): SlipKind | null {
  return recall.typed && !isWord(dictionary, recall.typed) ? slipKind(recall.word, recall.typed) : null;
}
/** Another real word typed instead of this one. */
function otherWord(recall: Recall, dictionary: Dictionary): string | null {
  const { word, typed } = recall;
  return typed && recall.missed && typed !== word && /^[a-z]+(?:[-'][a-z]+)*$/.test(typed) && isWord(dictionary, typed) && dictionary.forms.get(typed) !== word ? typed : null;
}
const glossOf = (dictionary: Dictionary, word: string) => WORD_MAP.get(word)?.meaning_zh ?? (dictionary.entries.get(word)?.[1] ?? dictionary.entries.get(dictionary.forms.get(word) ?? '')?.[1] ?? '').split('\\n')[0].slice(0, 80);
/** Confusions worth a note: alike in spelling or meaning, or made twice. A single wild guess is none. */
function mixUps(recalls: Recall[], dictionary: Dictionary): Array<MixUp & { times: number }> {
  const pairs = new Map<string, MixUp & { times: number }>();
  for (const recall of recalls) {
    const other = otherWord(recall, dictionary);
    if (!other) continue;
    const key = recall.word + ' ' + other, known = pairs.get(key);
    if (known) { known.times++; continue; }
    const meaning_zh = glossOf(dictionary, other);
    pairs.set(key, { word: recall.word, other, meaning_zh, kind: contrast({ word: recall.word, meaning_zh: glossOf(dictionary, recall.word) }, { word: other, meaning_zh }) ?? (slipKind(recall.word, other) || looksAlike(recall.word, other) ? 'spelling' : 'mixed'), times: 1 });
  }
  return [...pairs.values()].filter((pair) => pair.kind !== 'mixed' || pair.times > 1);
}

const KINDS: Record<string, { label: string; test: (word: string, dictionary: Dictionary) => boolean }> = {
  verb: { label: '动词', test: (word, dictionary) => /^v[ti]?\./.test(dictionary.entries.get(word)?.[1] ?? '') },
  noun: { label: '名词', test: (word, dictionary) => /^n\./.test(dictionary.entries.get(word)?.[1] ?? '') },
  adjective: { label: '形容词', test: (word, dictionary) => /^(a|adj)\./.test(dictionary.entries.get(word)?.[1] ?? '') },
  abstract: { label: '以 -tion、-ment 等结尾的词', test: (word) => word.length > 6 && /(tion|sion|ment|ness|ity|ance|ence)$/.test(word) },
  long: { label: '长单词', test: (word) => word.length >= 9 },
};
/** The fixed list of what a note about the learner's own sentences can be about. */
export const WRITING_KINDS: Record<string, string> = { article: '冠词', tense: '时态', agreement: '主谓一致', plural: '单复数', preposition: '介词', order: '语序', choice: '用词', structure: '句子结构' };

/** What one kind of evidence counts. The same rule runs before and after a note, so the two counts compare. */
function ruleOf(id: string, words: string[], dictionary: Dictionary): { counts: (recall: Recall) => boolean; missed: (recall: Recall) => boolean } {
  const [family, kind] = id.split(':'), own = new Set(words), missed = (recall: Recall) => recall.missed;
  if (id === 'mixups') return { counts: (recall) => Boolean(recall.typed) && own.has(recall.word), missed: (recall) => Boolean(otherWord(recall, dictionary)) };
  if (family === 'spelling') return { counts: (recall) => Boolean(recall.typed), missed: (recall) => slipOf(recall, dictionary) === kind };
  if (family === 'kind') return { counts: (recall) => recall.spaced && Boolean(KINDS[kind]?.test(recall.word, dictionary)), missed };
  if (id === 'form') return { counts: (recall) => recall.spaced && recall.task === 'meaning_to_form', missed };
  if (id === 'listening') return { counts: (recall) => recall.task === 'listening', missed };
  if (id === 'hard-words') return { counts: (recall) => recall.spaced && own.has(recall.word), missed };
  return { counts: () => false, missed };
}
export function measure(id: string, words: string[], recalls: Recall[], dictionary: Dictionary): Count {
  const rule = ruleOf(id, words, dictionary), counted = recalls.filter(rule.counts);
  return { tries: counted.length, missed: counted.filter(rule.missed).length };
}
/** The counted evidence in plain words, for the screen. */
export function evidenceText(id: string, { tries, missed }: Count): string {
  const [family, kind] = id.split(':');
  if (id === 'mixups') return `这些词写了 ${tries} 次，${missed} 次写成了别的词`;
  if (family === 'spelling') return `写了 ${tries} 次单词，${missed} 次错在${SLIPS[kind as SlipKind] ?? '拼写'}`;
  if (family === 'kind') return `隔天再问${KINDS[kind]?.label ?? '这类词'} ${tries} 次，${missed} 次没想起来`;
  if (id === 'form') return `看中文写英文 ${tries} 次，${missed} 次没想起来`;
  if (id === 'listening') return `听写 ${tries} 次，${missed} 次没写对`;
  if (family === 'writing') return `最近写的 ${tries} 段话里，找到 ${missed} 处`;
  return `隔天再问这些词 ${tries} 次，${missed} 次没想起来`;
}

export interface SignalWord { word: string; meaning_zh: string; tries: number; missed: number; typed: string[]; }
export interface Signal { id: string; /** For the model. */ what: string; plans: PlanId[]; count: Count; others?: Count; words: SignalWord[]; pairs?: MixUp[]; }
const rate = ({ tries, missed }: Count) => tries ? missed / tries : 0;
const MOST_WORDS = 6;

/**
 * Weak points that stand out in recent records, clearest first. `since(id)` is where counting starts for each kind,
 * so a note that got better or was dismissed is not raised again from the same old answers.
 */
export function findSignals(all: Recall[], dictionary: Dictionary, since: (id: string) => string): Signal[] {
  const signals: Signal[] = [];
  const recent = (id: string) => { const from = since(id); return all.filter((recall) => recall.at > from); };
  /** The words behind a signal: the most missed first, with what was typed instead. */
  const wordsOf = (id: string, recalls: Recall[], among: string[] = []): SignalWord[] => {
    const rule = ruleOf(id, among, dictionary), words = new Map<string, SignalWord>();
    for (const recall of recalls.filter(rule.counts)) {
      const entry = words.get(recall.word) ?? { word: recall.word, meaning_zh: glossOf(dictionary, recall.word).slice(0, 40), tries: 0, missed: 0, typed: [] };
      entry.tries++;
      if (rule.missed(recall)) { entry.missed++; if (recall.typed && recall.typed !== recall.word && !entry.typed.includes(recall.typed)) entry.typed = [...entry.typed, recall.typed].slice(-2); }
      words.set(recall.word, entry);
    }
    return [...words.values()].filter((entry) => entry.missed && WORD_MAP.has(entry.word)).sort((a, b) => b.missed - a.missed || rate(b) - rate(a)).slice(0, MOST_WORDS);
  };
  const add = (id: string, what: string, plans: PlanId[], recalls: Recall[], words: SignalWord[], extra: Partial<Signal> = {}) => {
    if (words.length) signals.push({ id, what, plans, count: measure(id, words.map((entry) => entry.word), recalls, dictionary), words, ...extra });
  };

  const mixed = recent('mixups'), pairs = mixUps(mixed, dictionary);
  if (pairs.reduce((sum, pair) => sum + pair.times, 0) >= 3 || pairs.some((pair) => pair.times > 1)) {
    const words = wordsOf('mixups', mixed, pairs.map((pair) => pair.word)), kept = new Set(words.map((entry) => entry.word));
    add('mixups', 'Typed a different real word instead of the target.', ['contrast', 'spell'], mixed, words, { pairs: pairs.filter((pair) => kept.has(pair.word)).map(({ times: _, ...pair }) => pair).slice(0, 12) });
  }

  // Missed again and again, and not settled since: two unaided recalls in a row end it.
  const hard = recent('hard-words'), byWord = new Map<string, boolean[]>();
  for (const recall of hard) if (recall.spaced) byWord.set(recall.word, [...byWord.get(recall.word) ?? [], recall.missed]);
  const stuck = [...byWord].filter(([, misses]) => { const missed = misses.filter(Boolean).length; return missed >= 2 && missed / misses.length >= 0.5 && misses.slice(-2).some(Boolean); }).map(([word]) => word);
  if (stuck.length >= 3) add('hard-words', 'Forgotten again and again on later days.', ['cue', 'context'], hard, wordsOf('hard-words', hard, stuck));

  for (const kind of Object.keys(SLIPS) as SlipKind[]) {
    const id = 'spelling:' + kind, recalls = recent(id), words = wordsOf(id, recalls);
    if (words.length >= 2 && measure(id, [], recalls, dictionary).missed >= 3) add(id, `Misspellings of one type: ${{ double: 'doubled letters', order: 'two letters swapped', vowel: 'wrong vowels', letter: 'a letter missing or added' }[kind]}.`, ['spell', 'cue'], recalls, words);
  }

  // One kind of word against all others. Each word counts a few times at most, or one stubborn word would speak for its kind.
  let clearest: { id: string; z: number; others: Count; recalls: Recall[] } | null = null;
  for (const kind of Object.keys(KINDS)) {
    const id = 'kind:' + kind, recalls = recent(id), seen = new Map<string, number>(), inside = { tries: 0, missed: 0, words: new Set<string>() }, others = { tries: 0, missed: 0 };
    for (const recall of recalls) {
      const times = (seen.get(recall.word) ?? 0) + 1;
      if (!recall.spaced || times > 4) continue;
      seen.set(recall.word, times);
      const side = KINDS[kind].test(recall.word, dictionary) ? inside : others;
      side.tries++;
      if (recall.missed) { side.missed++; if (side === inside) inside.words.add(recall.word); }
    }
    if (inside.tries < 12 || others.tries < 12 || inside.words.size < 4 || rate(inside) - rate(others) < 0.2) continue;
    const pooled = (inside.missed + others.missed) / (inside.tries + others.tries);
    const z = (rate(inside) - rate(others)) / Math.sqrt(pooled * (1 - pooled) * (1 / inside.tries + 1 / others.tries));
    if (z >= 2.3 && z > (clearest?.z ?? 0)) clearest = { id, z, others, recalls };
  }
  if (clearest) add(clearest.id, `Recalled clearly less often than the learner's other words: ${{ verb: 'verbs', noun: 'nouns', adjective: 'adjectives', abstract: 'words ending in -tion, -ment and similar', long: 'words of nine letters or more' }[clearest.id.slice(5)]}.`, ['cue', 'context'], clearest.recalls, wordsOf(clearest.id, clearest.recalls), { others: clearest.others });

  const form = recent('form'), forms = measure('form', [], form, dictionary);
  const seenMeaning = form.filter((recall) => recall.spaced && recall.task === 'form_to_meaning'), meanings = { tries: seenMeaning.length, missed: seenMeaning.filter((recall) => recall.missed).length };
  if (forms.tries >= 12 && meanings.tries >= 12 && rate(forms) >= 0.35 && rate(forms) - rate(meanings) >= 0.3) add('form', 'Knows the meaning when seeing the English word, but cannot produce the English word from the meaning.', ['context', 'spell'], form, wordsOf('form', form), { others: meanings });

  const listening = recent('listening'), heard = measure('listening', [], listening, dictionary);
  if (heard.tries >= 6 && rate(heard) >= 0.4) add('listening', 'Cannot write down the word when hearing it.', ['listen', 'spell'], listening, wordsOf('listening', listening));

  return signals.sort((a, b) => b.count.missed - a.count.missed).slice(0, 5);
}

export interface WritingSample { id: string; text: string; expected?: string; at: string; }
/** The learner's own English, newest last: sentences, retellings, writing, and what went into the mistake notebook. */
export function writingSamples(attempts: AttemptRecord[], events: PracticeEvent[], mistakes: MistakeRecord[], since: string): WritingSample[] {
  const samples = [
    ...attempts.filter((attempt) => attempt.response && (attempt.task_type === 'collocation' || attempt.task_type === 'reading_retelling')).map((attempt) => ({ text: attempt.response!, at: attempt.created_at })),
    ...events.filter((event) => ['writing', 'reading', 'mistake'].includes(event.activity)).map((event) => ({ text: event.response, at: event.created_at })),
    ...mistakes.map((mistake) => ({ text: mistake.user_answer, at: mistake.created_at, ...(mistake.expected_answer ? { expected: mistake.expected_answer.slice(0, 200) } : {}) })),
  ];
  // A sentence that was corrected is in both lists; the one with its correction says more.
  const once = new Map<string, typeof samples[number]>();
  for (const sample of samples) once.set(sample.text.trim(), sample);
  return [...once.values()].filter((sample) => sample.at > since && (sample.text.match(/[a-z]+/gi) ?? []).length >= 4)
    .sort((a, b) => a.at.localeCompare(b.at)).slice(-12).map((sample, index) => ({ ...sample, id: 's' + (index + 1), text: sample.text.trim().slice(0, 300) }));
}
