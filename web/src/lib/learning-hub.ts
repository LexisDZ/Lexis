import { localTransaction, readLocalState } from './local-store';
import { emptyExtension, validateExtension, type LearnerProfile, type CatalogEntry, type PracticeEvent, type ReadingMaterial, type TutorRecord } from './learning-extension';
import { WORDS, activateCatalog, cleanAnswer, getWord, localDate, scoreResponse } from './local-content';
import { checkSpelling } from './spelling';

export async function getLearningHub() {
 const state=await readLocalState(); return { extension: structuredClone(state.extension ?? emptyExtension()), attempts:state.attempts, words:structuredClone(WORDS), progress:state.progress };
}
export function saveProfile(profile: LearnerProfile) { return localTransaction(true,state=>{ const extension=state.extension??emptyExtension(); extension.profile=structuredClone(profile);validateExtension(extension);state.extension=extension; }); }
export function savePersonalHook(word:string,text:string) { return localTransaction(true,state=>{const e=state.extension??emptyExtension();e.hooks[word]=text.trim();validateExtension(e);state.extension=e;}); }
export function saveReading(draft:Omit<ReadingMaterial,'id'|'created_at'>){return localTransaction(true,state=>{const e=state.extension??emptyExtension();const material={...draft,id:crypto.randomUUID(),created_at:new Date().toISOString()};e.readings??=[];e.readings.push(material);validateExtension(e);state.extension=e;return material;});}
export function saveTutor(draft:Omit<TutorRecord,'id'|'created_at'|'quality'>){return localTransaction(true,state=>{const e=state.extension??emptyExtension();const item={...draft,id:crypto.randomUUID(),created_at:new Date().toISOString(),quality:'candidate' as const};e.tutor??=[];e.tutor.push(item);validateExtension(e);state.extension=e;return item;});}
export function flagTutor(id:string){return localTransaction(true,state=>{const record=state.extension?.tutor?.find(x=>x.id===id);if(!record)throw Error('反馈不存在。');record.flagged=true;});}
export function reviseCatalog(word:string,expectedVersion:string,draft:{meaning_zh:string;example:string;collocations:string;memory_hooks:string;reference:string;note:string}){
 return localTransaction(true,state=>{
  const e=state.extension??emptyExtension(),card=e.catalog.find(x=>x.word===word);
  if(!card||card.content_version!==expectedVersion)throw Error('词条已变化，请重新打开后编辑。');
  if(!draft.note.trim()||draft.note.length>500||draft.reference.length>2000)throw Error('请填写有效修订理由。');
  if(draft.reference){const url=new URL(draft.reference);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('参考链接无效。');}
  const before=JSON.stringify(card);card.meaning_zh=draft.meaning_zh.trim();card.example=draft.example.trim();card.collocations=draft.collocations.split('\n').map(x=>x.trim()).filter(Boolean);card.memory_hooks=draft.memory_hooks.split('\n').map(x=>x.trim()).filter(Boolean);card.content_version='revision:'+crypto.randomUUID();delete card.reviewed_by;
  validateExtension(e);e.tutor??=[];e.tutor.push({id:crypto.randomUUID(),agent:'content_review',input:before,output:JSON.stringify({after:card,reference:draft.reference,note:draft.note}),model_id:'human',created_at:new Date().toISOString(),prompt_version:'content-review-v1',quality:'candidate'});
  state.extension=e;state.restoreEpoch=(state.restoreEpoch??'').split('#')[0]+'#'+crypto.randomUUID();activateCatalog(e.catalog);
 });
}
export function importCatalog(input:string):Promise<number> {
 if(new TextEncoder().encode(input).length>10*1024*1024)throw Error('词库文件不能超过 10 MiB。');
 const raw=JSON.parse(input);
 if(raw.format!=='lexis.content-pack.v1'||!Array.isArray(raw.words)||!raw.words.length)throw Error('请选择 lexis.content-pack.v1 词库。');
 const incoming:CatalogEntry[]=raw.words.map((card:Partial<CatalogEntry>)=>({
  word:card.word,meaning_zh:card.meaning_zh,example:card.example??'',phonetic:card.phonetic??'',cefr:card.cefr??'未标注',ielts_band:0,frequency_rank:card.frequency_rank??0,
  roots:card.roots??[],family:card.family??[],collocations:card.collocations??[],memory_hooks:card.memory_hooks??[],topics:card.topics??[],prerequisites:card.prerequisites??[],
  source_url:card.source_url??raw.source_url,license:card.license??raw.license,content_version:card.content_version??raw.version,reviewed:false,quality_status:'candidate',...(card.generation?{generation:card.generation}:{})
 }));
 const test=emptyExtension();test.catalog=incoming;validateExtension(test);
 return localTransaction(true,state=>{
  const e=state.extension??emptyExtension();const existing=new Set([...WORDS.map(x=>x.word),...e.catalog.map(x=>x.word)]);
  const fresh=incoming.filter(x=>!existing.has(x.word)); e.catalog.push(...fresh);validateExtension(e);state.extension=e;return fresh.length;
 });
}
export function approveWord(word:string) { return localTransaction(true,state=>{ const e=state.extension??emptyExtension(); const card=e.catalog.find(x=>x.word===word);if(!card)throw Error('词条不存在。');card.reviewed=true;card.quality_status='reviewed';state.extension=e;activateCatalog(e.catalog);if(!state.batches.some(batch=>batch.words.includes(word)))state.batches.push({id:crypto.randomUUID(),created_at:new Date().toISOString(),theme:card.topics[0]??'personal',target_size:1,trigger_reason:'用户核对后加入学习',words:[word],exhausted:false});}); }
export async function savePractice(event:Omit<PracticeEvent,'id'|'created_at'|'scoring_version'>):Promise<PracticeEvent> {
 // Same rule as in practice for what counts as the word; one wrong letter stays wrong, because this is a measurement.
 const respelled=event.activity==='delayed'&&await checkSpelling(event.target,cleanAnswer(event.response))==='same';
 return localTransaction(true,state=>{
  const e=state.extension??emptyExtension(); const saved:PracticeEvent={...event,id:crypto.randomUUID(),created_at:new Date().toISOString(),scoring_version:'practice-v1'};
  if (['listening','diagnostic'].includes(saved.activity)) {
    if (!WORDS.some(x=>x.word===saved.target)) throw Error('目标词不存在。');
    saved.correctness=saved.response.trim().toLowerCase()===saved.target.toLowerCase()?'correct':'incorrect';
  } else if (saved.activity!=='delayed') saved.correctness='unknown';
  if(saved.activity==='delayed') {
   const source=state.attempts.find(x=>x.id===saved.source_attempt && x.word===saved.target && x.task_type==='meaning_to_form' && !!x.response);
   if(!source||![1,7,30].includes(saved.delay_days??0))throw Error('复测来源无效。');
   const due=new Date(source.created_at);due.setDate(due.getDate()+saved.delay_days!);
   if(localDate(due)>localDate())throw Error('这次复测尚未到期。');
   if(e.events.some(x=>x.activity==='delayed'&&x.target===saved.target&&x.delay_days===saved.delay_days))throw Error('该阶段复测已保存。');
   saved.correctness=respelled||scoreResponse(getWord(saved.target),'meaning_to_form',saved.response)==='correct'?'correct':'incorrect';
  }
  e.events.push(saved);validateExtension(e);state.extension=e;return saved;
 });
}
export async function delayedTasks() {
 const hub=await getLearningHub();const first=new Map<string,typeof hub.attempts[number]>();
 for(const a of hub.attempts)if(a.task_type==='meaning_to_form'&&a.response&&!a.hints_used&&a.phase!=='reconstruction'&&!first.has(a.word))first.set(a.word,a);
 // Any review or check today showed the word, so a check now would measure minutes, not days. It waits for tomorrow.
 const today=localDate(),seenToday=new Set([...hub.attempts.map(a=>[a.created_at,a.word]),...hub.extension.events.filter(e=>e.activity==='delayed').map(e=>[e.created_at,e.target])].filter(([at])=>localDate(new Date(at))===today).map(([,word])=>word));
 return [...first.values()].flatMap(source=>[1,7,30].map(days=>{
  const due=new Date(source.created_at);due.setDate(due.getDate()+days);
  return {word:source.word,source:source.id,days,due:localDate(due),ready:localDate(due)<=today&&!seenToday.has(source.word),done:hub.extension.events.some(e=>e.activity==='delayed'&&e.target===source.word&&e.delay_days===days)};
 })).filter(x=>!x.done).sort((a,b)=>a.due.localeCompare(b.due));
}
export async function exportResearch():Promise<string> {
 const hub=await getLearningHub();if(!hub.extension.profile.researchConsent)throw Error('先在学习计划中同意导出匿名指标。');
 return JSON.stringify({format:'lexis.research-metrics.v1',created_at:new Date().toISOString(),events:hub.extension.events.map(({activity,strand,correctness,hints,duration_ms,delay_days,rubric})=>({activity,strand,correctness,hints,duration_ms,delay_days,rubric}))},null,2);
}
/** A word met while reading enters the library as an unreviewed candidate, carrying the dictionary's source and licence. */
export function addLookupWord(card:{word:string;phonetic:string;meaning_zh:string},source:{source_url:string;license:string;version:string}):Promise<number>{
 return importCatalog(JSON.stringify({format:'lexis.content-pack.v1',...source,words:[{word:card.word,phonetic:card.phonetic,meaning_zh:card.meaning_zh.slice(0,500)}]}));
}
