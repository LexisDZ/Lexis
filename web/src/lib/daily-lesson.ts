/**
 * Today's lesson: the word round first, then an article, a talk and exercises until the planned minutes are used. The
 * device does the sums and works alone; with a model connected, the learning agent names the theme, the article topic
 * and the scene, and says why.
 */
import { cleanJson } from './agent-learning-contracts';
import { emptyExtension, type Lesson, type LessonStep, type StepKind, type LearningExtension } from './learning-extension';
import { memoryField } from './learner-memory';
import { daysBetween, localDate } from './local-content';
import { localTransaction, type LocalState } from './local-store';
import { learntWords, paceOf } from './habits';
import { readingMinutes, speedsOf, withReading, type Speeds } from './timing';

/** Share of the plan that words may take when everything is due at once. */
const WORDS_SHARE = 0.65;
export const wordMinutes = (planned: number) => Math.max(5, Math.round(planned * WORDS_SHARE));
type Part = Exclude<StepKind, 'words'>;
/** The smallest useful helping of each part, what is added when there is time left, and where it stops being fun. */
const SIZE: Record<Part, { first: number; more: number; most: number }> = {
  read: { first: 1, more: 1, most: 3 }, talk: { first: 4, more: 2, most: 10 }, mistake: { first: 1, more: 1, most: 5 }, delayed: { first: 5, more: 5, most: 15 },
  listening: { first: 5, more: 5, most: 15 }, speaking: { first: 3, more: 2, most: 7 }, writing: { first: 1, more: 1, most: 3 },
};
const EXTRAS: Part[] = ['listening', 'speaking', 'writing'];
/** Before the next article is known: the length of the shorter bundled ones. */
const ARTICLE = 140;

export interface LessonNeeds { planned: number; /** Minutes the word round really needs today. */ words: number; ai: boolean; dueMistakes: number; dueDelayed: number; /** Words met so far, today's new ones included: nobody writes the same word down twice in a day. */ met?: number; /** When each part was last done, before today. */ last?: Partial<Record<StepKind, string>>; speeds?: Speeds; /** Words in the next article. */ article?: number; }
/**
 * Fills the planned time with parts of a known size, so the minutes shown are the minutes it takes. When a short day
 * cannot hold both reading and talking they take turns, and so do the exercises.
 */
export function arrangeLesson({ planned, words, ai, dueMistakes, dueDelayed, met = Infinity, last = {}, speeds = speedsOf({ events: [] }), article = ARTICLE }: LessonNeeds): LessonStep[] {
  const cost = (kind: Part, count: number) => kind === 'read' ? count * readingMinutes(article, speeds.wpm) : count * speeds.seconds[kind] / 60;
  const waiting = (kinds: Part[]) => [...kinds].sort((a, b) => (last[a] ?? '').localeCompare(last[b] ?? ''));
  // A long plan takes larger helpings; a talk has its own end.
  const larger = Math.max(1, Math.min(2, planned / 30));
  const most = (kind: Part) => Math.min(kind === 'talk' ? SIZE.talk.most : Math.round(SIZE[kind].most * larger), kind === 'mistake' ? dueMistakes : kind === 'delayed' ? dueDelayed : kind === 'listening' || kind === 'speaking' ? Math.max(SIZE[kind].first, met) : Infinity);
  const used = Math.min(words, planned), parts: Array<{ kind: Part; count: number }> = [];
  let left = planned - used;
  const add = (kind: Part | false | undefined) => { if (!kind) return; const { first } = SIZE[kind]; if (cost(kind, first) > left + 0.5) return; parts.push({ kind, count: first }); left -= cost(kind, first); };
  const [main, second] = waiting(ai ? ['read', 'talk'] : ['read']);
  add(main);
  // A short reading always finds room, unless the words already took the whole day. A long one waits for a longer day.
  if (!parts.length && left >= 1 && cost('read', 1) <= left + 3) { parts.push({ kind: 'read', count: 1 }); left = 0; }
  add(dueMistakes > 0 && 'mistake');
  add(second);
  add(dueDelayed >= SIZE.delayed.first && 'delayed');
  for (const kind of waiting(EXTRAS)) add(kind);
  for (let grown = true; grown;) {
    grown = false;
    for (const part of parts) {
      const more = Math.min(SIZE[part.kind].more, most(part.kind) - part.count);
      if (more <= 0 || cost(part.kind, more) > left) continue;
      part.count += more; left -= cost(part.kind, more); grown = true;
    }
  }
  return [...(words > 0 ? [{ kind: 'words' as const, minutes: Math.max(1, Math.round(used)) }] : []), ...parts.map(({ kind, count }): LessonStep => ({ kind, count, minutes: Math.max(1, Math.round(cost(kind, count))) }))];
}

/**
 * Whether the day has to be laid out again: there is no plan yet, the minutes changed, or a model was connected since
 * and now a talk fits. The caller notes `with_model` once that was asked, so a plan does not move while the learner
 * works through it.
 */
export function needsLayout(lesson: Lesson | null, planned: number, ai: boolean, fresh: () => LessonStep[]): boolean {
  if (!lesson?.steps.length || lesson.minutes !== planned) return true;
  const talks = (steps: LessonStep[]) => steps.some((step) => step.kind === 'talk');
  return ai && !lesson.with_model && !talks(lesson.steps) && talks(fresh());
}

/** How much of each part was done today, from the learner's own records. The word round is the session's business. */
export function doneCounts(extension: LearningExtension, today = localDate()): Record<Part, number> {
  const isToday = (at: string) => localDate(new Date(at)) === today, counts: Record<Part, number> = { read: 0, talk: 0, mistake: 0, delayed: 0, listening: 0, speaking: 0, writing: 0 };
  counts.read = Object.values(extension.memory?.read ?? {}).filter(isToday).length;
  for (const event of extension.events) if (event.activity !== 'reading' && Object.hasOwn(counts, event.activity) && isToday(event.created_at)) counts[event.activity as Part]++;
  if (!counts.read && extension.events.some((event) => event.activity === 'reading' && isToday(event.created_at))) counts.read = 1;
  counts.talk = (extension.tutor ?? []).filter((item) => item.agent === 'conversation_tutor' && isToday(item.created_at)).length;
  return counts;
}
/** Which parts of today's lesson are done: enough of them, or ended by the learner. */
export function doneToday(extension: LearningExtension, today = localDate()): Set<StepKind> {
  const lesson = extension.lesson?.day === today ? extension.lesson : undefined, counts = doneCounts(extension, today), finished = lesson?.finished ?? [], done = new Set<StepKind>();
  for (const kind of Object.keys(counts) as Part[]) {
    const wanted = lesson?.steps.find((step) => step.kind === kind)?.count ?? (kind === 'talk' ? 3 : 1);
    // An article read before leaves no new record; finishing it again is noted once each time.
    if (kind === 'read' ? counts.read + finished.filter((item) => item === 'read').length >= wanted : finished.includes(kind) || counts[kind] >= wanted) done.add(kind);
  }
  return done;
}
export const clampMinutes = (minutes: number) => Math.max(5, Math.min(120, minutes));
/** Minutes for today: chosen for this day alone, or the plan's. */
export function todayMinutes(extension: LearningExtension, today = localDate()): number {
  const { lesson } = extension;
  return lesson?.day === today && lesson.only_today && lesson.minutes ? lesson.minutes : extension.profile.dailyMinutes;
}

type LessonPatch = Partial<Lesson> & Pick<Lesson, 'day'>;
function patched(extension: LearningExtension, patch: LessonPatch): Lesson {
  const last = extension.lesson, old = last?.day === patch.day ? last : undefined;
  // A new day remembers which parts had their turn on the one before.
  const turns = last && !old ? { ...last.turns, ...Object.fromEntries(last.steps.map((step) => [step.kind, last.day])) } : undefined;
  return { minutes: 0, steps: [], ...(turns ? { turns } : {}), ...old, ...structuredClone(patch) };
}
export function saveLesson(patch: LessonPatch): Promise<Lesson> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension();
    extension.lesson = patched(extension, patch);
    state.extension = extension;
    return structuredClone(extension.lesson);
  });
}
/**
 * Stores the parts the screen worked out. The minutes may have been changed in a talk that is still going on, before
 * the screen heard of it: then these parts belong to another plan and are dropped.
 */
export function layOut(planned: number, steps: LessonStep[], withModel: boolean): Promise<boolean> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension();
    if (clampMinutes(todayMinutes(extension)) !== planned) return false;
    extension.lesson = patched(extension, { day: localDate(), minutes: planned, steps, with_model: withModel });
    state.extension = extension;
    return true;
  });
}

/** For a part the learner ends, or one that leaves no record from today. */
export function finishStep(kind: StepKind): Promise<void> {
  return localTransaction(true, (state) => {
    const lesson = state.extension?.lesson;
    if (lesson?.day === localDate() && !lesson.finished?.includes(kind)) lesson.finished = [...lesson.finished ?? [], kind];
  });
}
/** "Not today" for one part, or back in. */
export function skipStep(kind: StepKind, on = true): Promise<void> {
  return localTransaction(true, (state) => {
    const lesson = state.extension?.lesson;
    if (lesson?.day === localDate()) lesson.skipped = on ? [...new Set([...lesson.skipped ?? [], kind])] : (lesson.skipped ?? []).filter((item) => item !== kind);
  });
}
/** Minutes for today only; the plan is not touched. The parts are laid out again. */
export function onlyToday(minutes: number): Promise<Lesson> {
  return saveLesson({ day: localDate(), minutes, only_today: true, steps: [] });
}
/** An article read to its end, by the learner's word: it counts for today also when it was read before, and its time teaches the pace. */
export function articleDone(id: string, words: number, ms: number): Promise<void> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), memory = extension.memory ?? { notes: [], reviews: [], read: {} }, today = localDate();
    if (!Object.hasOwn(memory.read, id)) memory.read[id] = new Date().toISOString();
    else if (extension.lesson?.day === today && localDate(new Date(memory.read[id])) !== today && (extension.lesson.finished ?? []).length < 8) extension.lesson.finished = [...extension.lesson.finished ?? [], 'read'];
    const speed = withReading(extension.speed, words, ms);
    if (speed) extension.speed = speed;
    extension.memory = memory;
    state.extension = extension;
  });
}

export interface LessonIdea { theme: string; why: string; topic: string; scene: string; }
/** What the agent sees before it names the day. Counts only; the words are those of today's round. */
export function lessonPrompt(state: LocalState, today: { steps: LessonStep[]; newWords: string[]; reviews: string[] }): string {
  const extension = state.extension ?? emptyExtension(), { goal, level, interests, dailyMinutes, deadline } = extension.profile;
  const pace = paceOf(extension, learntWords(state.progress));
  return JSON.stringify({
    task: "Give today's lesson one theme that ties its parts together. Return JSON only.",
    learner: { goal, self_reported_level: level, interests: interests.slice(0, 200), planned_minutes: dailyMinutes, ...(deadline ? { working_towards: deadline.label, days_left: pace?.daysLeft ?? 0 } : {}) },
    ...memoryField(extension.memory),
    today: { steps: today.steps.map(({ kind, minutes }) => ({ kind, minutes })), new_words: today.newWords.slice(0, 12), words_to_review: today.reviews.slice(0, 20) },
    recent_themes: [extension.lesson?.theme, ...(extension.readings ?? []).slice(0, 5).map((reading) => reading.title)].filter(Boolean),
    rules: [
      'The lesson is built around new_words. Find the situation in which most of them come up; the theme, the topic and the scene are all that situation.',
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

/** The device's own sentence, for days without a model. Says only what the plan shows, in the order the cards come. */
export function plainReason(steps: LessonStep[], reviews: number, fresh: number, freshFirst = false): string {
  const again = reviews ? `复习快忘的 ${reviews} 个词` : '', learn = fresh ? `学 ${fresh} 个新词` : '';
  const parts = (freshFirst ? [learn, again] : [again, learn]).filter(Boolean).map((part, at) => (at ? '再' : '先') + part);
  const after = steps.find((step) => step.kind !== 'words');
  if (after) parts.push({ read: '然后读一篇短文', talk: '然后聊几句', mistake: '然后把说错的再说一遍', delayed: '然后抽查几个旧词', listening: '然后听写几个词', speaking: '然后跟读几句', writing: '然后写几句话', words: '' }[after.kind]);
  return parts.length ? parts.join('，') + '。' : '今天的词都背过了，读点东西吧。';
}

/** At most this much is changed by itself in a week, and never above what a day can hold. */
const WEEK = 7, MOST_NEW = 15;
/** Once a week, with a date to reach: a higher daily number of new words when the present one does not get there. Being ahead is no reason to learn less. */
export function weeklyPace(state: LocalState, lastChanged: string | null, today = localDate()): number | null {
  const extension = state.extension;
  if (!extension?.profile.deadline || (lastChanged && daysBetween(lastChanged, today) < WEEK)) return null;
  const pace = paceOf(extension, learntWords(state.progress), today);
  if (!pace) return null;
  const next = Math.min(MOST_NEW, Math.max(3, pace.needed)), now = extension.profile.newLimit;
  return now === 0 || next - now < 2 ? null : next;
}
