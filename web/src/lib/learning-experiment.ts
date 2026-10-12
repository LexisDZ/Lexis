import {localTransaction,readLocalState} from './local-store';
import {emptyExtension,type TutorRecord} from './learning-extension';
import {WORDS,localDate} from './local-content';
export interface ExperimentPlan {id:string;question:string;created_at:string;due:string;assignments:Array<{word:string;meaning:string;example:string;condition:'retrieve'|'study'}>;stop_rule:string;}
function records(state:Awaited<ReturnType<typeof readLocalState>>){return state.extension?.tutor??[];}
function parsePlan(record:TutorRecord):ExperimentPlan{
 const p=JSON.parse(record.output);
 if(!p||p.id!==record.id||!Array.isArray(p.assignments)||p.assignments.length!==6||new Set(p.assignments.map((x:{word:string})=>x.word)).size!==6||p.assignments.some((x:{word:string;meaning:string;example:string;condition:string})=>typeof x.word!=='string'||typeof x.meaning!=='string'||typeof x.example!=='string'||!['retrieve','study'].includes(x.condition))||typeof p.due!=='string'||!Number.isFinite(Date.parse(p.created_at)))throw Error('学习比较计划无效。');
 return p;
}
export async function getExperiment(){
 const state=await readLocalState(),log=records(state),record=log.slice().reverse().find(x=>x.prompt_version==='experiment-plan-v1');
 if(!record)return null;
 const plan=parsePlan(record);
 const trials=log.filter(x=>x.prompt_version==='experiment-trial-v1').map(x=>JSON.parse(x.output)).filter(x=>x.plan_id===plan.id);
 return {plan,trials};
}
export function startExperiment(consent:boolean){
 if(!consent)throw Error('请先确认这是个人探索性比较。');
 return localTransaction(true,state=>{
  const e=state.extension??emptyExtension(),log=records(state);
  const previous=log.slice().reverse().find(x=>x.prompt_version==='experiment-plan-v1');
  if(previous){const p=parsePlan(previous),completed=log.filter(x=>x.prompt_version==='experiment-trial-v1').map(x=>JSON.parse(x.output)).filter(x=>x.plan_id===p.id&&x.phase==='delayed');if(new Set(completed.map(x=>x.word)).size<6)throw Error('请先完成当前比较的次日测量。');}
  const pool=WORDS.filter(x=>!state.progress['word:'+x.word+':meaning_to_form']).slice(0,60);
  if(pool.length<6)throw Error('需要至少6个尚未建立词形进度的可练习词。');
  for(let i=pool.length-1;i>0;i--){const n=new Uint32Array(1);crypto.getRandomValues(n);const j=n[0]%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
  const due=new Date();due.setDate(due.getDate()+1);const id=crypto.randomUUID();
  const plan:ExperimentPlan={id,question:'先回忆后反馈与先学习参考，次日无提示词形回忆有何不同？',created_at:new Date().toISOString(),due:localDate(due),assignments:pool.slice(0,6).map((x,i)=>({word:x.word,meaning:x.meaning_zh,example:x.example,condition:i%2?'study':'retrieve'})),stop_rule:'固定6词，各条件3词；每词一次训练和一次次日无提示测量，完成6次测量后停止，不按中途结果提前停止。'};
  e.tutor??=[];e.tutor.push({id,agent:'research_protocol',input:JSON.stringify({consent:true}),output:JSON.stringify(plan),model_id:'human',created_at:plan.created_at,prompt_version:'experiment-plan-v1',quality:'candidate'});state.extension=e;return plan;
 });
}
export function recordExperimentTrial(planId:string,word:string,phase:'training'|'delayed',response:string){
 if(!['training','delayed'].includes(phase)||typeof response!=='string'||response.length>500)throw Error('测量输入无效。');
 return localTransaction(true,state=>{
  const e=state.extension??emptyExtension(),record=records(state).find(x=>x.id===planId&&x.prompt_version==='experiment-plan-v1');if(!record)throw Error('比较计划不存在。');
  const plan=parsePlan(record),assignment=plan.assignments.find(x=>x.word===word);if(!assignment)throw Error('比较目标无效。');
  const trials=records(state).filter(x=>x.prompt_version==='experiment-trial-v1').map(x=>JSON.parse(x.output)).filter(x=>x.plan_id===planId);
  if(trials.some(x=>x.word===word&&x.phase===phase))throw Error('本次步骤已经保存。');
  if(phase==='delayed'&&(localDate()<plan.due||!trials.some(x=>x.word===word&&x.phase==='training')))throw Error('请完成训练并等待次日复测。');
  const result={plan_id:planId,word,phase,response,condition:assignment.condition,correctness:phase==='delayed'?(response.trim().toLowerCase()===word?'correct':'incorrect'):'unknown',measured_at:new Date().toISOString()};
  e.tutor??=[];e.tutor.push({id:crypto.randomUUID(),agent:'research_trial',input:assignment.meaning,output:JSON.stringify(result),model_id:'human',created_at:result.measured_at,prompt_version:'experiment-trial-v1',quality:'candidate'});state.extension=e;return result;
 });
}
