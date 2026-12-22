import type { IconName } from '../AppIcon';
import type { PracticeEvent } from '@/lib/learning-extension';

/** Exercises with a screen. Older records also hold readings, checks and notes from exercises that were dropped. */
export type ActivityId = 'delayed' | 'listening' | 'speaking' | 'writing';

/** Every activity a stored record can have, so old history stays readable. */
export const ACTIVITY_LABELS: Record<PracticeEvent['activity'], string> = {
  delayed: '隔天抽查',
  writing: '写作',
  listening: '听写',
  speaking: '跟读',
  reading: '读例句',
  mistake: '说错的',
  diagnostic: '摸底小测',
  reflection: '练习感受',
};

export const SKILL_ACTIVITIES: ReadonlyArray<{ id: ActivityId; detail: string; icon: IconName }> = [
  { id: 'listening', detail: '听发音，写单词', icon: 'headphones' },
  { id: 'speaking', detail: '朗读并录音，听听自己', icon: 'mic' },
  { id: 'writing', detail: '用一个词写三段话', icon: 'note' },
];
