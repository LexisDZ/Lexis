import { runAgent } from './model-connection';
import { readLocalState, localTransaction } from './local-store';
import { getLearningHub, saveTutor } from './learning-hub';
import { emptyExtension } from './learning-extension';
import { LEARNING_POLICY,PEDAGOGY_VERSION,parseQueuePlan,queueItemId,parseGeneratedReading,parseReadingExplanation } from './agent-learning-contracts';
import type { LearningQueue } from './types';
export async function planVocabulary(queue:LearningQueue):Promise<LearningQueue>{
 const state=await readLocalState(),epoch=state.restoreEpoch??'';
 const input=JSON.stringify({
  task:'Order every supplied activity exactly once; return {"summary":"Chinese rationale","order":[{"id":"exact supplied id","reason":"Chinese explanation","connection":"brief connection or uncertainty"}]}.',
  policy:LEARNING_POLICY,
  state_version:{epoch,reviews:queue.items.map(item=>[queueItemId(item),item.expected_reviews])},
  learner:state.extension?.profile??emptyExtension().profile,
  activities:queue.items.map(item=>({id:queueItemId(item),status:item.status,word:item.card.word,skill:item.task_type,meaning:item.card.meaning_zh.slice(0,180),roots:item.card.roots.slice(0,3),family:item.card.family.slice(0,4),topics:item.card.topics.slice(0,3),hook:state.extension?.hooks[item.card.word]?.slice(0,160)??item.card.memory_hooks[0]?.slice(0,160),provenance:item.card.provenance,previous:state.attempts.filter(a=>a.target_id==='word:'+queueItemId(item)).slice(-2).map(a=>({correctness:a.correctness,hints:a.hints_used,phase:a.phase}))}))
 });
 if(input.length>12000)throw Error('本轮材料过多，请缩短练习时长后重新规划。');
 let result;
 try {result=await runAgent('vocabulary_planner',input,raw=>{try{parseQueuePlan(raw,queue);return true;}catch{return false;}});}
 catch(error){const cached=state.extension?.tutor?.slice().reverse().find(t=>t.agent==='vocabulary_planner'&&t.input===input&&t.prompt_version===PEDAGOGY_VERSION);if(!cached)throw error;parseQueuePlan(cached.output,queue);result={text:cached.output,modelId:cached.model_id,modelName:'已保存的 Agent 规划（当前网络不可用）',usedFallback:false};}
 const plan=parseQueuePlan(result.text,queue),fresh=await readLocalState();
 if((fresh.restoreEpoch??'')!==epoch||queue.items.some(item=>(fresh.progress['word:'+queueItemId(item)]?.reviews??0)!==item.expected_reviews))throw Error('学习进度已变化，请刷新队列再规划。');
 const map=new Map(queue.items.map(item=>[queueItemId(item),item]));
 await saveTutor({agent:'vocabulary_planner',input,output:result.text,model_id:result.modelId,prompt_version:PEDAGOGY_VERSION});
 return {...queue,session_id:crypto.randomUUID(),items:plan.order.map(item=>({...map.get(item.id)!,reason:item.reason,relation_to_previous:item.connection})),learning_objective:plan.summary,next_trigger:'Agent 已编排 · '+result.modelName+(result.usedFallback?'（已回退主模型）':'')};
}
export async function generateReading(topic:string,length:number){
 if(!topic.trim()||topic.length>200||![120,200,300].includes(length))throw Error('请填写主题并选择文章长度。');
 const hub=await getLearningHub(),state=await readLocalState();
 const candidates=[...new Set([...hub.attempts.slice(-20).reverse().map(a=>a.word),...hub.words.map(w=>w.word)])];
 const targets=candidates.filter(word=>hub.words.some(w=>w.word===word)).slice(0,3);
 const input=JSON.stringify({task:'Write an original fictional everyday story or dialogue in English, not factual reporting, suitable for the learner. Return JSON only.',topic,target_length:length,learner:hub.extension.profile,targets:targets.map(word=>({word,meaning:hub.words.find(w=>w.word===word)?.meaning_zh})),policy:LEARNING_POLICY,
 reading_rules:['Meaning first: coherent interesting message, not a word-list disguised as prose.','Use common surrounding vocabulary, modest sentence length and natural recycling of the 3 targets. Do not force unrelated roots or synonyms together.','Provide 2-4 comprehension questions with exact supporting quotes. Include retelling and a different personal-context transfer task.','Self-reported level and the small known-word sample are incomplete. Do not claim a measured CEFR or 98% coverage.'],
 contract:{title:'Title',paragraphs:['paragraph one','paragraph two'],target_words:targets,questions:[{question:'question',answer:'answer',evidence_quote:'exact quote'}],retell_task:'English task',transfer_task:'English task',difficulty_note:'Chinese difficulty choices and uncertainty'}});
 const result=await runAgent('reading_author',input,raw=>{try{parseGeneratedReading(raw,targets,length);return true;}catch{return false;}});
 const reading=parseGeneratedReading(result.text,targets,length);
 return localTransaction(true,current=>{
  if((current.restoreEpoch??'')!==(state.restoreEpoch??''))throw Error('数据已恢复，请重新生成文章。');
  const e=current.extension??emptyExtension(),id=crypto.randomUUID();
  const material={id,title:reading.title,text:reading.paragraphs.join('\n\n'),source_url:'urn:lexis:reading:'+id,license:'AI 原创候选材料，使用受服务条款约束',version:'reading-json-v1',created_at:new Date().toISOString(),generation:{model_id:result.modelId,model:result.model??result.modelId,prompt_version:'reading-json-v1',topic,targets,questions:reading.questions,retell_task:reading.retell_task,transfer_task:reading.transfer_task,difficulty_note:reading.difficulty_note}};
  e.readings??=[];e.readings.unshift(material);current.extension=e;return material;
 });
}
export async function explainInReading(selected:string,sentence:string,kind:'word'|'sentence'){
 if(!selected.trim()||selected.length>1500||!sentence.includes(selected)||sentence.length>4000)throw Error('请从当前文章中选择文字。');
 const input=JSON.stringify({task:'Explain the selected '+kind+' in this English reading context. Return concise Chinese with one English example.',selected,context:sentence,contract:{quote:selected,translation:'Chinese translation in context',explanation:kind==='word'?'meaning and grammatical role in this context':'sentence structure and relationships',usage:'collocation or reusable pattern with example',uncertainty:'ambiguity or limits; no invented etymology',practice:'one short retrieval or personal transfer task'}});
 const result=await runAgent(kind==='word'?'vocabulary_hint':'reading_tutor',input,raw=>{try{parseReadingExplanation(raw,selected);return true;}catch{return false;}});
 const value=parseReadingExplanation(result.text,selected);
 await saveTutor({agent:kind==='word'?'vocabulary_hint':'reading_tutor',input,output:result.text,model_id:result.modelId,prompt_version:'reading-explain-v1'});
 return {value,model:result.modelName,fallback:result.usedFallback};
}
