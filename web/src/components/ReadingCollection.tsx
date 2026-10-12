'use client';
import { useEffect, useRef, useState } from 'react';
import { getLearningHub, saveReading, savePractice } from '@/lib/learning-hub';
import type { ReadingMaterial } from '@/lib/learning-extension';
import { generateReading } from '@/lib/learning-agents';
import { InteractiveReading } from './InteractiveReading';
import { readingFeatures } from '@/lib/reading-features';
import {useActiveClock} from './useActiveClock';
export function ReadingCollection() {
 const [items,setItems]=useState<ReadingMaterial[]>([]),[active,setActive]=useState<ReadingMaterial|null>(null);
 const [adding,setAdding]=useState(false),[hidden,setHidden]=useState(false),[hint,setHint]=useState(false);
 const [draft,setDraft]=useState({title:'',text:'',source_url:'',license:'',version:'1'});
 const [answer,setAnswer]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),started=useRef(Date.now());
 const [known,setKnown]=useState<string[]>([]),[familiarity,setFamiliarity]=useState('一般熟悉');
 const activeClock=useActiveClock(active?.id??'reading-list');
 const [topic,setTopic]=useState('日常生活与旅行'),[length,setLength]=useState(200),[answers,setAnswers]=useState<Record<number,string>>({}),[showAnswers,setShowAnswers]=useState(false);
 async function generate(){if(lock.current)return;lock.current=true;setBusy(true);setMessage('');try{const article=await generateReading(topic,length);await load();setActive(article);setAnswer('');setHidden(false);setHint(false);setAnswers({});setShowAnswers(false);started.current=Date.now();setMessage('AI 文章和配套任务已保存，可离线继续阅读。');}catch(e){setMessage(e instanceof Error?e.message:'生成失败');}finally{lock.current=false;setBusy(false);}}
 async function load(){const h=await getLearningHub();setItems(h.extension.readings??[]);setKnown(h.attempts.filter(a=>a.correctness==='correct'&&a.hints_used===0&&a.phase!=='reconstruction'&&a.task_type==='meaning_to_form').map(a=>a.word));}
 useEffect(()=>{load().catch(()=>setMessage('资料读取失败'));},[]);
 async function add(event:React.FormEvent){event.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);try{await saveReading(draft);await load();setAdding(false);setMessage('文章已保存');}catch(e){setMessage(e instanceof Error?e.message:'保存失败');}finally{lock.current=false;setBusy(false);}}
 async function save(){if(lock.current||!active||!answer.trim())return;lock.current=true;setBusy(true);try{await savePractice({activity:'reading',strand:'input',target:active.id,prompt:'读完 '+active.title+' 后写主旨、原文证据及新语境表达。',response:(Object.entries(answers).map(([i,text])=>'Q'+(Number(i)+1)+': '+text).join('\n')+'\n'+answer).slice(0,12000),correctness:'unknown',hints:hint?1:0,duration_ms:activeClock.elapsed(),note:'来源 '+active.source_url+' · '+active.version+' · 主题熟悉度：'+familiarity});setMessage('阅读产出已保存');}catch{setMessage('保存失败，请重试');}finally{lock.current=false;setBusy(false);}}
 const count=active?.text.match(/[a-z]+/gi)?.length??0;
 const sentences=active?.text.match(/[^.!?]+[.!?]?/g)?.length??1;
 const features=readingFeatures(active?.text??'',known);
 return <section className="stack"><div className="section-head"><h2>AI 阅读与我的材料</h2><button className="text-button" onClick={()=>setAdding(!adding)}>{adding?'取消':'＋ 添加文章'}</button></div>
 {!active?<div className="panel stack"><h3>围绕正在学的词，读一篇新文章</h3><label>文章主题<input maxLength={200} value={topic} disabled={busy} onChange={e=>setTopic(e.target.value)}/></label><label>目标篇幅<select aria-label="文章篇幅" value={length} disabled={busy} onChange={e=>setLength(Number(e.target.value))}>{[120,200,300].map(n=><option key={n} value={n}>{n} 词左右</option>)}</select></label><p>阅读创作 Agent 使用学习目标、自评程度、兴趣和近期目标词，生成原创候选文章、理解题与迁移任务。需要联网。</p><button className="primary-button" disabled={busy||!topic.trim()} onClick={generate}>{busy?'正在创作并保存…':'AI 生成阅读文章'}</button></div>:null}
 {adding?<form className="panel stack" onSubmit={add}>
 <label>标题<input required maxLength={200} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <label>有权使用的英文正文<textarea required maxLength={50000} rows={6} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
 <label>来源链接<input required type="url" value={draft.source_url} onChange={e=>setDraft({...draft,source_url:e.target.value})}/></label>
 <label>许可或使用依据<input required maxLength={500} value={draft.license} onChange={e=>setDraft({...draft,license:e.target.value})}/></label>
 <button className="primary-button" disabled={busy}>保存阅读材料</button></form>:null}
 {!active?items.map(item=><button className="reading-preview" key={item.id} onClick={()=>{setActive(item);setAnswer('');setHidden(false);setHint(false);setAnswers({});setShowAnswers(false);started.current=Date.now();}}>{item.title}</button>):<>
 <button className="text-button" onClick={()=>setActive(null)}>← 返回材料列表</button><article className="reader-card stack"><h2>{active.title}</h2><small>{count} 词 · 平均句长 {Math.round(count/Math.max(1,sentences))} 词（描述特征，不是 CEFR 等级）</small>
 <details className="fold"><summary>阅读负荷与主题</summary><div className="stack"><p>{features.unique} 个不同词形 · {features.connectors} 处常见连接词 · 本机已测词形覆盖 {features.evidencedCoverage}%</p><small>覆盖仅按本机无提示词形证据精确匹配，不是你的真实词汇量；连接词数不等于从句数，也不用于认证CEFR。</small><label>这个主题你熟悉吗？<select value={familiarity} onChange={e=>setFamiliarity(e.target.value)}>{['不太熟悉','一般熟悉','很熟悉'].map(x=><option key={x}>{x}</option>)}</select></label></div></details><button className="secondary-button" onClick={()=>{if(hidden)setHint(true);setHidden(!hidden);}}>{hidden?'重新查看原文（计为提示）':'遮住原文，练习复述'}</button>
 {!hidden?<InteractiveReading text={active.text} onExplain={()=>setHint(true)}/>:null}<small>{active.generation?'AI 原创候选 · '+active.generation.model:'来源：'+active.source_url}<br/>许可：{active.license} · 版本 {active.version}</small></article>
 {active.generation?<div className="panel stack"><h3>理解与迁移</h3><small>{active.generation.difficulty_note}</small>{active.generation.questions.map((q,i)=><label key={i}>{q.question}<textarea maxLength={1000} value={answers[i]??''} onChange={e=>setAnswers({...answers,[i]:e.target.value})}/>{showAnswers?<span className="hook-box">参考：{q.answer}<br/>原文依据：{q.evidence_quote}</span>:null}</label>)}<button className="secondary-button" onClick={()=>{setShowAnswers(true);setHint(true);}}>对照参考与原文依据</button><p>复述：{active.generation.retell_task}</p><p>迁移：{active.generation.transfer_task}</p></div>:null}<div className="panel stack"><label>主旨、原文证据与新语境表达<textarea maxLength={12000} rows={5} value={answer} onChange={e=>setAnswer(e.target.value)}/></label><button className="primary-button" disabled={busy||!answer.trim()} onClick={save}>保存阅读产出</button></div></>}
 {!items.length&&!adding?<p className="content-note">保存有权使用的文章，离线阅读和复述。</p>:null}
 {message?<p role="status" className="hook-box">{message}</p>:null}</section>;
}
