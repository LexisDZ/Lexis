import { Capacitor, registerPlugin } from '@capacitor/core';

/** Files on Android. The text goes over in pieces, because a backup can be larger than one message may be. */
export const learningFiles = registerPlugin<{
  begin(): Promise<void>;
  append(options: { data: string }): Promise<void>;
  save(options: { filename: string }): Promise<{ saved: boolean }>;
  read(): Promise<void>;
  next(): Promise<{ data: string; done: boolean }>;
  chooseFolder(): Promise<{ name: string }>;
  folder(): Promise<{ name: string }>;
  forgetFolder(): Promise<void>;
  /** Puts what was sent there and removes this app's own older copies in that folder, all but the newest `keep`. */
  saveInFolder(options: { filename: string; keep: number }): Promise<{ saved: boolean }>;
}>('LearningFiles');
const PIECE = 400_000;
export async function sendInPieces(data: string): Promise<void> {
  await learningFiles.begin();
  for (let at = 0; at < data.length;) {
    let end = Math.min(data.length, at + PIECE);
    // Not between the two halves of one character.
    if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1])) end--;
    await learningFiles.append({ data: data.slice(at, end) });
    at = end;
  }
}

export const nativeFilePicker = () => Capacitor.isNativePlatform();
export async function saveBackupFile(data: string): Promise<void> {
  const filename = 'lexis-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  if (nativeFilePicker()) { await sendInPieces(data); await learningFiles.save({ filename }); return; }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function readNativeBackup(): Promise<string> {
  await learningFiles.read();
  const pieces: string[] = [];
  for (let done = false; !done;) { const piece = await learningFiles.next(); pieces.push(piece.data); done = piece.done; }
  return pieces.join('');
}
