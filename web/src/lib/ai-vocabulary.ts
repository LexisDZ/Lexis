import { emptyExtension, validateExtension, type CatalogEntry } from './learning-extension';
import { localTransaction } from './local-store';
import { WORDS } from './local-content';
export const VOCABULARY_PROMPT_VERSION='vocabulary-json-v1';
export interface VocabularyRequest { goal:string; topic:string; level:string; count:number; }
export interface GeneratedWord { word:string; meaning_zh:string; example:string; collocations:string[]; memory_hook:string; reason:string; }
export function validateVocabularyRequest(request:VocabularyRequest):void {
 for(const key of ['goal','topic','level'] as const)if(typeof request[key]!=='string'||!request[key].trim()||request[key].length>200)throw Error('请填写不超过 200 字的目标、主题和程度。');
 if(!Number.isInteger(request.count)||request.count<3||request.count>12)throw Error('每次生成 3–12 个单词。');
}
export function vocabularyPrompt(request:VocabularyRequest,exclude:string[]):string{
 validateVocabularyRequest(request);
 return JSON.stringify({
 task:'Select useful English words for this learner. Generate candidate Chinese meanings, natural English examples, collocations and a memorable concrete scenario. Never invent etymology.',
 learner:{goal:request.goal,topic:request.topic,self_reported_level:request.level},count:request.count,exclude:exclude.slice(-400),
 output_contract:{words:[{word:'lowercase English lemma',meaning_zh:'简短中文释义',example:'An original sentence containing the exact lemma.',collocations:['a phrase containing the exact lemma'],memory_hook:'具体场景联想，不虚构词源',reason:'与学习目标相关的选词理由'}]},
 rules:['Return only JSON with exactly count distinct words.','Do not invent dictionary citations, URLs, frequency, CEFR or licensing claims.','Do not repeat excluded words. Keep each field concise.']
 });
}
export function parseGeneratedWords(raw:string,count:number):GeneratedWord[]{
 const text=raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
 const value=JSON.parse(text);
 if(!value||!Array.isArray(value.words)||value.words.length!==count)throw Error('生成词数或格式不符。');
 const seen=new Set<string>();
 return value.words.map((item:Record<string,unknown>)=>{
  if(!item||typeof item.word!=='string')throw Error('单词无效。');
  const word=item.word.trim().toLowerCase();
  if(!/^[a-z]{2,30}(?:[-'][a-z]+)*$/.test(word)||seen.has(word))throw Error('重复或无效单词。');
  const field=(key:string,max:number)=>{const v=item[key];if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('词条缺少 '+key);return v.trim();};
  const example=field('example',500),contains=(s:string)=>new RegExp('(^|[^a-z])'+word+'([^a-z]|$)','i').test(s);
  if(!contains(example)||!Array.isArray(item.collocations)||item.collocations.length<1||item.collocations.length>4||item.collocations.some(x=>typeof x!=='string'||x.length>150||!contains(x)))throw Error('例句或搭配未包含目标词。');
  seen.add(word);return {word,meaning_zh:field('meaning_zh',300),example,collocations:item.collocations as string[],memory_hook:field('memory_hook',500),reason:field('reason',300)};
 });
}
export function generatedCatalog(words:GeneratedWord[],request:VocabularyRequest,model:{modelId:string;model:string;apiFormat:string}):CatalogEntry[]{
 validateVocabularyRequest(request);
 const clean=parseGeneratedWords(JSON.stringify({words}),request.count),batch=crypto.randomUUID(),created=new Date().toISOString();
 const entries:CatalogEntry[]=clean.map(x=>({
  word:x.word,meaning_zh:x.meaning_zh,example:x.example,phonetic:'',cefr:'未标注',ielts_band:0,frequency_rank:0,
  roots:[],family:[],collocations:x.collocations,memory_hooks:[x.memory_hook],topics:[request.topic],prerequisites:[],
  source_url:'urn:lexis:ai:'+batch,license:'AI 生成；使用受所配置服务条款约束，未作许可保证',content_version:VOCABULARY_PROMPT_VERSION,reviewed:false,quality_status:'candidate',
  generation:{batch_id:batch,model_id:model.modelId,model:model.model,api_format:model.apiFormat,created_at:created,prompt_version:VOCABULARY_PROMPT_VERSION,goal:request.goal,topic:request.topic,level:request.level,reason:x.reason}
 }));
 const test=emptyExtension();test.catalog=entries;validateExtension(test);return entries;
}
export function saveGeneratedCatalog(entries:CatalogEntry[],expectedEpoch:string):Promise<{added:number;duplicates:number}>{
 const copy=structuredClone(entries),test=emptyExtension();test.catalog=copy;validateExtension(test);
 if(copy.some(x=>!x.generation||x.reviewed))throw Error('只能保存待核对的 AI 候选词。');
 return localTransaction(true,state=>{
  if((state.restoreEpoch??'')!==expectedEpoch)throw Error('数据已恢复或合并，请重新生成。');
  const extension=state.extension??emptyExtension(),existing=new Set([...WORDS.map(x=>x.word),...extension.catalog.map(x=>x.word)]);
  const fresh=copy.filter(x=>!existing.has(x.word));extension.catalog.unshift(...fresh);validateExtension(extension);state.extension=extension;
  return {added:fresh.length,duplicates:copy.length-fresh.length};
 });
}
