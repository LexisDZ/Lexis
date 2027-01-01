/**
 * What the agent does by itself on a day: keep words in store, check the pace towards a date once a week, give the
 * day a theme, and write the article while the learner is still on the words. Everything here is optional work in
 * the background; the lesson the device made is already on screen.
 */
import { isNewWord } from './agent-learning-contracts';
import { lessonPrompt, parseLessonIdea, saveLesson, weeklyPace } from './daily-lesson';
import { generateReading, LENGTHS } from './learning-agents';
import type { Lesson, LessonStep } from './learning-extension';
import { learntWords, settledGoal } from './habits';
import { saveProfile } from './learning-hub';
import { localDate } from './local-content';
import { readLocalState } from './local-store';
import { loadModelConfig, runAgent } from './model-connection';
import { readingMinutes, speedsOf } from './timing';
import type { LearningQueue } from './types';

const PACE = 'lexis-pace-day', THEME = 'lexis-theme-day', ARTICLE = 'lexis-article-day', NOTICE = 'lexis-notice';
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a marker. */ } };
/** Once a day whatever the outcome, so a broken model is not asked again and again. */
const firstToday = (key: string) => another(key, 1);
/** The same with a few tries: the marker holds the day and how often. */
const another = (key: string, most: number) => { const [day, count] = (read(key) ?? '').split('#'), used = day === localDate() ? Number(count ?? 1) : 0; if (used >= most) return false; write(key, `${localDate()}#${used + 1}`); return true; };

export interface Notice { day: string; text: string; before?: number; }
export function loadNotice(): Notice | null { try { const notice = JSON.parse(read(NOTICE) ?? 'null') as Notice | null; return notice?.day === localDate() ? notice : null; } catch { return null; } }
export function clearNotice(): void { write(NOTICE, 'null'); }

/** With a date to reach: the daily number of new words, brought back in line once a week and said out loud. */
export async function keepPace(): Promise<Notice | null> {
  let state = await readLocalState();
  const goal = state.extension?.profile.deadline;
  if (goal && goal.from === undefined) { await saveProfile({ ...state.extension!.profile, deadline: settledGoal(goal, learntWords(state.progress)) }); state = await readLocalState(); }
  const next = weeklyPace(state, read(PACE));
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

/** At most this many themes a day, so words that keep changing do not cost a request each time. */
const THEMES = 3;
/** Whether today's theme still belongs to today's words: one made for a list of which half is gone does not. */
export function themeFits(lesson: Pick<Lesson, 'theme' | 'named_for'> | undefined, words: string[]): boolean {
  if (!lesson?.theme) return false;
  // Without a list the theme is the learner's own wish, from a talk.
  if (!lesson.named_for?.length || !words.length) return true;
  return words.filter((word) => lesson.named_for!.includes(word)).length * 2 >= words.length;
}
/**
 * Names today's theme for the words that were really picked, so it runs after they are settled; again when the learner
 * changed most of them. False when the theme still fits, or no model is connected.
 */
export async function nameTheDay(queue: Pick<LearningQueue, 'items'>, steps: LessonStep[]): Promise<boolean> {
  const state = await readLocalState(), day = localDate(), today = state.extension?.lesson?.day === day ? state.extension.lesson : undefined;
  const words = queue.items.filter(isNewWord).map((item) => item.card.word), reviews = queue.items.filter((item) => item.status === 'review').map((item) => item.card.word);
  if (themeFits(today, words) || !(await loadModelConfig()).enabled || !another(THEME, THEMES)) return false;
  const prompt = lessonPrompt(state, { steps, newWords: words, reviews });
  const result = await runAgent('coach', prompt, (raw) => { try { parseLessonIdea(raw); return true; } catch { return false; } });
  // The learner may have set a theme in a talk meanwhile; theirs stays.
  const now = (await readLocalState()).extension?.lesson;
  if (now?.day === day && now.theme && now.theme !== today?.theme) return false;
  // The parts were laid out before; only a day without them takes these.
  await saveLesson({ day, ...(now?.day === day && now.steps.length ? {} : { steps }), ...parseLessonIdea(result.text), named_for: words, article: undefined, model: result.modelName });
  return true;
}

/** The length that fits the minutes at the learner's own pace. */
export const lengthFor = (minutes: number, wpm: number) => LENGTHS.reduce((best, length) => Math.abs(readingMinutes(length, wpm) - minutes) < Math.abs(readingMinutes(best, wpm) - minutes) ? length : best, LENGTHS[0]);
let writing: Promise<string | null> | null = null;
/** Writes today's article behind the word round, from today's words. One a day by itself. */
export function writeAhead(queue: Pick<LearningQueue, 'items'>, minutes: number): Promise<string | null> {
  return writing ??= (async () => {
    const state = await readLocalState(), lesson = state.extension?.lesson, day = localDate();
    if (lesson?.day !== day || lesson.article || !lesson.topic || !(await loadModelConfig()).enabled || !firstToday(ARTICLE)) return null;
    const words = queue.items.filter(isNewWord).map((item) => item.card.word), article = await generateReading(lesson.topic, lengthFor(minutes, speedsOf(state.extension!).wpm), words);
    await saveLesson({ day, article: article.id });
    return article.id;
  })().catch(() => null).finally(() => { writing = null; });
}
