import seed from './ielts_seed.json';
import type { CatalogEntry } from './learning-extension';
import type { ReadingPassage, TaskType, WordCard } from './types';

export type VocabularyTask = Exclude<TaskType, 'reading_retelling'>;
export const VOCABULARY_TASKS: VocabularyTask[] = ['meaning_to_form', 'form_to_meaning', 'collocation'];
export const WORDS: WordCard[] = seed.map((word) => ({
  ...word, provenance: 'legacy_seed_unverified', quality_status: 'unverified',
}));
export const WORD_MAP = new Map(WORDS.map((word) => [word.word, word]));
export function activateCatalog(catalog: CatalogEntry[] = []): void {
  WORDS.splice(seed.length);
  WORDS.push(...catalog.filter(card => card.reviewed && !seed.some(item => item.word === card.word)).map(card => ({ ...card, provenance: card.source_url, quality_status: 'reviewed' as const })));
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

export function maskAnswer(card: WordCard): string {
  let sentence = card.example;
  for (const form of [card.word, ...(inflections[card.word] ?? [])]) {
    sentence = sentence.replace(new RegExp('\\b' + form + '\\b', 'ig'), '_____');
  }
  return sentence;
}

export function scoreResponse(card: WordCard, task: VocabularyTask, response: string): 'correct' | 'incorrect' | 'unknown' | 'partial' {
  const answer = response.toLowerCase().trim().replace(/^[\s.,!?;:'"()[\]{}]+|[\s.,!?;:'"()[\]{}]+$/g, '').replace(/\s+/g, ' ');
  if (!answer) return 'unknown';
  const forms = [card.word, ...(inflections[card.word] ?? [])];
  if (task === 'meaning_to_form') return forms.includes(answer) ? 'correct' : 'incorrect';
  if (task === 'form_to_meaning') {
    return card.meaning_zh.split(/[；、;]/).some((meaning) => meaning.trim() === answer) ? 'correct' : 'unknown';
  }
  const tokens: string[] = answer.match(/[a-z]+/g) ?? [];
  // Target presence is not a grammar or collocation judgement.
  return forms.some((form) => tokens.includes(form)) ? 'unknown' : 'partial';
}
