import type { IconName } from '../AppIcon';
import type { PracticeEvent } from '@/lib/learning-extension';

export type ActivityId = Exclude<PracticeEvent['activity'], 'mistake'>;

/** Every recorded activity, including ones with their own screen. Used for history labels. */
export const ACTIVITY_LABELS: Record<PracticeEvent['activity'], string> = {
  delayed: '延迟复测',
  writing: '写作与改写',
  listening: '听写',
  speaking: '跟读与重录',
  reading: '阅读输入',
  mistake: '错题重做',
  diagnostic: '起点检查',
  reflection: '练习感受',
};

export const SKILL_ACTIVITIES: ReadonlyArray<{ id: ActivityId; detail: string; icon: IconName; tone: string }> = [
  { id: 'listening', detail: '听声音，写出单词', icon: 'headphones', tone: 'blue' },
  { id: 'speaking', detail: '朗读、录音、对比', icon: 'mic', tone: 'violet' },
  { id: 'reading', detail: '读例句并自评', icon: 'book', tone: 'green' },
  { id: 'writing', detail: '三步写出新表达', icon: 'note', tone: 'amber' },
];

export const CHECK_ACTIVITIES: ReadonlyArray<{ id: ActivityId; detail: string }> = [
  { id: 'diagnostic', detail: '看中文写单词，了解起点' },
  { id: 'reflection', detail: '记下今天哪一步最费力' },
];
