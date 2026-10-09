import { Capacitor, registerPlugin } from '@capacitor/core';

const files = registerPlugin<{
  save(options: { data: string; filename: string }): Promise<{ saved: boolean }>;
  read(): Promise<{ data: string }>;
}>('LearningFiles');

export const nativeFilePicker = () => Capacitor.isNativePlatform();
export async function saveBackupFile(data: string): Promise<void> {
  const filename = 'lexis-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  if (nativeFilePicker()) { await files.save({ data, filename }); return; }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function readNativeBackup(): Promise<string> { return (await files.read()).data; }
