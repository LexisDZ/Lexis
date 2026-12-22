/** The short articles that come with the app, for reading without a model. Written offline by an AI; see web/content. */
import type { ReadingMaterial } from './learning-extension';

export interface BuiltInArticle extends ReadingMaterial { pack: string; level: string; }
interface ArticleFile { author: string; written_at: string; articles: Array<{ id: string; pack: string; title: string; level: string; focus_words: string[]; paragraphs: string[]; questions: Array<{ question: string; answer: string; evidence_quote: string }> }>; }
let loading: Promise<BuiltInArticle[]> | null = null;
export function builtInArticles(): Promise<BuiltInArticle[]> {
  loading ??= import('./articles.json').then((module) => {
    const file = ((module as { default?: unknown }).default ?? module) as ArticleFile;
    return file.articles.map((item): BuiltInArticle => ({
      id: item.id, pack: item.pack, level: item.level, title: item.title, text: item.paragraphs.join('\n\n'), source_url: 'urn:lexis:article:' + item.id, license: 'AI 编写，随应用自带', version: 'article-v1', created_at: file.written_at,
      generation: { model_id: 'bundled', model: file.author, prompt_version: 'reading-json-v1', topic: item.title, targets: item.focus_words, questions: item.questions, retell_task: 'Tell the story or the main idea in two or three sentences.', transfer_task: 'Write one sentence about yourself with a word from this article.', difficulty_note: item.level },
    }));
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
/** The next one to read: from the packs in use first, easier ones first, never one that was read. */
export function nextArticle(articles: BuiltInArticle[], packs: string[], read: Record<string, string>): BuiltInArticle | null {
  const place = (item: BuiltInArticle) => { const at = packs.indexOf(item.pack); return at < 0 ? packs.length : at; };
  return articles.filter((item) => !Object.hasOwn(read, item.id)).sort((a, b) => place(a) - place(b))[0] ?? null;
}
