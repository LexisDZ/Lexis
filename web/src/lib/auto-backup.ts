/**
 * The records live on one phone only. Where the system allows it, the learner picks a folder once and the app puts a
 * copy there every week; elsewhere it reminds, and never more than once a month.
 */
import { Capacitor } from '@capacitor/core';
import { learningFiles, sendInPieces } from './backup-files';
import { exportLearningBackup } from './local-runtime';
import { daysBetween, localDate } from './local-content';

const LAST = 'lexis-backup-day', TRIED = 'lexis-backup-tried', EVERY = 7, KEEP = 4;
const read = (key: string) => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } }, write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch {} };

export const canAutoBackup = () => Capacitor.isNativePlatform();
export const lastBackup = () => read(LAST);
export function backupMade(): void { write(LAST, localDate()); }
export const chooseBackupFolder = async () => (await learningFiles.chooseFolder()).name;
export const backupFolder = async () => canAutoBackup() ? (await learningFiles.folder()).name : '';
export const forgetBackupFolder = () => learningFiles.forgetFolder();
export async function saveCopy(): Promise<void> {
  await sendInPieces(await exportLearningBackup());
  await learningFiles.saveInFolder({ filename: `lexis-auto-${localDate()}.json`, keep: KEEP });
  backupMade();
}
/** Once a week, tried once a day, quietly: a folder that is gone shows on the backup screen. */
export async function weeklyCopy(): Promise<void> {
  const today = localDate(), last = lastBackup();
  if (!canAutoBackup() || read(TRIED) === today || (last && daysBetween(last, today) < EVERY) || !(await backupFolder())) return;
  write(TRIED, today);
  await saveCopy();
}
const MONTH = 30, ENOUGH = 200;
/** Enough to lose, and no copy for a month. */
export function backupDue(records: number, today = localDate()): boolean {
  const last = lastBackup();
  return records >= ENOUGH && (!last || daysBetween(last, today) >= MONTH) && !(read('lexis-backup-later') && daysBetween(read('lexis-backup-later'), today) < MONTH);
}
export function backupLater(): void { write('lexis-backup-later', localDate()); }
/** What the records take on this phone, and what is still free for them; null where the browser does not say. */
export async function storageUse(): Promise<{ used: number; free: number } | null> {
  try { const { usage, quota } = await navigator.storage.estimate(); return usage === undefined || quota === undefined ? null : { used: usage, free: quota - usage }; } catch { return null; }
}
