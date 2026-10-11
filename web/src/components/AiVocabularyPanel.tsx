'use client';
import { useRef,useState } from 'react';
import { runAgent } from '@/lib/model-connection';
import { readLocalState } from '@/lib/local-store';
import { vocabularyPrompt,parseGeneratedWords,generatedCatalog,saveGeneratedCatalog,type VocabularyRequest } from '@/lib/ai-vocabulary';
import type { CatalogEntry,LearnerProfile } from '@/lib/learning-extension';
export function AiVocabularyPanel({profile,onSaved}:{profile:LearnerProfile;onSaved:()=>Promise<void>}){
 const [request,setRequest]=useState<VocabularyRequest>({goal:profile.goal||'日常交流',topic:profile.interests||'日常生活',level:profile.level||'未诊断',count:6});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[pending,setPending]=useState<{entries:CatalogEntry[];epoch:string}|null>(null);
 const lock=useRef(false),saved=useRef(false);
 async function save(batch:{entries:CatalogEntry[];epoch:string}){
  const result=await saveGeneratedCatalog(batch.entries,batch.epoch);saved.current=true;setPending(null);
  setMessage('已存入词库 '+result.added+' 个 AI 候选词'+(result.duplicates?'，跳过 '+result.duplicates+' 个已有词':'')+'。核对后即可加入学习。');
  await onSaved();
 }
 async function generate(){
  if(lock.current)return;lock.current=true;setBusy(true);setMessage('');saved.current=false;
  try{
   const state=await readLocalState();
   const exclude=[...new Set([...state.batches.flatMap(x=>x.words),...(state.extension?.catalog.map(x=>x.word)??[])])];
   const prompt=vocabularyPrompt(request,exclude);
   const result=await runAgent('content_compiler',prompt,text=>{try{parseGeneratedWords(text,request.count);return true;}catch{return false;}});
   const entries=generatedCatalog(parseGeneratedWords(result.text,request.count),request,{modelId:result.modelId,model:result.model??result.modelId,apiFormat:result.apiFormat??'未记录'});
   const batch={entries,epoch:state.restoreEpoch??''};setPending(batch);await save(batch);
  }catch(e){setMessage(saved.current?'词条已保存，但列表未刷新；重新打开词书即可查看。':e instanceof Error?e.message:'生成失败，请检查模型设置。');}
  finally{lock.current=false;setBusy(false);}
 }
 return <details className="fold ai-vocabulary" open><summary>AI 生成要背的单词</summary><div className="stack">
 <p>按目标生成一小批词，自动保存到本机待核对词库。使用“练习材料”Agent 的模型，默认主模型。</p>
 <label>学习目标<input maxLength={200} value={request.goal} disabled={busy} onChange={e=>setRequest({...request,goal:e.target.value})}/></label>
 <label>本批主题<input maxLength={200} value={request.topic} disabled={busy} onChange={e=>setRequest({...request,topic:e.target.value})}/></label>
 <label>当前程度<input maxLength={200} value={request.level} disabled={busy} onChange={e=>setRequest({...request,level:e.target.value})}/></label>
 <label>生成数量<select aria-label="生成数量" value={request.count} disabled={busy} onChange={e=>setRequest({...request,count:Number(e.target.value)})}>{[3,6,9,12].map(n=><option key={n} value={n}>{n} 个</option>)}</select></label>
 <small>点击后发送上述目标、主题和最近最多 400 个已有词用于去重。AI 释义与例句需要核对，不会虚构词典出处或词频。</small>
 <button className="primary-button" disabled={busy||!!pending||!request.goal.trim()||!request.topic.trim()||!request.level.trim()} onClick={generate}>{busy?'正在生成并保存…':'生成单词并存入词库'}</button>
 {pending?<div className="stack"><p>结果尚未存入词库；重试保存不会再次调用模型。</p><button className="secondary-button" disabled={busy} onClick={async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{await save(pending);}catch(e){setMessage(e instanceof Error?e.message:'保存失败');}finally{lock.current=false;setBusy(false);}}}>重试保存生成词</button><button className="text-button" disabled={busy} onClick={()=>setPending(null)}>放弃这批结果</button></div>:null}
 {message?<p role="status">{message}</p>:null}</div></details>;
}
