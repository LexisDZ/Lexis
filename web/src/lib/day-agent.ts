/**
 * What the agent does by itself on a day: keep words in store, check the pace towards a date once a week, give the
 * day a theme, and write the article while the learner is still on the words. Everything here is optional work in
 * the background; the lesson the device made is already on screen.
 */
import { isNewWord } from './agent-learning-contracts';
import { lessonPrompt, parseLessonIdea, saveLesson, weeklyPace } from './daily-lesson';
import { generateReading } from './learning-agents';
import type { LessonStep } from './learning-extension';
import { saveProfile } from './learning-hub';
import { localDate } from './local-content';
import { readLocalState } from './local-store';
import { loadModelConfig, runAgent } from './model-connection';
import type { LearningQueue } from './types';

const PACE = 'lexis-pace-day', THEME = 'lexis-theme-day', ARTICLE = 'lexis-article-day', NOTICE = 'lexis-notice';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a marker. */ } };
/** Once a day whatever the outcome, so a broken model is not asked again and again. */
const firstToday = (key: string) => { if (read(key) === localDate()) return false; write(key, localDate()); return true; };

export interface Notice { day: string; text: string; before?: number; }
export function loadNotice(): Notice | null { try { const notice = JSON.parse(read(NOTICE) ?? 'null') as Notice | null; return notice?.day === localDate() ? notice : null; } catch { return null; } }
export function clearNotice(): void { write(NOTICE, 'null'); }

/** With a date to reach: the daily number of new words, brought back in line once a week and said out loud. */
export async function keepPace(): Promise<Notice | null> {
  const state = await readLocalState(), next = weeklyPace(state, read(PACE));
  if (next === null) return null;
  write(PACE, localDate());
  const profile = state.extension!.profile, notice: Notice = { day: localDate(), before: profile.newLimit, text: `为了赶上“${profile.deadline!.label}”，这周改成每天 ${next} 个新词。` };
  await saveProfile({ ...profile, newLimit: next });
  write(NOTICE, JSON.stringify(notice));
  return notice;
}
/** The learner just set the pace by hand: leave it alone for a week. */
export function paceSet(): void { write(PACE, localDate()); }
export async function undoPace(notice: Notice): Promise<void> {
  const profile = (await readLocalState()).extension?.profile;
  if (profile && notice.before !== undefined) await saveProfile({ ...profile, newLimit: notice.before });
  clearNotice();
}

/** Names today's theme once a day; null when it already has one, or no model is connected. */
export async function nameTheDay(queue: Pick<LearningQueue, 'items'>, steps: LessonStep[]): Promise<boolean> {
  const state = await readLocalState(), day = localDate();
  if ((state.extension?.lesson?.day === day && state.extension.lesson.theme) || !(await loadModelConfig()).enabled || !firstToday(THEME)) return false;
  const words = queue.items.filter(isNewWord).map((item) => item.card.word), reviews = queue.items.filter((item) => item.status === 'review').map((item) => item.card.word);
  const prompt = lessonPrompt(state, { steps, newWords: words, reviews });
  const result = await runAgent('coach', prompt, (raw) => { try { parseLessonIdea(raw); return true; } catch { return false; } });
  // The learner may have set a theme in a talk meanwhile; theirs stays.
  if ((await readLocalState()).extension?.lesson?.theme) { const current = (await readLocalState()).extension!.lesson!; if (current.day === day && current.theme) return false; }
  await saveLesson({ day, steps, ...parseLessonIdea(result.text), model: result.modelName });
  return true;
}

let writing: Promise<string | null> | null = null;
/** Writes today's article behind the word round, from today's words. One a day by itself. */
export function writeAhead(queue: Pick<LearningQueue, 'items'>, minutes: number): Promise<string | null> {
  return writing ??= (async () => {
    const state = await readLocalState(), lesson = state.extension?.lesson, day = localDate();
    if (lesson?.day !== day || lesson.article || !lesson.topic || !(await loadModelConfig()).enabled || !firstToday(ARTICLE)) return null;
    const words = queue.items.filter(isNewWord).map((item) => item.card.word), article = await generateReading(lesson.topic, minutes >= 7 ? 300 : minutes >= 4 ? 200 : 120, words);
    await saveLesson({ day, article: article.id });
    return article.id;
  })().catch(() => null).finally(() => { writing = null; });
}
