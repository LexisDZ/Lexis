'use client';
import {useState,useRef} from 'react';
import {saveHumanReview} from '@/lib/human-review';
export function HumanReview({eventId}:{eventId:string}){
 const [rubric,setRubric]=useState({task:1,clarity:1,accuracy:1,note:''}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const lock=useRef(false);
 return <details className="fold"><summary>人工核对这次产出</summary><div className="stack"><p>可由你或老师按同一量表核对。评分另存，保留原回答和自评；不自动修改掌握状态。</p>{(['task','clarity','accuracy'] as const).map((key,i)=><label key={key}>{['任务完成','清楚可理解','形式与用词'][i]}<select value={rubric[key]} onChange={e=>setRubric({...rubric,[key]:Number(e.target.value)})}>{[0,1,2,3].map(n=><option value={n} key={n}>{n} · {['尚未做到','需要较多帮助','基本做到','独立做到'][n]}</option>)}</select></label>)}<label>评分依据与建议<textarea maxLength={1000} value={rubric.note} onChange={e=>setRubric({...rubric,note:e.target.value})}/></label><button className="secondary-button" disabled={busy||!rubric.note.trim()} onClick={async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{await saveHumanReview(eventId,rubric);setMessage('人工核对已独立保存。');}catch(e){setMessage(e instanceof Error?e.message:'未保存');}finally{lock.current=false;setBusy(false);}}}>保存人工核对</button>{message?<p role="status">{message}</p>:null}</div></details>;
}
