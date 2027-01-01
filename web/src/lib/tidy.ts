/**
 * What the model was asked and answered is kept word for word, which is most of what fills the phone. Old exchanges
 * nobody can see again are let go; what the learner did, what they corrected and what still saves a request stays.
 */
import type { TutorRecord } from './learning-extension';
import { localDate } from './local-content';
import { localTransaction, readLocalState } from './local-store';

const DAY = 86400000;
/** Translations and explanations answer the same tap again without the network, so they go by room, not by age. */
const REUSED = new Set(['translation', 'reading_tutor', 'vocabulary_hint', 'sentence_simplifier']), KEPT = new Set(['human_review', 'content_review']);
const TALKS = 90, OTHERS = 30, ROOM = 4_000_000;
export function outdated(records: readonly TutorRecord[], now = Date.now()): Set<string> {
  const gone = new Set<string>();
  let room = ROOM;
  for (const item of [...records].reverse()) {
    if (item.flagged || KEPT.has(item.agent)) continue;
    const age = (now - Date.parse(item.created_at)) / DAY;
    if (REUSED.has(item.agent)) { room -= item.input.length + item.output.length; if (room < 0) gone.add(item.id); }
    else if (age > (item.agent === 'conversation_tutor' ? TALKS : OTHERS)) gone.add(item.id);
  }
  return gone;
}
/** Returns how many went. A day of talking still counts as a day of practice afterwards. */
export async function tidyUp(): Promise<number> {
  if (!outdated((await readLocalState()).extension?.tutor ?? []).size) return 0;
  return localTransaction(true, (state) => {
    const extension = state.extension;
    if (!extension?.tutor) return 0;
    const gone = outdated(extension.tutor), days = new Set(extension.days);
    for (const item of extension.tutor) if (gone.has(item.id) && item.agent === 'conversation_tutor') days.add(localDate(new Date(item.created_at)));
    extension.tutor = extension.tutor.filter((item) => !gone.has(item.id));
    if (days.size) extension.days = [...days].sort();
    return gone.size;
  });
}
