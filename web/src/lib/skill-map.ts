import type { AttemptRecord } from './types';
import type { PracticeEvent } from './learning-extension';
export function buildSkillMap(attempts:AttemptRecord[],events:PracticeEvent[]){
 const skills=[['meaning_to_form','写英文'],['form_to_meaning','想意思'],['collocation','造句'],['listening','听写'],['reading','阅读'],['writing','写作'],['speaking','跟读']] as const;
 return skills.map(([id,label])=>{
  const a=attempts.filter(x=>x.task_type===id||(id==='reading'&&x.task_type==='reading_retelling'));
  const p=events.filter(x=>x.activity===id||(id==='meaning_to_form'&&x.activity==='delayed'));
  const retrieval=a.filter(x=>x.phase!=='reconstruction'&&x.phase!=='study'&&!!x.response);
  const objective=!(id==='collocation'||id==='reading'||id==='writing'||id==='speaking');
  const measured=objective?[...retrieval,...p].filter(x=>['correct','incorrect'].includes(x.correctness)&&('hints_used'in x?x.hints_used:x.hints)===0):[];
  const correct=measured.filter(x=>x.correctness==='correct').length;
  const delayed=p.filter(x=>x.activity==='delayed'&&x.hints===0);
  return {id,label,attempts:a.length+p.length,measured:measured.length,correct,delayed:delayed.length,assisted:[...a,...p].filter(x=>('hints_used'in x?x.hints_used:x.hints)>0).length,reconstruction:a.filter(x=>x.phase==='reconstruction').length,
   status:a.length+p.length===0?'还没练过':!objective?'练过，好坏没有自动评分':!measured.length?'练过，都看了提示':correct<measured.length?'有没记住的':delayed.length?'过几天也记得':'当时都对，等隔天抽查'};
 });
}
