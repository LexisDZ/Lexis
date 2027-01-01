/** The short articles that come with the app, for reading without a model. Written offline by an AI; see web/content. */
import type { ReadingMaterial } from './learning-extension';

export interface BuiltInArticle extends ReadingMaterial { pack: string; level: string; }
interface ArticleFile { author: string; written_at: string; articles: Array<{ id: string; pack: string; title: string; level: string; focus_words: string[]; paragraphs: string[]; translation?: string[]; questions: Array<{ question: string; answer: string; evidence_quote: string; wrong?: string[] }> }>; }
let loading: Promise<BuiltInArticle[]> | null = null;
export function builtInArticles(): Promise<BuiltInArticle[]> {
  loading ??= import('./articles.json').then((module) => {
    const file = ((module as { default?: unknown }).default ?? module) as ArticleFile;
    return file.articles.map((item): BuiltInArticle => ({
      id: item.id, pack: item.pack, level: item.level, title: item.title, text: item.paragraphs.join('\n\n'), ...(item.translation ? { translation: item.translation } : {}), source_url: 'urn:lexis:article:' + item.id, license: 'AI 编写，随应用自带', version: 'article-v1', created_at: file.written_at,
      generation: { model_id: 'bundled', model: file.author, prompt_version: 'reading-json-v1', topic: item.title, targets: item.focus_words, questions: item.questions, retell_task: 'Tell the story or the main idea in two or three sentences.', transfer_task: 'Write one sentence about yourself with a word from this article.', difficulty_note: item.level },
    }));
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
/** The levels written into the articles, easiest first. */
const LEVELS = ['很容易', '容易', '适中', '较难'];
/** Where in that list to start: by the words counted in the two-minute check, or else by what the learner says. */
export function difficultyFor(level: string, checked?: number): number {
  if (checked) return checked < 800 ? 0 : checked < 2500 ? 1 : checked < 5000 ? 2 : 3;
  return ({ 刚开始: 0, 能读简单句: 1, 能读短文: 2, 能表达复杂观点: 3 } as Record<string, number>)[level] ?? 1;
}
/** The next one to read: close to the learner's level first, then by the packs in use, never one that was read. */
export function nextArticle(articles: BuiltInArticle[], packs: string[], read: Record<string, string>, difficulty = 1): BuiltInArticle | null {
  const place = (item: BuiltInArticle) => { const at = packs.indexOf(item.pack); return at < 0 ? packs.length : at; }, away = (item: BuiltInArticle) => { const at = LEVELS.indexOf(item.level); return Math.abs(at - difficulty) * 2 + (at > difficulty ? 1 : 0); };
  return articles.filter((item) => !Object.hasOwn(read, item.id)).sort((a, b) => away(a) - away(b) || place(a) - place(b))[0] ?? null;
}
