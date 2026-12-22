export { getLearningQueue, reviewWord, previewReview, getEvidence, recordAttempt, getReadingPassages, submitReadingRetelling, createMistake, getMistakes, getWeeklyReview, undoReview, markKnown, SENTENCES_A_DAY } from './local-runtime';
import { explainReadingSelection as localExplainReadingSelection } from './local-runtime';
export function explainReadingSelection(id: string, selected: string, _question?: string) { return localExplainReadingSelection(id, selected); }
export { exportLearningBackup, restoreLearningBackup } from './local-runtime';
