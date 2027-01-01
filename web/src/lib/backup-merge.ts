import { readLocalState, validateState, localTransaction, MAX_BACKUP_BYTES, type LocalState } from './local-store';
import { emptyExtension, MAX_CHAT, type CatalogEntry } from './learning-extension';
import { hookOf } from './local-content';
import { mergeMemory } from './learner-memory';
/** 2 = the learner checked or edited it, 1 = written by the word agent, 0 = an untouched candidate. */
function weight(card:CatalogEntry):number{return card.reviewed_by==='agent'?1:card.reviewed||card.content_version.startsWith('revision:')?2:0;}
export interface MergePreview { incoming:LocalState; newAttempts:number; newPractices:number; progressConflicts:string[]; }
export async function previewMerge(input:string):Promise<MergePreview>{
 if(new TextEncoder().encode(input).length>MAX_BACKUP_BYTES)throw Error('备份过大。');
 const raw=JSON.parse(input);if(raw.format!=='lexis.offline-backup.v1')throw Error('请选择学习备份。');
 const incoming=structuredClone(validateState(raw.state));const current=await readLocalState();
 const attempts=new Set(current.attempts.map(x=>x.id)), practices=new Set(current.extension?.events.map(x=>x.id)??[]);
 return {incoming,newAttempts:incoming.attempts.filter(x=>!attempts.has(x.id)).length,newPractices:(incoming.extension?.events??[]).filter(x=>!practices.has(x.id)).length,progressConflicts:Object.keys(incoming.progress).filter(id=>current.progress[id]&&JSON.stringify(current.progress[id])!==JSON.stringify(incoming.progress[id]))};
}
/** A recording may have made way for newer ones on either device; the exercise is the same one. */
const content=(item:object)=>JSON.stringify(item,(key,value)=>key==='audio'||key==='audio_data'?undefined:value);
function union<T extends {id:string}>(current:T[],incoming:T[]):T[]{
 const result=new Map(current.map(x=>[x.id,x]));
 for(const item of incoming){const old=result.get(item.id);if(old&&content(old)!==content(item))throw Error('同一事件 ID 内容冲突，已取消合并。');if(!old)result.set(item.id,item);}
 return [...result.values()];
}
export function mergeBackup(incoming:LocalState,conflictPolicy:'local'|'incoming'):Promise<void>{
 // What goes into the store is frozen there; the caller keeps its own copy.
 incoming=structuredClone(validateState(incoming));
 return localTransaction(true,current=>{
  const local=current.extension??emptyExtension(), remote=incoming.extension??emptyExtension();
  for(const card of remote.catalog){
   const at=local.catalog.findIndex(x=>x.word===card.word),old=local.catalog[at];
   if(!old){local.catalog.push(structuredClone(card));continue;}
   if(JSON.stringify(old)===JSON.stringify(card))continue;
   // A checked entry beats one the agent wrote, which beats a waiting candidate. Two agent versions: the local one stays.
   const mine=weight(old),theirs=weight(card);
   if(mine===2&&theirs===2)throw Error('词条版本冲突：'+card.word+'。请先统一词库版本。');
   if(theirs>mine)local.catalog[at]=structuredClone(card);
  }
  local.events=union(local.events,remote.events);local.readings=union(local.readings??[],remote.readings??[]);local.tutor=union(local.tutor??[],remote.tutor??[]);
  for(const [word,hook] of Object.entries(remote.hooks))if(!hookOf(local.hooks,word))local.hooks[word]=hook;
  const memory=mergeMemory(local.memory,remote.memory);if(memory)local.memory=memory;
  if(remote.packs||local.packs)local.packs=[...new Set([...local.packs??[],...remote.packs??[]])];
  if(remote.known||local.known)local.known={...remote.known,...local.known};
  if(remote.days||local.days)local.days=[...new Set([...local.days??[],...remote.days??[]])].sort();
  if(!local.speed&&remote.speed)local.speed=[...remote.speed];
  if(remote.placement&&(!local.placement||remote.placement.at>local.placement.at))local.placement=structuredClone(remote.placement);
  if(remote.companion)local.companion=local.companion?{...local.companion,personas:{...remote.companion.personas,...local.companion.personas}}:structuredClone(remote.companion);
  if(remote.icons)local.icons={...remote.icons,...local.icons};
  if(remote.chat)local.chat=[...new Map([...remote.chat,...local.chat??[]].map(x=>[x.id,x])).values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)).slice(-MAX_CHAT);
  if(remote.profile.deadline&&!local.profile.deadline)local.profile.deadline=structuredClone(remote.profile.deadline);
  current.extension=local;
  current.attempts=union(current.attempts,incoming.attempts).sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
  current.mistakes=union(current.mistakes,incoming.mistakes);
  const words=new Set(current.batches.flatMap(x=>x.words));
  for(const batch of incoming.batches){const missing=batch.words.filter(x=>!words.has(x));if(missing.length){current.batches.push({...batch,id:crypto.randomUUID(),words:missing,target_size:missing.length});missing.forEach(x=>words.add(x));}}
  for(const [id,progress] of Object.entries(incoming.progress))if(!current.progress[id]||conflictPolicy==='incoming')current.progress[id]=structuredClone(progress);
  current.restoreEpoch=crypto.randomUUID();
 });
}
