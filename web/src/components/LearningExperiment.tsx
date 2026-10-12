'use client';
import {useEffect,useRef,useState} from 'react';
import {getExperiment,startExperiment,recordExperimentTrial} from '@/lib/learning-experiment';
import {localDate} from '@/lib/local-content';
export function LearningExperiment(){
 const [data,setData]=useState<Awaited<ReturnType<typeof getExperiment>>>(null),[consent,setConsent]=useState(false),[answer,setAnswer]=useState(''),[message,setMessage]=useState(''),[feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false);
 async function refresh(){setData(await getExperiment());}
 useEffect(()=>{refresh().catch(()=>setMessage('比较记录无法读取。'));},[]);
 const training=data?.plan.assignments.find(x=>!data.trials.some(t=>t.word===x.word&&t.phase==='training'));
 const delayed=data?.plan.assignments.find(x=>!data.trials.some(t=>t.word===x.word&&t.phase==='delayed'));
 const current=training??(data&&data.plan.due<=localDate()?delayed:undefined),phase=training?'training':'delayed';
 async function run(fn:()=>Promise<unknown>){if(lock.current)return;lock.current=true;setBusy(true);setMessage('');try{await fn();await refresh();}catch(e){setMessage(e instanceof Error?e.message:'未保存');}finally{lock.current=false;setBusy(false);}}
 return <details className="fold"><summary>个人学习比较：先回忆还是先看答案？</summary><div className="stack"><p>探索性小样本工具，不证明因果效果。自动分配6个尚未建立词形进度的词，每组3词，固定次日测量；额外复习、词难度和干扰均可能影响结果。</p>
 {!data||!delayed?<><label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>我理解此比较的局限，并同意在本机记录计划与回答</label><button className="secondary-button" disabled={busy||!consent} onClick={()=>run(async()=>{await startExperiment(consent);setFeedback('');})}>建立并固定比较计划</button></>:null}
 {data?<><p>{data.plan.stop_rule}</p><p>次日测量日期：{data.plan.due}</p>{feedback?<div className="hook-box">{feedback}<button className="text-button" onClick={()=>setFeedback('')}>继续</button></div>:current?<div className="stack"><strong>{phase==='training'?(current.condition==='study'?'先看参考，再自己表达':'先尝试回忆'):'次日无提示复测'}</strong><p>{current.meaning}</p>{phase==='training'&&current.condition==='study'?<p>{current.word} · {current.example}</p>:null}<label>你的回答（不记得可留空）<textarea maxLength={500} value={answer} onChange={e=>setAnswer(e.target.value)}/></label><button className="secondary-button" disabled={busy} onClick={()=>run(async()=>{await recordExperimentTrial(data.plan.id,current.word,phase,answer);setAnswer('');setFeedback(phase==='training'?'参考：'+current.word+' · '+current.example:'这次无提示回答已保存，完成全部测量后查看结果。');})}>保存这一步</button></div>:delayed?<p>训练已完成，请等到次日再测量；期间尽量不要额外复习这6个词。</p>:<div className="hook-box"><h3>本次比较已完成</h3>{(['retrieve','study'] as const).map(condition=>{const trials=data.trials.filter(x=>x.phase==='delayed'&&x.condition===condition);return <p key={condition}>{condition==='retrieve'?'先回忆':'先看参考'}：{trials.filter(x=>x.correctness==='correct').length} / {trials.length}</p>;})}<small>仅描述这6词这一次的结果，不能据此宣布某种方法对所有人更有效。</small></div>}</>:null}
 {message?<p role="status">{message}</p>:null}</div></details>;
}
