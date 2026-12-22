import { chooseWords, lookedUpWords, type AgentStep, type AskModel, type VocabularyRequest } from './ai-vocabulary';
import { emptyExtension } from './learning-extension';
import { localDate } from './local-content';
import { readLocalState } from './local-store';
import { loadModelConfig, runAgent } from './model-connection';

const ENABLED = 'lexis-auto-words', LAST_TRY = 'lexis-auto-words-day';
const askCompiler: AskModel = (input, check) => runAgent('content_compiler', input, check);

export function chooseWordsNow(request: VocabularyRequest, onStep?: (step: AgentStep) => void, lookedUpOnly = false) { return chooseWords(request, askCompiler, onStep, lookedUpOnly); }
export function autoWordsEnabled(): boolean { try { return localStorage.getItem(ENABLED) !== '0'; } catch { return false; } }
export function setAutoWords(on: boolean): void { try { localStorage.setItem(ENABLED, on ? '1' : '0'); } catch {} }

/**
 * Fetches more words before the learner runs out: when less than a day's budget
 * is waiting, or when looked-up words are still to be written up. Tried at most once a day, whatever the outcome, so a broken model
 * is not called again and again. Returns the words added.
 */
export async function topUpWords(): Promise<string[]> {
  if (!autoWordsEnabled() || !(await loadModelConfig()).enabled) return [];
  const today = localDate();
  if (localStorage.getItem(LAST_TRY) === today) return [];
  const state = await readLocalState(), { goal, interests, level, newLimit } = (state.extension ?? emptyExtension()).profile;
  const met = new Set(Object.values(state.progress).map((progress) => progress.word));
  const waiting = state.batches.flatMap((batch) => batch.words).filter((word) => !met.has(word)).length;
  const lookedUp = lookedUpWords(state).length, short = waiting < newLimit;
  if (!newLimit || (!short && !lookedUp)) return [];
  localStorage.setItem(LAST_TRY, today);
  const purpose = goal.trim() || '日常交流';
  return (await chooseWordsNow({ goal: purpose, topic: interests.trim().slice(0, 200) || purpose, level: level.trim() || '未诊断', count: Math.min(12, short ? Math.max(3, newLimit) : lookedUp) }, undefined, !short)).added;
}
