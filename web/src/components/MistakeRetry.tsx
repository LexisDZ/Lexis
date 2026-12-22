'use client';
import { useRef, useState } from 'react';
import type { MistakeRecord } from '@/lib/types';
import { savePractice } from '@/lib/learning-hub';
import { SentenceFeedback } from './practice/SentenceFeedback';
/** Say it again without looking. With a model the new version is read at once; the old one is the reference. */
export function MistakeRetry({ item, onSaved, aiEnabled = false }: { item: MistakeRecord; onSaved?: () => void; aiEnabled?: boolean }) {
 const [active,setActive]=useState(false);const [answer,setAnswer]=useState('');const [revealed,setRevealed]=useState(false);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const started=useRef(0);
 async function save(){if(busy||!answer.trim())return;setBusy(true);try{await savePractice({activity:'mistake',strand:'output',target:item.id,prompt:item.prompt,response:answer.trim(),correctness:'unknown',hints:revealed?1:0,duration_ms:Math.min(86400000,Date.now()-started.current)});setMessage('已保存。');setActive(false);onSaved?.();}catch{setMessage('保存失败，请重试。');}finally{setBusy(false);}}
 return <div className="stack">{!active?<button className="secondary-button" onClick={()=>{setActive(true);setAnswer('');setRevealed(false);setMessage('');started.current=Date.now();}}>再说一次</button>:<><label>你的回答<textarea maxLength={2000} value={answer} disabled={busy} onChange={e=>setAnswer(e.target.value)}/></label><button className="text-button" onClick={()=>setRevealed(true)}>看正确的说法</button>{revealed?<p>{item.correction}</p>:null}{aiEnabled&&answer.trim()?<SentenceFeedback sentence={answer.trim()} source="mistake" prompt={item.prompt}/>:null}<button className="primary-button" disabled={busy||!answer.trim()} onClick={save}>保存重做记录</button></>}{message?<p role="status">{message}</p>:null}</div>;
}
