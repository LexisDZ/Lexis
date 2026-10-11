'use client';
import { useEffect, useRef, useState } from 'react';
import { getLearningHub, saveReading, savePractice } from '@/lib/learning-hub';
import type { ReadingMaterial } from '@/lib/learning-extension';
export function ReadingCollection() {
 const [items,setItems]=useState<ReadingMaterial[]>([]),[active,setActive]=useState<ReadingMaterial|null>(null);
 const [adding,setAdding]=useState(false),[hidden,setHidden]=useState(false),[hint,setHint]=useState(false);
 const [draft,setDraft]=useState({title:'',text:'',source_url:'',license:'',version:'1'});
 const [answer,setAnswer]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),started=useRef(Date.now());
 async function load(){setItems((await getLearningHub()).extension.readings??[]);}
 useEffect(()=>{load().catch(()=>setMessage('资料读取失败'));},[]);
 async function add(event:React.FormEvent){event.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);try{await saveReading(draft);await load();setAdding(false);setMessage('文章已保存');}catch(e){setMessage(e instanceof Error?e.message:'保存失败');}finally{lock.current=false;setBusy(false);}}
 async function save(){if(lock.current||!active||!answer.trim())return;lock.current=true;setBusy(true);try{await savePractice({activity:'reading',strand:'input',target:active.id,prompt:'读完 '+active.title+' 后写主旨、原文证据及新语境表达。',response:answer,correctness:'unknown',hints:hint?1:0,duration_ms:Math.min(86400000,Date.now()-started.current),note:'来源 '+active.source_url+' · '+active.version});setMessage('阅读产出已保存');}catch{setMessage('保存失败，请重试');}finally{lock.current=false;setBusy(false);}}
 const count=active?.text.match(/[a-z]+/gi)?.length??0;
 const sentences=active?.text.match(/[^.!?]+[.!?]?/g)?.length??1;
 return <section className="stack"><div className="section-head"><h2>我的阅读材料</h2><button className="text-button" onClick={()=>setAdding(!adding)}>{adding?'取消':'＋ 添加文章'}</button></div>
 {adding?<form className="panel stack" onSubmit={add}>
 <label>标题<input required maxLength={200} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <label>有权使用的英文正文<textarea required maxLength={50000} rows={6} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
 <label>来源链接<input required type="url" value={draft.source_url} onChange={e=>setDraft({...draft,source_url:e.target.value})}/></label>
 <label>许可或使用依据<input required maxLength={500} value={draft.license} onChange={e=>setDraft({...draft,license:e.target.value})}/></label>
 <button className="primary-button" disabled={busy}>保存阅读材料</button></form>:null}
 {!active?items.map(item=><button className="reading-preview" key={item.id} onClick={()=>{setActive(item);setAnswer('');setHidden(false);setHint(false);started.current=Date.now();}}>{item.title}</button>):<>
 <button className="text-button" onClick={()=>setActive(null)}>← 返回材料列表</button><article className="reader-card stack"><h2>{active.title}</h2><small>{count} 词 · 平均句长 {Math.round(count/Math.max(1,sentences))} 词（描述特征，不是 CEFR 等级）</small>
 <button className="secondary-button" onClick={()=>{if(hidden)setHint(true);setHidden(!hidden);}}>{hidden?'重新查看原文（计为提示）':'遮住原文，练习复述'}</button>
 {!hidden?<p className="selected-quote" style={{whiteSpace:'pre-wrap'}}>{active.text}</p>:null}<small>来源：{active.source_url}<br/>许可：{active.license} · 版本 {active.version}</small></article>
 <div className="panel stack"><label>主旨、原文证据与新语境表达<textarea maxLength={12000} rows={5} value={answer} onChange={e=>setAnswer(e.target.value)}/></label><button className="primary-button" disabled={busy||!answer.trim()} onClick={save}>保存阅读产出</button></div></>}
 {!items.length&&!adding?<p className="content-note">保存有权使用的文章，离线阅读和复述。</p>:null}
 {message?<p role="status" className="hook-box">{message}</p>:null}</section>;
}
