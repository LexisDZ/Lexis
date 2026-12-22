import { localDate } from './local-content';
import type { PracticeEvent } from './learning-extension';
import type { MistakeRecord } from './types';

/**
 * A mistake is due once its review date arrives and stays due until the learner
 * redoes it on or after that date. A redo before the date does not clear it,
 * because spacing the second attempt is the point of scheduling it.
 */
export function dueMistakes(
  mistakes: MistakeRecord[],
  events: Pick<PracticeEvent, 'activity' | 'target' | 'created_at'>[],
  today: string = localDate(),
): MistakeRecord[] {
  return mistakes.filter((item) => item.next_review <= today && !events.some(
    (event) => event.activity === 'mistake' && event.target === item.id && localDate(new Date(event.created_at)) >= item.next_review,
  ));
}
