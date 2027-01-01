import seed from './ielts_seed.json';
import type { CatalogEntry } from './learning-extension';
import type { AttemptRecord, ReadingPassage, TaskType, WordCard } from './types';

export type VocabularyTask = Exclude<TaskType, 'reading_retelling'>;
export const VOCABULARY_TASKS: VocabularyTask[] = ['meaning_to_form', 'form_to_meaning', 'collocation'];
export const WORDS: WordCard[] = seed.map((word) => ({
  ...word, provenance: 'legacy_seed_unverified', quality_status: 'unverified',
}));
export const WORD_MAP = new Map(WORDS.map((word) => [word.word, word]));
let active: readonly CatalogEntry[] | null = null;
/** Whether the words everybody sees are those of this very list. Checking somebody else's backup leaves its words behind. */
export const isActive = (catalog: readonly CatalogEntry[]) => active === catalog;
export function activateCatalog(catalog: CatalogEntry[] = []): void {
  active = catalog;
  WORDS.splice(seed.length);
  WORDS.push(...catalog.filter(card => card.reviewed && !seed.some(item => item.word === card.word)).map(card => ({ ...card, provenance: card.source_url, quality_status: card.reviewed_by === 'agent' ? 'unverified' as const : 'reviewed' as const })));
  WORD_MAP.clear(); for (const card of WORDS) WORD_MAP.set(card.word, card);
}
export const PASSAGES: ReadingPassage[] = [{
  id: 'ai-language-learning', title: 'A New Paradigm for Language Learning',
  level: 'B2–C1', topic: 'technology',
  focus_words: ['analyze', 'evidence', 'significant', 'synthesize', 'paradigm'],
  paragraphs: [
    'Artificial intelligence is creating a new paradigm in language learning. Instead of following a fixed word list, learners can now receive materials that match their current level, goals, and mistakes.',
    'However, evidence from cognitive science suggests that technology alone is not enough. Effective learning requires retrieval practice, spaced review, meaningful input, and opportunities to produce language.',
    'A coherent learning system should analyze learner performance, interpret mistakes, and synthesize new tasks that help learners transfer vocabulary into reading, writing, speaking, and listening.',
  ],
}];

export function targetId(word: string, task: TaskType): string {
  return (task === 'reading_retelling' ? 'reading:' : 'word:') + word + ':' + task;
}

export function localDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function dateAfter(days: number, from = new Date()): string {
  const date = new Date(from.getTime());
  date.setDate(date.getDate() + days);
  return localDate(date);
}

/** Whole local calendar days from one date to a later one; a clock set back counts as the same day. */
export function daysBetween(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
}

/** A date the way people say it: 今天, 明天, 5 天后, and a real date only when it is far away. */
export function dueLabel(day: string, today = localDate()): string {
  if (day <= today) return '今天';
  const days = daysBetween(today, day);
  return days === 1 ? '明天' : days <= 30 ? `${days} 天后` : `${Number(day.slice(0, 4)) === Number(today.slice(0, 4)) ? '' : day.slice(0, 4) + ' 年 '}${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日`;
}

export function getWord(word: string): WordCard {
  const card = WORD_MAP.get(word);
  if (!card) throw new Error('当前词库中没有这个词。');
  return card;
}

export function selectedQuote(passageId: string, selected: string): { passage: ReadingPassage; quote: string } {
  const passage = PASSAGES.find((item) => item.id === passageId);
  const quote = selected.replace(/\s+/g, ' ').trim();
  if (!passage || !quote || quote.length > 12000 || !passage.paragraphs.some((paragraph) => paragraph.replace(/\s+/g, ' ').includes(quote))) {
    throw new Error('请从当前文章中选择一段文字。');
  }
  return { passage, quote };
}

// Inflections refer to the same lexical form. Derivations such as analysis
// are different words and must not pass an analyze form-recall prompt.
const inflections: Record<string, string[]> = {
  analyze: ['analyzes', 'analyzed', 'analyzing'], evidence: [], consequence: ['consequences'],
  significant: [], interpret: ['interprets', 'interpreted', 'interpreting'], assumption: ['assumptions'],
  derive: ['derives', 'derived', 'deriving'], evaluate: ['evaluates', 'evaluated', 'evaluating'],
  coherent: [], synthesize: ['synthesizes', 'synthesized', 'synthesizing'],
  mitigate: ['mitigates', 'mitigated', 'mitigating'], paradigm: ['paradigms'],
};

/** Own keys only: a word such as "constructor" also names something on every object. */
function formsOf(word: string): string[] {
  return [word, ...(Object.hasOwn(inflections, word) ? inflections[word] : [])];
}

/** The word with any regular ending, for finding it in running text: fail → failed, carry → carries, plan → planning. */
export function inflected(word: string): RegExp {
  const stem = word.slice(0, -1), last = word.at(-1)!;
  const forms = [word + '(?:s|es|d|ed|ing)?', ...(last === 'e' ? [stem + 'ing'] : []), ...(last === 'y' ? [stem + '(?:ies|ied)'] : []), ...(/[^aeiouwxy]$/.test(word) ? [word + last + '(?:ed|ing)'] : [])];
  return new RegExp('\\b(?:' + forms.join('|') + ')\\b', 'ig');
}
export function maskAnswer(card: WordCard): string {
  let sentence = card.example;
  for (const form of formsOf(card.word)) {
    sentence = sentence.replace(new RegExp('\\b' + form + '\\b', 'ig'), '_____');
  }
  // A sentence from the learner's own text may hold another form of the word, which would show it just the same.
  return sentence.replace(inflected(card.word), '_____');
}

/** A typed answer without surrounding punctuation, extra spaces or capitals. */
export function cleanAnswer(response: string): string {
  return response.toLowerCase().trim().replace(/^[\s.,!?;:'"()[\]{}]+|[\s.,!?;:'"()[\]{}]+$/g, '').replace(/\s+/g, ' ');
}

export function scoreResponse(card: WordCard, task: VocabularyTask, response: string): 'correct' | 'incorrect' | 'unknown' | 'partial' {
  const answer = cleanAnswer(response);
  if (!answer) return 'unknown';
  const forms = formsOf(card.word);
  if (task === 'meaning_to_form') return forms.includes(answer) ? 'correct' : 'incorrect';
  if (task === 'form_to_meaning') {
    return card.meaning_zh.split(/[；、;]/).some((meaning) => meaning.trim() === answer) ? 'correct' : 'unknown';
  }
  const tokens: string[] = answer.match(/[a-z]+/g) ?? [];
  // Target presence is not a grammar or collocation judgement.
  return forms.some((form) => tokens.includes(form)) ? 'unknown' : 'partial';
}

/** Unassisted form recall that was not an echo of feedback seen earlier the same day. */
export function isIndependentRecall(attempt: AttemptRecord): boolean {
  return attempt.task_type === 'meaning_to_form' && attempt.correctness === 'correct' && attempt.hints_used === 0
    && attempt.phase !== 'reconstruction' && attempt.rating !== 'again' && attempt.gap_days !== 0;
}

/** A learner's own note for a word, if any. */
export function hookOf(hooks: Record<string, string> | undefined, word: string): string | undefined {
  return hooks && Object.hasOwn(hooks, word) ? hooks[word] : undefined;
}

const RECENT_MS = 4 * 3600000;
/** Local days between two tries. A few hours never count as a day, so a round that crosses midnight stays one sitting. */
export function gapDays(from: string, to: Date): number {
  const then = new Date(from);
  return to.getTime() - then.getTime() < RECENT_MS ? 0 : daysBetween(localDate(then), localDate(to));
}

/**
 * Words whose form was recalled without help after a week or more and not missed
 * since. Only these are steady enough to learn a look-alike or synonym against.
 */
export function firmWords(attempts: AttemptRecord[]): Set<string> {
  const last = new Map<string, string>(), firm = new Set<string>();
  for (const attempt of attempts) {
    if (attempt.task_type !== 'meaning_to_form' || attempt.phase === 'reconstruction') continue;
    const before = last.get(attempt.word);
    last.set(attempt.word, attempt.created_at);
    // One wrong letter neither proves nor disproves that the word is steady.
    if (attempt.correctness === 'partial') continue;
    const recalled = attempt.rating ? attempt.rating !== 'again' && attempt.correctness !== 'incorrect' : attempt.correctness === 'correct';
    if (!recalled) firm.delete(attempt.word);
    else if (before && attempt.hints_used === 0 && gapDays(before, new Date(attempt.created_at)) >= 7) firm.add(attempt.word);
  }
  return firm;
}
