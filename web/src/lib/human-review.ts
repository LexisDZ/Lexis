import {localTransaction} from './local-store';
import {emptyExtension} from './learning-extension';
export interface HumanRubric { task:number;clarity:number;accuracy:number;note:string; }
export function saveHumanReview(eventId:string,rubric:HumanRubric){
 if((['task','clarity','accuracy'] as const).some(key=>!Number.isInteger(rubric[key])||rubric[key]<0||rubric[key]>3)||!rubric.note.trim()||rubric.note.length>1000)throw Error('请填写0–3评分与核对依据。');
 return localTransaction(true,state=>{const e=state.extension??emptyExtension(),event=e.events.find(x=>x.id===eventId);if(!event)throw Error('原始产出不存在。');
 const review={id:crypto.randomUUID(),agent:'human_review',input:JSON.stringify({event_id:event.id,activity:event.activity,prompt:event.prompt.slice(0,4000),response:event.response.slice(0,6000)}),output:JSON.stringify(rubric),model_id:'human',created_at:new Date().toISOString(),prompt_version:'human-rubric-v1',quality:'candidate' as const};e.tutor??=[];e.tutor.push(review);state.extension=e;return review;});
}
