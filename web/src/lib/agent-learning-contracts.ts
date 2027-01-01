import type { LearningQueue } from './types';
export const PEDAGOGY_VERSION='sla-plan-v4';
export const LEARNING_POLICY=[
 'Reviews are already chosen and ordered on the device by how overdue they are. You choose the new words only. Never change dates or objective evidence.',
 'Use supplied roots/affixes/families as tentative connections only with their provenance. Never invent an etymology. Unverified hints must be labelled tentative.',
 'Link a small number of words through one meaningful topic or a personal scenario.',
 'New words: prefer usefulness for the goal and topic, then more common words (lower frequency_rank), then a small set that fits one situation. A word with "built_from" fits best when its base word is known or chosen beside it.',
 'Avoid massed introduction of many new near-synonyms or confusable forms. Semantic similarity alone is not a reason to put all words together.',
 'Move from supported comprehension to retrieval, brief feedback, reconstruction and transfer. Personal memory hooks scaffold learning, not proof of mastery.',
 'Use learner goal, self-reported level, interests, hint dependence, recent incorrect attempts and actual prior retrieval; never infer mastery from introduction.',
 'learner_memory, when supplied, lists weaknesses found in earlier reviews of this learner and words they showed up in. Let it shape what you choose or write and in which order: prefer what gives natural practice on one of them, spread it out instead of massing it, and never drop something useful because of it.',
 'Explain each choice in concise Chinese. This is a research-informed heuristic, not a scientifically validated optimum.'
];
export interface QueuePlan { order:Array<{id:string;reason:string;connection:string}>; summary:string; }
export function queueItemId(item:LearningQueue['items'][number]):string{return item.card.word+':'+item.task_type;}
/** A word not met before, as opposed to a new task type of a known one. */
export function isNewWord(item:LearningQueue['items'][number]):boolean{return item.status==='new'&&item.task_type==='meaning_to_form';}
/** The planner's choice of new words: exactly as many as the round has places for, all from the offered list. */
export function parseQueuePlan(raw:string,queue:LearningQueue):QueuePlan {
 const value=JSON.parse(cleanJson(raw));
 const offered=new Set([...queue.items.filter(isNewWord),...(queue.new_candidates??[])].map(queueItemId));
 if(!value||!Array.isArray(value.order)||value.order.length!==queue.items.filter(isNewWord).length||typeof value.summary!=='string'||!value.summary.trim()||value.summary.length>600)throw Error('选词数量或说明不符。');
 const seen=new Set<string>();
 for(const item of value.order){
  if(!item||typeof item.id!=='string'||!offered.has(item.id)||seen.has(item.id)||typeof item.reason!=='string'||!item.reason.trim()||item.reason.length>400||typeof item.connection!=='string'||item.connection.length>400)throw Error('所选新词或理由无效。');
  seen.add(item.id);
 }
 return value;
}
export function cleanJson(raw:string){return raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');}
export interface GeneratedReading {
 title:string;paragraphs:string[];target_words:string[];questions:Array<{question:string;answer:string;evidence_quote:string;wrong?:string[]}>;
 retell_task:string;transfer_task:string;difficulty_note:string;
}
/** With `draft`, a target word may be missing: the article check reports it and the author gets another go. */
export function parseGeneratedReading(raw:string,targets:string[],maxWords:number,draft=false):GeneratedReading {
 const r=JSON.parse(cleanJson(raw));
 const textField=(v:unknown,n:number)=>typeof v==='string'&&!!v.trim()&&v.length<=n;
 if(!r||!textField(r.title,120)||!Array.isArray(r.paragraphs)||r.paragraphs.length<2||r.paragraphs.length>6||r.paragraphs.some((p:unknown)=>!textField(p,3000)))throw Error('文章结构不符。');
 const text=r.paragraphs.join('\n\n'),count=(text.match(/[a-z]+/gi)??[]).length;
 if(count<60||count>maxWords+80)throw Error('文章长度超出范围。');
 if(!draft&&(!Array.isArray(r.target_words)||r.target_words.length!==targets.length||new Set(r.target_words).size!==targets.length||r.target_words.some((w:string)=>!targets.includes(w)||!new RegExp('(^|[^a-z])'+w+'([^a-z]|$)','i').test(text))))throw Error('文章未自然包含指定目标词。');
 if(!Array.isArray(r.questions)||r.questions.length<2||r.questions.length>4||r.questions.some((q:Record<string,unknown>)=>!q||!textField(q.question,500)||!textField(q.answer,800)||!textField(q.evidence_quote,800)||!text.includes(q.evidence_quote)))throw Error('理解题缺少原文依据。');
 // Choices are a convenience: a question whose wrong answers are unusable is asked without them.
 for(const q of r.questions){const wrong=Array.isArray(q.wrong)?[...new Set(q.wrong.filter((x:unknown)=>textField(x,300)&&x!==q.answer))].slice(0,3):[];if(wrong.length>=2)q.wrong=wrong;else delete q.wrong;}
 if(!textField(r.retell_task,600)||!textField(r.transfer_task,600)||!textField(r.difficulty_note,600))throw Error('文章缺少产出任务或难度说明。');
 return r;
}
export interface SentenceParse {
 /** The main clause alone, in the sentence's own words. */
 core:{text:string;zh:string};
 /** The whole sentence cut into chunks that are read together, in order. `role` says in plain words what each one does. */
 parts:Array<{text:string;role:string;zh:string}>;
 /** How the chunks add up to the meaning. */
 whole:string;
 /** Where readers go wrong; empty when nothing stands out. */
 tricky:string;
}
const tokensOf=(text:string)=>(text.toLowerCase().replace(/\u2019/g,"'").match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g)??[]) as string[];
/** How many words of `part` stand in `whole` in the same order, or -1 when one does not. */
function wordsInOrder(part:string[],whole:string[]):number{let at=0;for(const word of part){at=whole.indexOf(word,at)+1;if(!at)return -1;}return part.length;}
/** Accepts a breakdown only when it is one of this sentence: every chunk copied from it, in order, with next to nothing left out. */
export function parseSentenceBreakdown(raw:string,sentence:string):SentenceParse {
 const r=JSON.parse(cleanJson(raw)),words=tokensOf(sentence);
 const chinese=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length<=n&&/[\u3400-\u9fff]/.test(v);
 if(!r||!r.core||typeof r.core.text!=='string'||!chinese(r.core.zh,300)||!tokensOf(r.core.text).length||wordsInOrder(tokensOf(r.core.text),words)<0)throw Error('主干不是这句话里的内容。');
 if(!Array.isArray(r.parts)||!r.parts.length||r.parts.length>16||r.parts.some((p:Record<string,unknown>|null)=>!p||typeof p.text!=='string'||!tokensOf(p.text).length||!chinese(p.role,60)||!chinese(p.zh,300)))throw Error('句子没有拆完整。');
 const flat=(text:string)=>' '+tokensOf(text).join(' ')+' ',copied=r.parts.every((p:{text:string})=>flat(sentence).includes(flat(p.text)));
 if(!copied||wordsInOrder(r.parts.flatMap((p:{text:string})=>tokensOf(p.text)),words)<words.length*0.9)throw Error('拆出的内容和原句对不上。');
 if(!chinese(r.whole,800)||(r.tricky!==undefined&&r.tricky!==''&&!chinese(r.tricky,500)))throw Error('缺少整句的意思。');
 return {core:{text:r.core.text.trim(),zh:r.core.zh.trim()},parts:r.parts.map((p:{text:string;role:string;zh:string})=>({text:p.text.trim(),role:p.role.trim(),zh:p.zh.trim()})),whole:r.whole.trim(),tricky:(r.tricky??'').trim()};
}
export interface ReadingExplanation { translation:string; explanation:string; usage:string; uncertainty:string; practice:string; quote:string; }
export function parseReadingExplanation(raw:string,selected:string):ReadingExplanation{
 const r=JSON.parse(cleanJson(raw));
 if(!r||r.quote!==selected||['translation','explanation','usage','uncertainty','practice'].some(key=>typeof r[key]!=='string'||!r[key].trim()||r[key].length>2500))throw Error('解释没有对应所选文字。');return r;
}
