'use client';
import {useEffect,useRef,useState} from 'react';
import {explainInReading} from '@/lib/learning-agents';
import type {ReadingExplanation} from '@/lib/agent-learning-contracts';
export function InteractiveReading({text,onExplain}:{text:string;onExplain?:()=>void}){
 const [mode,setMode]=useState<'word'|'sentence'>('word');
 const [selection,setSelection]=useState<{text:string;context:string;kind:'word'|'sentence'}|null>(null);
 const [result,setResult]=useState<{value:ReadingExplanation;model:string;fallback:boolean}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),owner=useRef(0),trigger=useRef<HTMLElement|null>(null);
 const cache=useRef(new Map<string,{value:ReadingExplanation;model:string;fallback:boolean}>());
 function close(){owner.current++;setSelection(null);setBusy(false);dialog.current?.close();trigger.current?.focus();}
 useEffect(()=>()=>{owner.current++;},[]);
 async function select(value:string,context:string,kind:'word'|'sentence',element?:HTMLElement){
  onExplain?.();
  trigger.current=element??trigger.current;setSelection({text:value,context,kind});setResult(null);setError('');
  const id=++owner.current,key=kind+':'+context+':'+value,cached=cache.current.get(key);
  if(!dialog.current?.open)dialog.current?.showModal();
  if(cached){setResult(cached);setBusy(false);return;}
  setBusy(true);
  try{const answer=await explainInReading(value,context,kind);cache.current.set(key,answer);if(owner.current===id)setResult(answer);}
  catch(e){if(owner.current===id)setError(e instanceof Error?e.message:'解释失败，请重试。');}
  finally{if(owner.current===id)setBusy(false);}
 }
 return <div className="interactive-reading">
 <div className="segmented" role="group" aria-label="阅读点击模式"><button aria-pressed={mode==='word'} onClick={()=>setMode('word')}>点词解释</button><button aria-pressed={mode==='sentence'} onClick={()=>setMode('sentence')}>点句解释</button></div>
 <p className="task-instruction">点击即向所配置模型发送所选文字和当前句。词义默认轻量模型，句子默认主模型；失败自动回退。</p>
 {text.split(/\n+/).filter(Boolean).map((paragraph,index)=><p className="reading-paragraph" key={index}>{(paragraph.match(/[^.!?]+[.!?]?/g)??[paragraph]).map((sentence,i)=>mode==='sentence'?<button key={i} className="reading-token sentence-token" onClick={e=>select(sentence.trim(),sentence.trim(),'sentence',e.currentTarget)}>{sentence}</button>:<span key={i}>{sentence.split(/([A-Za-z]+(?:[-'][A-Za-z]+)*)/).map((token,j)=>/^[A-Za-z]/.test(token)?<button key={j} className="reading-token" onClick={e=>select(token,sentence.trim(),'word',e.currentTarget)}>{token}</button>:<span key={j}>{token}</span>)}</span>)}</p>)}
 <dialog ref={dialog} className="reading-sheet" aria-labelledby="reading-sheet-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current)close();}}>
 <div className="stack" onClick={e=>e.stopPropagation()}><div className="sheet-head"><h2 id="reading-sheet-title">{selection?.text}</h2><button className="icon-button" aria-label="关闭阅读解释" onClick={close}>×</button></div>
 {busy?<p role="status">正在结合上下文解释…</p>:null}
 {error?<div role="alert" className="stack"><p>{error}</p><button className="secondary-button" onClick={()=>selection&&select(selection.text,selection.context,selection.kind)}>重试解释</button></div>:null}
 {result?<><small>{result.fallback?'已转主模型 · ':''}{result.model} · AI 候选解释</small><h3>语境译义</h3><p>{result.value.translation}</p><h3>{selection?.kind==='word'?'这个词怎么用':'句子如何理解'}</h3><p>{result.value.explanation}</p><p>{result.value.usage}</p><div className="hook-box"><strong>试着用一用</strong><p>{result.value.practice}</p></div><small>{result.value.uncertainty}</small></>:null}
 </div></dialog></div>;
}
