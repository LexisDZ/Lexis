import { runAgent } from './model-connection';
import { readLocalState, localTransaction } from './local-store';
import { getLearningHub, saveTutor } from './learning-hub';
import { emptyExtension, type CatalogEntry } from './learning-extension';
import { LEARNING_POLICY,PEDAGOGY_VERSION,isNewWord,parseQueuePlan,queueItemId,parseGeneratedReading,parseReadingExplanation } from './agent-learning-contracts';
import type { LearningQueue } from './types';
export interface WordPlan { picks:LearningQueue['items']; summary:string; model:string; fallback:boolean; }
/**
 * Asks the planner which of the offered new words to meet today. Reviews are not its
 * business: their order is decided on the device and makes little difference, while
 * waiting for a model costs practice time. Null when there is nothing to choose from.
 */
export async function planVocabulary(queue:LearningQueue):Promise<WordPlan|null>{
 const places=queue.items.filter(isNewWord);let offered=queue.new_candidates??[];
 if(!places.length||!offered.length)return null;
 const state=await readLocalState(),epoch=state.restoreEpoch??'';
 const describe=(item:LearningQueue['items'][number])=>{
  const card=item.card as CatalogEntry,built=card.reviewed_by==='agent'?card.roots[0]:undefined;
  return {id:queueItemId(item),word:card.word,meaning:card.meaning_zh.slice(0,60),topics:card.topics.slice(0,3),frequency_rank:card.frequency_rank||card.generation?.screening?.rank||null,...(built?{built_from:built}:{}),chosen_because:card.generation?.reason.slice(0,80)};
 };
 // Fewer alternatives rather than no plan when the material is long.
 let input='';
 for(;;offered=offered.slice(0,-4)){
  input=JSON.stringify({
   task:'Choose exactly '+places.length+' items from "new_words" for the learner to meet today. Return {"summary":"Chinese rationale","order":[{"id":"exact supplied id","reason":"Chinese explanation","connection":"brief connection or uncertainty"}]}.',
   policy:LEARNING_POLICY,state_version:{epoch},learner:state.extension?.profile??emptyExtension().profile,
   reviewed_today:queue.items.filter(item=>!isNewWord(item)).slice(0,40).map(item=>item.card.word),
   new_words:[...places,...offered].map(describe)
  });
  if(input.length<=12000||!offered.length)break;
 }
 if(input.length>12000)throw Error('备选新词的材料过多。');
 const round={...queue,new_candidates:offered};
 let result;
 try {result=await runAgent('vocabulary_planner',input,raw=>{try{parseQueuePlan(raw,round);return true;}catch{return false;}});}
 catch(error){const cached=state.extension?.tutor?.slice().reverse().find(t=>t.agent==='vocabulary_planner'&&t.input===input&&t.prompt_version===PEDAGOGY_VERSION);if(!cached)throw error;parseQueuePlan(cached.output,round);result={text:cached.output,modelId:cached.model_id,modelName:'已保存的选词结果（当前网络不可用）',usedFallback:false};}
 const plan=parseQueuePlan(result.text,round);
 if(((await readLocalState()).restoreEpoch??'')!==epoch)throw Error('词库或学习数据已变化。');
 await saveTutor({agent:'vocabulary_planner',input,output:result.text,model_id:result.modelId,prompt_version:PEDAGOGY_VERSION});
 const map=new Map([...places,...offered].map(item=>[queueItemId(item),item]));
 return {picks:plan.order.map(item=>({...map.get(item.id)!,reason:item.reason,relation_to_previous:item.connection})),summary:plan.summary,model:result.modelName,fallback:result.usedFallback};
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
export const TRANSLATE_VERSION='translate-v1';
const hasChinese=(text:string)=>/[\u3400-\u9fff]/.test(text)&&text.length<=4000;
/** A translation already saved on this device, so a sentence read once stays readable offline. */
export async function savedTranslation(sentence:string){
 const state=await readLocalState();
 const hit=state.extension?.tutor?.slice().reverse().find(t=>t.agent==='translation'&&t.prompt_version===TRANSLATE_VERSION&&t.input===sentence&&!t.flagged&&hasChinese(t.output));
 return hit?{text:hit.output,model:'已保存的翻译',fallback:false,saved:true}:null;
}
/** Sends only the sentence to the translation agent. The result is a candidate and changes no learning state. */
export async function translateSentence(sentence:string){
 const input=sentence.trim();
 if(!input||input.length>1500)throw Error('请选择不超过 1500 字的句子。');
 const cached=await savedTranslation(input);if(cached)return cached;
 const result=await runAgent('translation',input,hasChinese);
 try{await saveTutor({agent:'translation',input,output:result.text,model_id:result.modelId,prompt_version:TRANSLATE_VERSION});}catch{}
 return {text:result.text,model:result.modelName,fallback:result.usedFallback,saved:false};
}
