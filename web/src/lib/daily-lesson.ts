/**
 * Today's lesson: the word round first, then an article, a talk and one more exercise until the planned minutes are
 * used. The device does the sums and works alone; with a model connected, the learning agent names the theme, the
 * article topic and the scene, and says why.
 */
import { cleanJson } from './agent-learning-contracts';
import { emptyExtension, type Lesson, type LessonStep, type StepKind, type LearningExtension } from './learning-extension';
import { memoryField } from './learner-memory';
import { daysBetween, localDate } from './local-content';
import { localTransaction, type LocalState } from './local-store';
import { paceOf } from './habits';

/** Share of the plan that words may take when everything is due at once. */
const WORDS_SHARE = 0.65;
export const wordMinutes = (planned: number) => Math.max(5, Math.round(planned * WORDS_SHARE));
const READ = 4, TALK = 5, EXTRA = 4;
const EXTRAS = ['listening', 'speaking', 'writing'] as const;

export interface LessonNeeds { planned: number; /** Minutes the word round really needs today. */ words: number; ai: boolean; dueMistakes: number; dueDelayed: number; events: LearningExtension['events']; today?: string; }
/** Exercises by how long ago they were done; one never done comes first. */
function leastRecent(events: LearningExtension['events'], today: string): StepKind[] {
  const last = (kind: string) => events.filter((event) => event.activity === kind && localDate(new Date(event.created_at)) !== today).at(-1)?.created_at ?? '';
  return [...EXTRAS].sort((a, b) => last(a).localeCompare(last(b)));
}
/** Fills the planned time: nothing is added that the plan has no room for, except reading, which always fits in short. */
export function arrangeLesson({ planned, words, ai, dueMistakes, dueDelayed, events, today = localDate() }: LessonNeeds): LessonStep[] {
  const steps: LessonStep[] = words > 0 ? [{ kind: 'words', minutes: Math.min(words, planned) }] : [];
  let left = planned - (steps[0]?.minutes ?? 0);
  const add = (kind: StepKind, minutes: number, least = minutes) => { if (left >= least) { const taken = Math.min(minutes, left); steps.push({ kind, minutes: taken }); left -= taken; } };
  add('read', READ, 2);
  if (dueMistakes) add('mistake', Math.min(EXTRA, 1 + dueMistakes), 2);
  if (ai) add('talk', TALK, 3);
  if (dueDelayed >= 5) add('delayed', 3, 2);
  const extras = leastRecent(events, today);
  add(extras[0], EXTRA, 3);
  // Room left over goes to reading and talking, not into a longer list.
  for (const kind of ['read', 'talk'] as const) { const step = steps.find((item) => item.kind === kind); if (step && left > 0) { const more = Math.min(left, kind === 'read' ? 4 : 3); step.minutes += more; left -= more; } }
  // Without a model there is no talk, so a second exercise may take its place.
  if (steps.length < 5) add(extras[1], EXTRA, 3);
  return steps;
}

/** Which steps were done today, from the learner's own records. The word round is the session's business. */
export function doneToday(extension: LearningExtension, today = localDate()): Set<StepKind> {
  const isToday = (at: string) => localDate(new Date(at)) === today, done = new Set<StepKind>(extension.lesson?.day === today ? extension.lesson.finished : []);
  if (Object.values(extension.memory?.read ?? {}).some(isToday)) done.add('read');
  for (const event of extension.events) if (isToday(event.created_at)) done.add(event.activity === 'reading' ? 'read' : event.activity as StepKind);
  if ((extension.tutor ?? []).filter((item) => item.agent === 'conversation_tutor' && isToday(item.created_at)).length >= 3) done.add('talk');
  return done;
}

export function saveLesson(patch: Partial<Lesson> & Pick<Lesson, 'day'>): Promise<Lesson> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), old = extension.lesson?.day === patch.day ? extension.lesson : undefined;
    extension.lesson = { minutes: 0, steps: [], ...old, ...structuredClone(patch) };
    state.extension = extension;
    return structuredClone(extension.lesson);
  });
}

/** For a part that leaves no record from today. */
export function finishStep(kind: StepKind): Promise<void> {
  return localTransaction(true, (state) => {
    const lesson = state.extension?.lesson;
    if (lesson?.day === localDate() && !lesson.finished?.includes(kind)) lesson.finished = [...lesson.finished ?? [], kind];
  });
}

export interface LessonIdea { theme: string; why: string; topic: string; scene: string; }
/** What the agent sees before it names the day. Counts only; the words are those of today's round. */
export function lessonPrompt(state: LocalState, today: { steps: LessonStep[]; newWords: string[]; reviews: string[] }): string {
  const extension = state.extension ?? emptyExtension(), { goal, level, interests, dailyMinutes, deadline } = extension.profile;
  const pace = paceOf(extension, Object.keys(state.progress).filter((id) => id.endsWith(':meaning_to_form')).length);
  return JSON.stringify({
    task: "Give today's lesson one theme that ties its parts together. Return JSON only.",
    learner: { goal, self_reported_level: level, interests: interests.slice(0, 200), planned_minutes: dailyMinutes, ...(deadline ? { working_towards: deadline.label, days_left: pace?.daysLeft ?? 0 } : {}) },
    ...memoryField(extension.memory),
    today: { steps: today.steps.map((step) => ({ ...step })), new_words: today.newWords.slice(0, 12), words_to_review: today.reviews.slice(0, 20) },
    recent_themes: [extension.lesson?.theme, ...(extension.readings ?? []).slice(0, 5).map((reading) => reading.title)].filter(Boolean),
    rules: [
      'theme: at most 12 Chinese characters, concrete, near the learner\'s goal or something in about_learner, not a recent theme again.',
      'why: one or two short Chinese sentences to the learner as 你: what today is about and why now. Only facts from this input. No numbers, no promises, no learning-science terms.',
      'topic: in English, what the short article should be about, a situation or story in which several of the new words come up naturally.',
      'scene: in Chinese, one everyday scene for a short spoken conversation on the same theme, with who the learner is talking to.',
    ],
    output_contract: { theme: '主题', why: '为什么今天这样安排', topic: 'English topic for the article', scene: '对话场景' },
  });
}
export function parseLessonIdea(raw: string): LessonIdea {
  const value = JSON.parse(cleanJson(raw)), text = (item: unknown, max: number) => typeof item === 'string' && item.trim().length > 0 && item.length <= max;
  if (!value || !text(value.theme, 40) || !text(value.why, 200) || !text(value.topic, 200) || !text(value.scene, 120) || !/[㐀-鿿]/.test(value.why) || !/[A-Za-z]/.test(value.topic)) throw Error('今天的主题格式不符。');
  return { theme: value.theme.trim(), why: value.why.trim(), topic: value.topic.trim(), scene: value.scene.trim() };
}

/** The device's own sentence, for days without a model. Says only what the plan shows. */
export function plainReason(steps: LessonStep[], reviews: number, fresh: number): string {
  const parts = [reviews ? `先复习快忘的 ${reviews} 个词` : '', fresh ? `${reviews ? '再' : '先'}学 ${fresh} 个新词` : ''].filter(Boolean);
  const after = steps.find((step) => step.kind !== 'words');
  if (after) parts.push({ read: '然后读一篇短文', talk: '然后聊几句', mistake: '然后把说错的再说一遍', delayed: '然后抽查几个旧词', listening: '然后听写几个词', speaking: '然后跟读几句', writing: '然后写几句话', words: '' }[after.kind]);
  return parts.length ? parts.join('，') + '。' : '今天的词都背过了，读点东西吧。';
}

/** At most this much is changed by itself in a week, and never above what a day can hold. */
const WEEK = 7, MOST_NEW = 15;
/** Once a week, with a date to reach: the daily number of new words that gets there. Null when nothing should change. */
export function weeklyPace(state: LocalState, lastChanged: string | null, today = localDate()): number | null {
  const extension = state.extension;
  if (!extension?.profile.deadline || (lastChanged && daysBetween(lastChanged, today) < WEEK)) return null;
  const pace = paceOf(extension, Object.keys(state.progress).filter((id) => id.endsWith(':meaning_to_form')).length, today);
  if (!pace) return null;
  const next = Math.min(MOST_NEW, Math.max(3, pace.needed)), now = extension.profile.newLimit;
  return now === 0 || Math.abs(next - now) < 2 ? null : next;
}
