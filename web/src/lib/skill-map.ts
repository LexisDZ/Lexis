import type { AttemptRecord } from './types';
import type { PracticeEvent } from './learning-extension';
export function buildSkillMap(attempts:AttemptRecord[],events:PracticeEvent[]){
 const skills=[['meaning_to_form','词形召回'],['form_to_meaning','词义召回'],['collocation','搭配表达'],['listening','听写'],['reading','阅读理解与复述'],['writing','写作与迁移'],['speaking','跟读与口语记录']] as const;
 return skills.map(([id,label])=>{
  const a=attempts.filter(x=>x.task_type===id||(id==='reading'&&x.task_type==='reading_retelling'));
  const p=events.filter(x=>x.activity===id||(id==='meaning_to_form'&&x.activity==='delayed'));
  const retrieval=a.filter(x=>x.phase!=='reconstruction'&&x.phase!=='study'&&!!x.response);
  const objective=!(id==='collocation'||id==='reading'||id==='writing'||id==='speaking');
  const measured=objective?[...retrieval,...p].filter(x=>['correct','incorrect'].includes(x.correctness)&&('hints_used'in x?x.hints_used:x.hints)===0):[];
  const correct=measured.filter(x=>x.correctness==='correct').length;
  const delayed=p.filter(x=>x.activity==='delayed'&&x.hints===0);
  return {id,label,attempts:a.length+p.length,measured:measured.length,correct,delayed:delayed.length,assisted:[...a,...p].filter(x=>('hints_used'in x?x.hints_used:x.hints)>0).length,reconstruction:a.filter(x=>x.phase==='reconstruction').length,
   status:a.length+p.length===0?'尚无记录':!objective?'已有产出，质量待核对':!measured.length?'已有练习，缺少无提示测量':correct<measured.length?'有需修复目标':delayed.length?'已有延迟证据，继续换语境检验':'即时校验通过，等待延迟复测'};
 });
}
