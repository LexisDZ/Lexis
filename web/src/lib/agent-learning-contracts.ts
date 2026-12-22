import type { LearningQueue } from './types';
export const PEDAGOGY_VERSION='sla-plan-v2';
export const LEARNING_POLICY=[
 'Retrieval and spacing: include all due activities; due reviews precede new activities. Do not change their dates or objective evidence.',
 'Use supplied roots/affixes/families as tentative connections only with their provenance. Never invent an etymology. Unverified hints must be labelled tentative.',
 'Link a small number of words through one meaningful topic or a personal scenario, then interleave different contexts and retrieval directions.',
 'New words: you decide which ones to meet today. Prefer usefulness for the goal and topic, then more common words (lower frequency_rank), then a small set that fits one situation. A word with "built_from" fits best after or beside its base word. Within reviews, put fragile items (long overdue, low stability) early and keep related words apart, but leave items with "seen_today" to the end of the reviews: their answer was shown minutes ago.',
 'Avoid massed introduction of many new near-synonyms or confusable forms. Semantic similarity alone is not a reason to put all words together.',
 'Move from supported comprehension to retrieval, brief feedback, reconstruction and transfer. Personal memory hooks scaffold learning, not proof of mastery.',
 'Use learner goal, self-reported level, interests, hint dependence, recent incorrect attempts and actual prior retrieval; never infer mastery from introduction.',
 'Explain each ordering choice in concise Chinese. This is a research-informed heuristic, not a scientifically validated optimum.'
];
export interface QueuePlan { order:Array<{id:string;reason:string;connection:string}>; summary:string; }
export function queueItemId(item:LearningQueue['items'][number]):string{return item.card.word+':'+item.task_type;}
/** A word not met before, as opposed to a new task type of a known one. */
export function isNewWord(item:LearningQueue['items'][number]):boolean{return item.status==='new'&&item.task_type==='meaning_to_form';}
export function parseQueuePlan(raw:string,queue:LearningQueue):QueuePlan {
 const value=JSON.parse(cleanJson(raw));
 const expected=new Map([...queue.items,...(queue.new_candidates??[])].map(x=>[queueItemId(x),x]));
 // Which new words to meet is the planner's choice; everything else in the round is fixed.
 const fixed=queue.items.filter(x=>!isNewWord(x)).map(queueItemId);
 if(!value||!Array.isArray(value.order)||value.order.length!==queue.items.length||typeof value.summary!=='string'||!value.summary.trim()||value.summary.length>600)throw Error('规划未覆盖完整队列。');
 const seen=new Set<string>();let newSeen=false;
 for(const item of value.order){
  if(!item||typeof item.id!=='string'||!expected.has(item.id)||seen.has(item.id)||typeof item.reason!=='string'||!item.reason.trim()||item.reason.length>400||typeof item.connection!=='string'||item.connection.length>400)throw Error('规划活动或理由无效。');
  if(expected.get(item.id)!.status==='new')newSeen=true;else if(newSeen)throw Error('不能把到期复习放在新词之后。');
  seen.add(item.id);
 }
 if(fixed.some(id=>!seen.has(id)))throw Error('规划遗漏了到期复习。');
 return value;
}
export function cleanJson(raw:string){return raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');}
export interface GeneratedReading {
 title:string;paragraphs:string[];target_words:string[];questions:Array<{question:string;answer:string;evidence_quote:string}>;
 retell_task:string;transfer_task:string;difficulty_note:string;
}
export function parseGeneratedReading(raw:string,targets:string[],maxWords:number):GeneratedReading {
 const r=JSON.parse(cleanJson(raw));
 const textField=(v:unknown,n:number)=>typeof v==='string'&&!!v.trim()&&v.length<=n;
 if(!r||!textField(r.title,120)||!Array.isArray(r.paragraphs)||r.paragraphs.length<2||r.paragraphs.length>6||r.paragraphs.some((p:unknown)=>!textField(p,3000)))throw Error('文章结构不符。');
 const text=r.paragraphs.join('\n\n'),count=(text.match(/[a-z]+/gi)??[]).length;
 if(count<60||count>maxWords+80)throw Error('文章长度超出范围。');
 if(!Array.isArray(r.target_words)||r.target_words.length!==targets.length||new Set(r.target_words).size!==targets.length||r.target_words.some((w:string)=>!targets.includes(w)||!new RegExp('(^|[^a-z])'+w+'([^a-z]|$)','i').test(text)))throw Error('文章未自然包含指定目标词。');
 if(!Array.isArray(r.questions)||r.questions.length<2||r.questions.length>4||r.questions.some((q:Record<string,unknown>)=>!q||!textField(q.question,500)||!textField(q.answer,800)||!textField(q.evidence_quote,800)||!text.includes(q.evidence_quote)))throw Error('理解题缺少原文依据。');
 if(!textField(r.retell_task,600)||!textField(r.transfer_task,600)||!textField(r.difficulty_note,600))throw Error('文章缺少产出任务或难度说明。');
 return r;
}
export interface ReadingExplanation { translation:string; explanation:string; usage:string; uncertainty:string; practice:string; quote:string; }
export function parseReadingExplanation(raw:string,selected:string):ReadingExplanation{
 const r=JSON.parse(cleanJson(raw));
 if(!r||r.quote!==selected||['translation','explanation','usage','uncertainty','practice'].some(key=>typeof r[key]!=='string'||!r[key].trim()||r[key].length>2500))throw Error('解释没有对应所选文字。');return r;
}
