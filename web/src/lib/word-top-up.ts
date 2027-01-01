import { chooseWords, lookedUpWords, type AgentStep, type AskModel, type VocabularyRequest } from './ai-vocabulary';
import { emptyExtension, type CatalogEntry } from './learning-extension';
import { localDate, WORD_MAP } from './local-content';
import { readLocalState } from './local-store';
import { loadModelConfig, runAgent } from './model-connection';
import { isPackWord, waitingWords } from './word-packs';

const ENABLED = 'lexis-auto-words', LAST_TRY = 'lexis-auto-words-day';
/** Two answers of up to a dozen entries; nobody waits in front of them. */
const askCompiler: AskModel = (input, check) => runAgent('content_compiler', input, check, 75000);
/** Days of new words kept ready, so that one failed evening never leaves a morning without any. */
const DAYS_READY = 2;

export function chooseWordsNow(request: VocabularyRequest, onStep?: (step: AgentStep) => void, lookedUpOnly = false, reason?: string, only?: string[]) { return chooseWords(request, askCompiler, onStep, lookedUpOnly, reason, only); }
export function autoWordsEnabled(): boolean { try { return localStorage.getItem(ENABLED) !== '0'; } catch { return false; } }
export function setAutoWords(on: boolean): void { try { localStorage.setItem(ENABLED, on ? '1' : '0'); } catch {} }

/**
 * Keeps two days of words chosen for this learner in store; ready-made pack words do not count, they are the reserve.
 * Runs when the app opens, so what arrives still gets into today's round. Tried at most once a day, whatever the
 * outcome, so a broken model is not called again and again; `now` is for the moment a model was just connected.
 */
export async function topUpWords(now = false): Promise<string[]> {
  if (!autoWordsEnabled() || !(await loadModelConfig()).enabled) return [];
  const today = localDate();
  if (!now && localStorage.getItem(LAST_TRY) === today) return [];
  const state = await readLocalState(), { goal, interests, level, newLimit } = (state.extension ?? emptyExtension()).profile;
  const ready = waitingWords(state).filter((word) => { const card = WORD_MAP.get(word) as CatalogEntry | undefined; return card && !isPackWord(card) && card.provenance !== 'legacy_seed_unverified' && !card.frequency_rank; }).length;
  const lookedUp = lookedUpWords(state).length, missing = newLimit * DAYS_READY - ready, short = missing > 0;
  if (!newLimit || (!short && !lookedUp)) return [];
  localStorage.setItem(LAST_TRY, today);
  const purpose = goal.trim() || '日常交流';
  return (await chooseWordsNow({ goal: purpose, topic: interests.trim().slice(0, 200) || purpose, level: level.trim() || '未诊断', count: Math.min(12, short ? Math.max(3, missing) : lookedUp) }, undefined, !short)).added;
}
