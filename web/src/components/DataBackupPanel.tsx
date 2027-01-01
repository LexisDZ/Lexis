'use client';

import { useEffect, useState } from 'react';
import { exportLearningBackup, restoreLearningBackup } from '@/lib/api';
import { nativeFilePicker, readNativeBackup, saveBackupFile } from '@/lib/backup-files';
import { previewMerge, mergeBackup, type MergePreview } from '@/lib/backup-merge';
import { emptyState, MAX_BACKUP_BYTES, replaceLocalState } from '@/lib/local-store';
import { backupFolder, backupMade, canAutoBackup, chooseBackupFolder, forgetBackupFolder, lastBackup, saveCopy, storageUse } from '@/lib/auto-backup';

export function DataBackupPanel({ disabled, onRestore }: { disabled: boolean; onRestore: () => void }) {
  const [input, setInput] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<MergePreview|null>(null);
  const [policy, setPolicy] = useState<'local'|'incoming'>('local');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  async function exportBackup() {
    setBusy(true); setMessage('');
    try { await saveBackupFile(await exportLearningBackup()); backupMade(); setMessage('备份已导出。'); }
    catch (error) { setMessage(error instanceof Error ? error.message : '导出失败，请重试。'); }
    finally { setBusy(false); }
  }
  const [folder, setFolder] = useState('');
  const [use, setUse] = useState<Awaited<ReturnType<typeof storageUse>>>(null);
  useEffect(() => { backupFolder().then(setFolder).catch(() => {}); storageUse().then(setUse); }, []);
  async function auto(on: boolean) {
    setBusy(true); setMessage('');
    try {
      if (on) { setFolder(await chooseBackupFolder()); await saveCopy(); setMessage('好了，刚存了第一份。以后每周自动存，保留最近 4 份。'); }
      else { await forgetBackupFolder(); setFolder(''); setMessage('不再自动备份，已经存的文件还在。'); }
    } catch (error) { setMessage(error instanceof Error ? error.message : '没有设成，请重试。'); } finally { setBusy(false); }
  }
  async function chooseNative() {
    setBusy(true); setMessage('');
    try { setInput(await readNativeBackup()); setPreview(null); }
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
  const last = lastBackup(), low = use && use.free < 100 * 1024 * 1024;
  return <><section className="panel stack">
    <p>记录只存在这台设备上。换手机或重装前，先导出一份。{last ? `上次备份：${last}。` : '还没有备份过。'}</p>
    {low ? <p className="hook-box" role="alert">手机存储快满了，只剩 {Math.max(1, Math.round(use.free / 1048576))} MB 给 Lexis。清出一些空间，不然新的记录会存不进去。</p> : null}
    <button className="primary-button" disabled={busy || disabled} onClick={exportBackup}>导出备份</button>
    {nativeFilePicker() ? <button className="secondary-button" disabled={busy || disabled} onClick={chooseNative}>从备份恢复</button> :
      <label>从备份恢复<input type="file" accept="application/json,.json" disabled={busy || disabled} onChange={async (event) => {
        const file = event.target.files?.[0]; if (!file) return;
        if (file.size > MAX_BACKUP_BYTES) { setMessage('备份文件过大。'); return; }
        try { setInput(await file.text()); setPreview(null); setMessage(''); }
        catch { setMessage('文件无法读取。'); }
      }} /></label>}
    {input !== null ? <div className="hook-box"><p>替换恢复会覆盖本机记录；也可以先预览合并。请先导出当前备份。</p>
      <button className="secondary-button" disabled={busy||disabled} onClick={async()=>{setBusy(true);try{setPreview(await previewMerge(input));}catch(e){setMessage(e instanceof Error?e.message:'备份无法合并');}finally{setBusy(false);}}}>预览合并同步</button>
      {preview?<div className="stack"><p>新增回忆 {preview.newAttempts} 条，专项练习 {preview.newPractices} 条，进度冲突 {preview.progressConflicts.length} 项。事件保留两端，计划和主题保留本机。</p><label>冲突目标的复习进度<select value={policy} onChange={e=>setPolicy(e.target.value as 'local'|'incoming')}><option value="local">保留本机进度</option><option value="incoming">采用备份进度</option></select></label><button className="primary-button" disabled={busy||disabled} onClick={async()=>{setBusy(true);try{await mergeBackup(preview.incoming,policy);onRestore();}catch(e){setMessage(e instanceof Error?e.message:'合并失败，原记录保留');}finally{setBusy(false);}}}>确认合并记录</button></div>:null}
      <button className="primary-button" disabled={busy || disabled} onClick={restore}>确认替换并恢复</button>
      <button className="secondary-button" disabled={busy} onClick={() => { setInput(null); setPreview(null); }}>取消</button>
    </div> : null}
    {message ? <p role="status">{message}</p> : null}
    <details className="fold"><summary>删除本机学习数据</summary><div className="stack"><p>将删除进度、词书、文章、录音和练习记录。此操作不可撤销，请先导出备份；模型密钥需在 AI 模型页另行清除。</p><button className="secondary-button" disabled={busy||disabled} onClick={()=>setDeleteConfirm(true)}>我要清除学习数据</button>{deleteConfirm?<button className="primary-button" disabled={busy||disabled} onClick={async()=>{setBusy(true);try{await replaceLocalState(emptyState());onRestore();}catch{setMessage('清除失败，原数据保留。');}finally{setBusy(false);}}}>确认永久清除本机学习数据</button>:null}</div></details>
    {use ? <small>记录现在占 {(use.used / 1048576).toFixed(1)} MB。</small> : null}
  </section>
    {canAutoBackup() ? <section className="panel stack"><label className="switch-row"><input type="checkbox" checked={Boolean(folder)} disabled={busy || disabled} onChange={(event) => auto(event.target.checked)} />每周自动备份</label><p>{folder ? `存在“${folder}”文件夹里，每周一份，保留最近 4 份。` : '选一个文件夹，最好是会同步到网盘的那个，手机丢了也找得回来。'}</p></section> : null}
  </>;
}
