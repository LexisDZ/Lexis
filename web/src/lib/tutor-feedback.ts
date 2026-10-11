export interface TutorFeedback { feedback:string; evidence_quote:string; uncertainty:string; next_task:string; }
export function parseTutorFeedback(raw:string,input:string):TutorFeedback {
 const text=raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 const value=JSON.parse(text);
 if(!value||['feedback','evidence_quote','uncertainty','next_task'].some(key=>typeof value[key]!=='string'||!value[key].trim()||value[key].length>4000)||!input.includes(value.evidence_quote))throw Error('反馈引用不属于当前输入。');
 return value;
}
