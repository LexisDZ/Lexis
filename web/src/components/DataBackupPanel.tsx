'use client';

import { useState } from 'react';
import { exportLearningBackup, restoreLearningBackup } from '@/lib/api';
import { nativeFilePicker, readNativeBackup, saveBackupFile } from '@/lib/backup-files';

export function DataBackupPanel({ disabled, onRestore }: { disabled: boolean; onRestore: () => void }) {
  const [input, setInput] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function exportBackup() {
    setBusy(true); setMessage('');
    try { await saveBackupFile(await exportLearningBackup()); setMessage('学习备份已导出。'); }
    catch (error) { setMessage(error instanceof Error ? error.message : '导出失败，请重试。'); }
    finally { setBusy(false); }
  }
  async function chooseNative() {
    setBusy(true); setMessage('');
    try { setInput(await readNativeBackup()); }
    catch (error) { setMessage(error instanceof Error ? error.message : '读取失败。'); }
    finally { setBusy(false); }
  }
  async function restore() {
    if (!input) return;
    setBusy(true); setMessage('');
    try { await restoreLearningBackup(input); onRestore(); }
    catch (error) { setMessage(error instanceof Error ? error.message : '恢复失败，原记录已保留。'); }
    finally { setBusy(false); }
  }
  return <section className="panel stack">
    <h2>学习数据备份</h2>
    <p>学习记录保存在这台设备。导出备份后，可在重装 App 或更换手机时恢复。</p>
    <button className="primary-button" disabled={busy || disabled} onClick={exportBackup}>导出学习备份</button>
    {nativeFilePicker() ? <button className="secondary-button" disabled={busy || disabled} onClick={chooseNative}>选择学习备份</button> :
      <label>选择学习备份<input type="file" accept="application/json,.json" disabled={busy || disabled} onChange={async (event) => {
        const file = event.target.files?.[0]; if (!file) return;
        if (file.size > 20 * 1024 * 1024) { setMessage('备份文件过大。'); return; }
        try { setInput(await file.text()); setMessage(''); }
        catch { setMessage('文件无法读取。'); }
      }} /></label>}
    {input !== null ? <div className="hook-box"><p>恢复将替换本机现有记录。请确认已导出当前备份。</p>
      <button className="primary-button" disabled={busy || disabled} onClick={restore}>确认替换并恢复</button>
      <button className="secondary-button" disabled={busy} onClick={() => setInput(null)}>取消</button>
    </div> : null}
    {message ? <p role="status">{message}</p> : null}
  </section>;
}
