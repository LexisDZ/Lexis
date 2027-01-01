import { runAgent } from './model-connection';
import { readLocalState, localTransaction } from './local-store';
import { getLearningHub, saveTutor } from './learning-hub';
import { emptyExtension, type CatalogEntry } from './learning-extension';
import { focusWords,memoryField } from './learner-memory';
import { LEARNING_POLICY,PEDAGOGY_VERSION,isNewWord,parseQueuePlan,queueItemId,parseGeneratedReading,parseReadingExplanation,parseSentenceBreakdown } from './agent-learning-contracts';
import { complaints,inspectArticle,reachOf,roughness } from './article-check';
import { loadDictionary } from './lookup';
import { rankBand, saidKnown } from './word-screening';
import type { LearningQueue } from './types';
export interface WordPlan { picks:LearningQueue['items']; summary:string; model:string; fallback:boolean; }
/**
 * Asks the planner which of the offered new words to meet today. Reviews are not its
 * business: their order is decided on the device and makes little difference, while
 * waiting for a model costs practice time. `theme` is one the learner already chose for
 * today. Null when there is nothing to choose from.
 */
export async function planVocabulary(queue:LearningQueue,theme=''):Promise<WordPlan|null>{
 // What the learner asked for stays; only the other places are open.
 const places=queue.items.filter(item=>isNewWord(item)&&!item.asked);let offered=(queue.new_candidates??[]).filter(item=>!item.asked);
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
   task:'Choose exactly '+places.length+' items from "new_words" for the learner to meet today, in the order to meet them: words that belong in one situation'+(theme?', the one named by todays_theme':'')+'. An article and a talk are built from them afterwards. Return {"summary":"Chinese rationale","order":[{"id":"exact supplied id","reason":"Chinese explanation","connection":"brief connection or uncertainty"}]}.',
   policy:LEARNING_POLICY,state_version:{epoch},learner:state.extension?.profile??emptyExtension().profile,...memoryField(state.extension?.memory),
   ...(theme?{todays_theme:theme}:{}),reviewed_today:queue.items.filter(item=>!isNewWord(item)).slice(0,40).map(item=>item.card.word),
   new_words:[...places,...offered].map(describe)
  });
  if(input.length<=12000||!offered.length)break;
 }
 if(input.length>12000)throw Error('备选新词的材料过多。');
 const round={...queue,items:places,new_candidates:offered};
 let result;
 try {result=await runAgent('vocabulary_planner',input,raw=>{try{parseQueuePlan(raw,round);return true;}catch{return false;}});}
 catch(error){const cached=state.extension?.tutor?.slice().reverse().find(t=>t.agent==='vocabulary_planner'&&t.input===input&&t.prompt_version===PEDAGOGY_VERSION);if(!cached)throw error;parseQueuePlan(cached.output,round);result={text:cached.output,modelId:cached.model_id,modelName:'已保存的选词结果（当前网络不可用）',usedFallback:false};}
 const plan=parseQueuePlan(result.text,round);
 if(((await readLocalState()).restoreEpoch??'')!==epoch)throw Error('词库或学习数据已变化。');
 await saveTutor({agent:'vocabulary_planner',input,output:result.text,model_id:result.modelId,prompt_version:PEDAGOGY_VERSION});
 const map=new Map([...places,...offered].map(item=>[queueItemId(item),item]));
 return {picks:plan.order.map(item=>({...map.get(item.id)!,reason:item.reason,relation_to_previous:item.connection})),summary:plan.summary,model:result.modelName,fallback:result.usedFallback};
}
/** `wanted` are words of today's lesson; without them the latest and the weak ones are used. */
export const LENGTHS=[120,200,300,400];
export type ReadingStep='write'|'check'|'rewrite';
export async function generateReading(topic:string,length:number,wanted:string[]=[],onStep:(step:ReadingStep)=>void=()=>{}){
 if(!topic.trim()||topic.length>200||!LENGTHS.includes(length))throw Error('请填写主题并选择文章长度。');
 const hub=await getLearningHub(),state=await readLocalState();
 // Two words the reviews named, those written about least first, and one learnt lately; without a memory, the latest three.
 const memory=hub.extension.memory,written=new Map<string,number>();
 for(const reading of hub.extension.readings??[])for(const word of reading.generation?.targets??[])written.set(word,(written.get(word)??0)+1);
 const weak=focusWords(memory,['context']).filter(word=>hub.words.some(w=>w.word===word)).sort((a,b)=>(written.get(a)??0)-(written.get(b)??0)).slice(0,2);
 const pool=new Set(state.batches.flatMap(batch=>batch.words)),candidates=[...new Set([...wanted.slice(0,3),...weak,...hub.attempts.slice(-20).reverse().map(a=>a.word),...hub.words.map(w=>w.word).filter(word=>!pool.size||pool.has(word))])];
 const targets=candidates.filter(word=>hub.words.some(w=>w.word===word)).slice(0,wanted.length?4:3);
 const input=JSON.stringify({task:'Write an original fictional everyday story or dialogue in English, not factual reporting, suitable for the learner. Return JSON only.',topic,target_length:length,learner:hub.extension.profile,...memoryField(memory),targets:targets.map(word=>({word,meaning:hub.words.find(w=>w.word===word)?.meaning_zh})),policy:LEARNING_POLICY,
 reading_rules:['Meaning first: coherent interesting message, not a word-list disguised as prose.','Use common surrounding vocabulary, modest sentence length and natural recycling of the 3 targets. Do not force unrelated roots or synonyms together.','If learner_memory is supplied, write for it: use its words among the targets in two clearly different sentences each, let a grammar weakness appear several times in its correct form, and make the transfer task practise one of them. Never mention a weakness in the text.','Provide 2-4 comprehension questions with exact supporting quotes, each with one right answer and two wrong ones of about the same length that a careful reader can rule out. Include retelling and a different personal-context transfer task.','Self-reported level and the small known-word sample are incomplete. Do not claim a measured CEFR or 98% coverage.'],
 contract:{title:'Title',paragraphs:['paragraph one','paragraph two'],target_words:targets,questions:[{question:'question',answer:'right answer',wrong:['wrong answer','wrong answer'],evidence_quote:'exact quote'}],retell_task:'English task',transfer_task:'English task',difficulty_note:'Chinese difficulty choices and uncertainty'}});
 const valid=(raw:string)=>{try{parseGeneratedReading(raw,targets,length,true);return true;}catch{return false;}};
 onStep('write');
 let result=await runAgent('reading_author',input,valid,60000),reading=parseGeneratedReading(result.text,targets,length,true);
 // The device reads it first. One rewrite at most, and the better of the two is kept.
 onStep('check');
 const dictionary=await loadDictionary(),checked=hub.extension.placement?.words,reach=reachOf(rankBand(hub.extension.profile.level,state.attempts,dictionary,checked,saidKnown(hub.extension)),checked);
 const met=new Set([...hub.words.map(w=>w.word),...Object.keys(hub.extension.known??{})]),inspect=(draft:typeof reading)=>inspectArticle(draft.paragraphs.join('\n'),{dictionary,reach,met,targets});
 let fit=inspect(reading),rewritten=false;
 if(!fit.ok){
  onStep('rewrite');
  try{
   const again=await runAgent('reading_author',JSON.stringify({task:'Rewrite this article for the same learner. Keep the story and the JSON contract; fix every problem listed. Return the whole article as JSON.',problems:complaints(fit,reach),targets,target_length:length,article:{title:reading.title,paragraphs:reading.paragraphs,target_words:targets,questions:reading.questions,retell_task:reading.retell_task,transfer_task:reading.transfer_task,difficulty_note:reading.difficulty_note}}),valid,60000);
   const next=parseGeneratedReading(again.text,targets,length,true),nextFit=inspect(next);
   if(roughness(nextFit,reach)<roughness(fit,reach)){reading=next;fit=nextFit;result=again;rewritten=true;}
  }catch{ /* The first version is still an article. */ }
 }
 const used=targets.filter(word=>!fit.missing.includes(word));
 if(!used.length)throw Error('这篇文章没有用上你在背的词，请再试一次。');
 return localTransaction(true,current=>{
  if((current.restoreEpoch??'')!==(state.restoreEpoch??''))throw Error('数据已恢复，请重新生成文章。');
  const e=current.extension??emptyExtension(),id=crypto.randomUUID();
  const material={id,title:reading.title,text:reading.paragraphs.join('\n\n'),source_url:'urn:lexis:reading:'+id,license:'AI 原创候选材料，使用受服务条款约束',version:'reading-json-v1',created_at:new Date().toISOString(),generation:{model_id:result.modelId,model:result.model??result.modelId,prompt_version:'reading-json-v1',topic,targets:used,questions:reading.questions,retell_task:reading.retell_task,transfer_task:reading.transfer_task,difficulty_note:reading.difficulty_note,check:{hard:fit.hard.slice(0,20),share:Number(fit.share.toFixed(3)),rewritten}}};
  e.readings??=[];e.readings.unshift(material);current.extension=e;return material;
 });
}
/** One word in its sentence. */
export async function explainInReading(selected:string,sentence:string){
 if(!selected.trim()||selected.length>1500||!sentence.includes(selected)||sentence.length>4000)throw Error('请从当前文章中选择文字。');
 const input=JSON.stringify({task:'Explain the selected word in this English reading context. Return concise Chinese with one English example. If learner_memory is supplied and one of its weaknesses applies here, help with it.',...memoryField((await readLocalState()).extension?.memory),selected,context:sentence,contract:{quote:selected,translation:'Chinese translation in context',explanation:'meaning and grammatical role in this context',usage:'collocation or reusable pattern with example',uncertainty:'ambiguity or limits; no invented etymology',practice:'one short retrieval or personal transfer task'}});
 const result=await runAgent('vocabulary_hint',input,raw=>{try{parseReadingExplanation(raw,selected);return true;}catch{return false;}});
 const value=parseReadingExplanation(result.text,selected);
 await saveTutor({agent:'vocabulary_hint',input,output:result.text,model_id:result.modelId,prompt_version:'reading-explain-v1'});
 return {value,model:result.modelName,fallback:result.usedFallback};
}
export const BREAKDOWN_VERSION='sentence-breakdown-v1';
/** A breakdown already on this device, so a hard sentence can be read again offline. */
export async function savedBreakdown(sentence:string){
 for(const record of ((await readLocalState()).extension?.tutor??[]).slice().reverse()){
  if(record.prompt_version!==BREAKDOWN_VERSION||record.flagged)continue;
  try{if(JSON.parse(record.input).sentence===sentence.trim())return {value:parseSentenceBreakdown(record.output,sentence),model:'本机已保存的拆解',fallback:false};}catch{}
 }
 return null;
}
/** For a sentence whose words are known but whose meaning is not: the main clause, then each chunk and what it does, then the whole. */
export async function breakDownSentence(sentence:string){
 const text=sentence.trim();
 if(!text||text.length>1500)throw Error('请选择不超过 1500 字的句子。');
 const cached=await savedBreakdown(text);if(cached)return cached;
 const input=JSON.stringify({task:'The learner knows most words of this English sentence but cannot see how they fit together. Break it up so that a Chinese reader understands it. Return JSON only.',...memoryField((await readLocalState()).extension?.memory),sentence:text,
  rules:['core: the shortest main clause, using only words of the sentence in their original order.','parts: cut the WHOLE sentence, in order, into chunks that are read together, a phrase or clause of about 2 to 10 words. Copy every chunk exactly and leave no word out.','role: in plain Chinese, what the chunk does and to which words, for example 说的是谁, 做了什么, 补充说明前面的 learners, 原因, 条件. If you use a grammar term, say what it means here.','whole: two or three Chinese sentences that start from the core, add the chunks one by one and end with the natural meaning.','tricky: the one place where readers go wrong, such as what it, that or which refers to, what a phrase belongs to, inversion or left-out words. Empty string if there is none. Say 可能 when the sentence allows two readings.','If learner_memory is supplied and one of its weaknesses applies here, help with it.'],
  contract:{core:{text:'main clause',zh:'中文'},parts:[{text:'exact chunk',role:'这一块的作用',zh:'这一块的意思'}],whole:'连起来怎么理解',tricky:'容易看错的地方，没有就留空'}});
 const result=await runAgent('reading_tutor',input,raw=>{try{parseSentenceBreakdown(raw,text);return true;}catch{return false;}});
 const value=parseSentenceBreakdown(result.text,text);
 try{await saveTutor({agent:'reading_tutor',input,output:result.text,model_id:result.modelId,prompt_version:BREAKDOWN_VERSION});}catch{}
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
