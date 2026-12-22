'use client';
import { useRef, useState } from 'react';
import type { MistakeRecord } from '@/lib/types';
import { savePractice } from '@/lib/learning-hub';
export function MistakeRetry({ item, onSaved }: { item: MistakeRecord; onSaved?: () => void }) {
 const [active,setActive]=useState(false);const [answer,setAnswer]=useState('');const [revealed,setRevealed]=useState(false);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const started=useRef(0);
 async function save(){if(busy||!answer.trim())return;setBusy(true);try{await savePractice({activity:'mistake',strand:'output',target:item.id,prompt:item.prompt,response:answer.trim(),correctness:'unknown',hints:revealed?1:0,duration_ms:Math.min(86400000,Date.now()-started.current)});setMessage('重做记录已保存，可在学习证据中查看。');setActive(false);onSaved?.();}catch{setMessage('保存失败，请重试。');}finally{setBusy(false);}}
 return <div className="stack">{!active?<button className="secondary-button" onClick={()=>{setActive(true);setAnswer('');setRevealed(false);setMessage('');started.current=Date.now();}}>遮住参考，重新表达</button>:<><p>请先独立重做，再核对参考；也可换一个生活场景表达。</p><label>重做回答<textarea maxLength={2000} value={answer} disabled={busy} onChange={e=>setAnswer(e.target.value)}/></label><button className="text-button" onClick={()=>setRevealed(true)}>查看参考（计为提示）</button>{revealed?<p>{item.correction}</p>:null}<button className="primary-button" disabled={busy||!answer.trim()} onClick={save}>保存重做记录</button></>}{message?<p role="status">{message}</p>:null}</div>;
}
