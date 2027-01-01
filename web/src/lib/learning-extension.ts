import { validateMemory, type LearnerMemory } from './learner-memory';
import type { CompanionChoice } from './companions';
import { isIconPicture } from './icons';
import type { WordCard } from './types';
export type Strand = 'input' | 'output' | 'focus' | 'fluency';
export interface LearnerProfile { goal: string; level: string; interests: string; dailyMinutes: number; newLimit: number; researchConsent: boolean; /** What the learner is working towards, by when, and how many words that takes. */ deadline?: Deadline; }
export interface Deadline { label: string; date: string; words: number; /** Words already learnt when this was set; only later ones count towards it. */ from?: number; /** The day it was set. */ since?: string; }
/** A rough count of common words the learner recognised in the two-minute check. */
export interface Placement { at: string; words: number; asked: number; right: number; }
export type StepKind = 'words' | 'read' | 'talk' | 'listening' | 'speaking' | 'writing' | 'delayed' | 'mistake';
export interface LessonStep { kind: StepKind; minutes: number; /** How many of its kind: articles, exchanges, words to write down. The minutes are these times the learner's own pace. */ count?: number; }
/** One day's lesson. The device sets the steps and minutes; a model may name the theme and say why. */
export interface Lesson { day: string; minutes: number; steps: LessonStep[]; theme?: string; why?: string; topic?: string; scene?: string; article?: string; model?: string; /** A model was connected when the parts were laid out, so a talk had its chance. */ with_model?: boolean; /** Parts finished without a record of their own, such as an article read again. */ finished?: StepKind[];
 /** Not today, by the learner's own choice. */ skipped?: StepKind[]; /** `minutes` was chosen for this day alone; the plan stays as it is. */ only_today?: boolean;
 /** The new words picked for today, in order, and when. */ words?: string[]; planned_at?: string; /** The words the theme was made for. */ named_for?: string[];
 /** When each part was last on a day's list, done or not, so that what is always left out does not keep others from their turn. */ turns?: Partial<Record<StepKind, string>>; }
/** How a change made in a talk is taken back, kept as data so that it still works after leaving the screen. */
export type Undo = { kind: 'profile'; before: Partial<LearnerProfile>; unset?: string[] } | { kind: 'words'; words: string[]; /** Looked-up words the agent wrote up: they go back to waiting. */ before?: CatalogEntry[] } | { kind: 'known'; words: string[] } | { kind: 'lesson'; before: Partial<Lesson>; unset?: string[] } | { kind: 'facts'; remove?: string[]; add?: Array<{ id: string; text: string; source: 'you' | 'agent'; created_at: string; until?: string }> };
export interface Did { text: string; undo?: Undo; undone?: boolean; open?: { screen: string; scene?: string; article?: string }; }
export interface ChatEntry { id: string; role: 'user' | 'assistant'; text: string; created_at: string; /** What the agent did, as the app reported it. */ acts?: string[]; /** The same with the way back and where it leads. */ did?: Did[]; model?: string; }
export interface CatalogEntry extends WordCard { source_url: string; license: string; content_version: string; /** In learning. Set by the learner's own check, or by the word agent when `reviewed_by` says so. */ reviewed: boolean; reviewed_by?: 'agent'; personal_hook?: string; generation?: { batch_id:string; model_id:string; model:string; api_format:string; created_at:string; prompt_version:string; goal:string; topic:string; level:string; reason:string; /** What the entry was checked against on this device. */ screening?: { dictionary:string; version:string; rank:number|null }; }; }
export interface PracticeEvent {
 id: string; activity: 'delayed' | 'writing' | 'listening' | 'speaking' | 'reading' | 'mistake' | 'diagnostic' | 'reflection';
 strand: Strand; target: string; prompt: string; response: string; created_at: string;
 correctness: 'correct' | 'incorrect' | 'unknown'; hints: number; duration_ms: number;
 scoring_version: 'practice-v1'; delay_days?: number; source_attempt?: string;
 rubric?: { task: number; clarity: number; accuracy: number }; note?: string;
 /** Only on its way in and out: while saved, the sound lives in a store of its own and `audio` says so. */
 audio_data?: string; audio?: 'stored';
}
export interface ReadingMaterial { id:string; title:string; text:string; source_url:string; license:string; version:string; created_at:string; generation?: {model_id:string;model:string;prompt_version:string;topic:string;targets:string[];questions:Array<{question:string;answer:string;evidence_quote:string;/** With `answer` the choices offered; without them the learner writes. */ wrong?:string[]}>;retell_task:string;transfer_task:string;difficulty_note:string;/** What the device found when it read the article before the learner. */ check?:{hard:string[];share:number;rewritten:boolean}}; /** One per paragraph. */ translation?:string[]; /** Rare words needed to follow this text, not words to learn. */ glossary?:Array<{word:string;meaning_zh:string}>; }
export interface TutorRecord { id:string; agent:string; input:string; output:string; model_id:string; created_at:string; prompt_version:string; quality:'candidate'; flagged?:boolean; }
export interface LearningExtension { version: 1; profile: LearnerProfile; catalog: CatalogEntry[]; events: PracticeEvent[]; hooks: Record<string,string>; readings?:ReadingMaterial[]; tutor?:TutorRecord[]; /** What the reviews found out about this learner; optional, so older installs keep accepting backups. */ memory?:LearnerMemory;
 /** Bundled packs in use, in the order they were added. */ packs?:string[]; /** Words the learner says they know, with the time. Never asked. */ known?:Record<string,string>; placement?:Placement; lesson?:Lesson; chat?:ChatEntry[];
 /** Words a minute in the articles read last, newest at the end. */ speed?:number[]; /** Days of practice whose detailed AI records were tidied away. */ days?:string[]; /** The character the agent appears as, if the learner chose one. */ companion?:CompanionChoice; /** The learner's own pictures in place of icons, by place, as data addresses. */ icons?:Record<string,string>; }
export const MAX_CHAT = 200;
const STEPS=['words','read','talk','listening','speaking','writing','delayed','mistake'];
export function emptyExtension(): LearningExtension { return { version: 1, profile: { goal:'日常交流',level:'未诊断',interests:'',dailyMinutes:20,newLimit:6,researchConsent:false },catalog:[],events:[],hooks:{} }; }
function validateAdditions(e:LearningExtension){
 const text=(v:unknown,max:number,empty=false)=>typeof v==='string'&&v.length<=max&&(empty||Boolean(v.trim())),day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v)),time=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v)),count=(v:unknown,max:number)=>Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<=max;
 const d=e.profile.deadline;
 if(d!==undefined&&(!d||!text(d.label,60)||!day(d.date)||!count(d.words,5000)||(d.from!==undefined&&!count(d.from,100000))||(d.since!==undefined&&!day(d.since))))throw Error('目标日期无效。');
 if(e.packs!==undefined&&(!Array.isArray(e.packs)||e.packs.length>50||e.packs.some(id=>!text(id,40))))throw Error('词包记录无效。');
 if(e.known!==undefined&&(!e.known||typeof e.known!=='object'||Array.isArray(e.known)||Object.keys(e.known).length>20000||Object.entries(e.known).some(([word,at])=>word.length>200||!time(at))))throw Error('已会的词记录无效。');
 if(e.placement!==undefined&&(!e.placement||!time(e.placement.at)||!count(e.placement.words,100000)||!count(e.placement.asked,1000)||!count(e.placement.right,e.placement.asked)))throw Error('摸底结果无效。');
 const l=e.lesson;
 if(l!==undefined&&(!l||!day(l.day)||!count(l.minutes,240)||!Array.isArray(l.steps)||l.steps.length>8||l.steps.some(x=>!x||!STEPS.includes(x.kind)||!count(x.minutes,240)||(x.count!==undefined&&!count(x.count,200)))||(l.finished!==undefined&&(!Array.isArray(l.finished)||l.finished.length>8||l.finished.some(x=>typeof x!=='string')))||[l.theme,l.why,l.topic,l.scene,l.article,l.model,l.planned_at].some(x=>x!==undefined&&!text(x,600,true))||[l.skipped,l.words,l.named_for].some(x=>x!==undefined&&(!Array.isArray(x)||x.length>60||x.some(y=>!text(y,200))))||[l.only_today,l.with_model].some(x=>x!==undefined&&typeof x!=='boolean')||(l.turns!==undefined&&(!l.turns||typeof l.turns!=='object'||Object.values(l.turns).some(x=>!day(x))))))throw Error('今天的课无效。');
 if(e.chat!==undefined&&(!Array.isArray(e.chat)||e.chat.length>MAX_CHAT||e.chat.some(c=>!c||!text(c.id,100)||!['user','assistant'].includes(c.role)||!text(c.text,12000,true)||!time(c.created_at)||(c.acts!==undefined&&(!Array.isArray(c.acts)||c.acts.length>20||c.acts.some(a=>!text(a,300))))||(c.did!==undefined&&(!Array.isArray(c.did)||c.did.length>20||c.did.some(d=>!d||!text(d.text,300,true)||(d.undo!==undefined&&!['profile','words','known','lesson','facts'].includes(d.undo?.kind))||JSON.stringify(d).length>40000))))))throw Error('聊天记录无效。');
 const c=e.companion;
 // A character or a look this release does not know is kept: it may come from a newer one.
 if(c!==undefined&&(!c||typeof c!=='object'||!text(c.id,40,true)||(c.form!==undefined&&!text(c.form,20))||[c.away,c.plain_icons,c.keep_launcher].some(x=>x!==undefined&&typeof x!=='boolean')||(c.personas!==undefined&&(!c.personas||typeof c.personas!=='object'||Array.isArray(c.personas)||Object.keys(c.personas).length>50||Object.entries(c.personas).some(([id,note])=>id.length>40||!text(note,1000))))))throw Error('形象设置无效。');
 if(e.icons!==undefined&&(!e.icons||typeof e.icons!=='object'||Array.isArray(e.icons)||Object.keys(e.icons).length>40||Object.entries(e.icons).some(([place,data])=>place.length>40||!isIconPicture(data))))throw Error('自定义图标无效。');
 if(e.speed!==undefined&&(!Array.isArray(e.speed)||e.speed.length>20||e.speed.some(x=>!Number.isFinite(x)||x<1||x>2000)))throw Error('阅读速度记录无效。');
 if(e.days!==undefined&&(!Array.isArray(e.days)||e.days.length>20000||e.days.some(x=>!day(x))))throw Error('学过的日子无效。');
}
export function validateCard(card: CatalogEntry): void {
 if(!card||typeof card.word!=='string'||! /^[a-z]+(?:[-'][a-z]+)*$/.test(card.word)||typeof card.meaning_zh!=='string'||!card.meaning_zh.trim()||card.meaning_zh.length>500||typeof card.example!=='string'||card.example.length>2000||typeof card.phonetic!=='string'||typeof card.cefr!=='string'||!Number.isFinite(card.frequency_rank)||card.frequency_rank<0||typeof card.source_url!=='string'||typeof card.license!=='string'||!card.license.trim()||typeof card.content_version!=='string'||!card.content_version.trim()||typeof card.reviewed!=='boolean')throw Error('词库内容或来源信息不完整。');
 if(card.reviewed_by!==undefined&&(card.reviewed_by!=='agent'||!card.generation))throw Error('词条审核标记无效。');
 if(card.generation){const g=card.generation;for(const key of ['batch_id','model_id','model','api_format','created_at','prompt_version','goal','topic','level','reason'] as const)if(typeof g[key]!=='string'||!g[key].trim()||g[key].length>2000)throw Error('AI 生成记录不完整。');if(!Number.isFinite(Date.parse(g.created_at))||card.source_url!=='urn:lexis:ai:'+g.batch_id||card.frequency_rank!==0||card.cefr!=='未标注')throw Error('AI 来源或等级无效。');}
 else {const url=new URL(card.source_url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('词库来源地址无效。');}
 for(const key of ['roots','family','collocations','memory_hooks','topics','prerequisites'] as const)if(!Array.isArray(card[key])||card[key].length>40||card[key].some((text)=>typeof text!=='string'||text.length>2000))throw Error('词条字段无效。');
}
export function validateEvent(event: PracticeEvent): void {
 if(!event||typeof event.id!=='string'||!['delayed','writing','listening','speaking','reading','mistake','diagnostic','reflection'].includes(event.activity)||!['input','output','focus','fluency'].includes(event.strand)||typeof event.target!=='string'||event.target.length>200||typeof event.prompt!=='string'||event.prompt.length>12000||typeof event.response!=='string'||event.response.length>12000||!Number.isFinite(Date.parse(event.created_at))||!['correct','incorrect','unknown'].includes(event.correctness)||!Number.isInteger(event.hints)||event.hints<0||event.hints>20||!Number.isFinite(event.duration_ms)||event.duration_ms<0||event.duration_ms>86400000||event.scoring_version!=='practice-v1')throw Error('练习事件格式无效。');
 if(event.delay_days!==undefined&&![1,7,30].includes(event.delay_days))throw Error('复测日期无效。');
 if(event.rubric&&Object.values(event.rubric).some(x=>!Number.isInteger(x)||x<0||x>3))throw Error('评价量表无效。');
 if(event.audio!==undefined&&event.audio!=='stored')throw Error('练习事件格式无效。');
 if(event.audio_data!==undefined&&(typeof event.audio_data!=='string'||event.audio_data.length>2800000||!/^data:audio\/(mp4|webm|ogg)(;codecs=[a-z0-9,.-]+)?;base64,[A-Za-z0-9+/=]+$/.test(event.audio_data)))throw Error('录音数据无效或过大。');
}
export function validateReading(r: ReadingMaterial): void {
 if(!r||typeof r.id!=='string'||typeof r.title!=='string'||!r.title.trim()||r.title.length>200||typeof r.text!=='string'||!r.text.trim()||r.text.length>50000||typeof r.license!=='string'||!r.license.trim()||typeof r.version!=='string'||!Number.isFinite(Date.parse(r.created_at)))throw Error('阅读资料不完整。');
 if((r.translation!==undefined&&(!Array.isArray(r.translation)||r.translation.length>200||r.translation.some(x=>typeof x!=='string'||x.length>12000)))||(r.glossary!==undefined&&(!Array.isArray(r.glossary)||r.glossary.length>30||r.glossary.some(x=>!x||typeof x.word!=='string'||x.word.length>200||typeof x.meaning_zh!=='string'||x.meaning_zh.length>500))))throw Error('阅读资料不完整。');
 if(r.generation){const g=r.generation;if(r.source_url!=='urn:lexis:reading:'+r.id||typeof g.model_id!=='string'||typeof g.model!=='string'||g.prompt_version!=='reading-json-v1'||typeof g.topic!=='string'||!Array.isArray(g.targets)||g.targets.length>5||g.targets.some(x=>typeof x!=='string')||!Array.isArray(g.questions)||g.questions.length<2||g.questions.length>4||g.questions.some(q=>typeof q.question!=='string'||typeof q.answer!=='string'||typeof q.evidence_quote!=='string'||!r.text.includes(q.evidence_quote)||(q.wrong!==undefined&&(!Array.isArray(q.wrong)||q.wrong.length>4||q.wrong.some(x=>typeof x!=='string'||x.length>500))))||[g.retell_task,g.transfer_task,g.difficulty_note].some(x=>typeof x!=='string'||x.length>1000)||(g.check!==undefined&&(!g.check||!Array.isArray(g.check.hard)||g.check.hard.length>50||g.check.hard.some(x=>typeof x!=='string'||x.length>100)||!Number.isFinite(g.check.share)||typeof g.check.rewritten!=='boolean')))throw Error('AI 阅读记录无效。');}
 else{const u=new URL(r.source_url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('阅读来源无效。');}
}
export function validateTutor(r: TutorRecord): void {
 if(!r||typeof r.id!=='string'||typeof r.agent!=='string'||typeof r.model_id!=='string'||typeof r.input!=='string'||r.input.length>12000||typeof r.output!=='string'||r.output.length>50000||!Number.isFinite(Date.parse(r.created_at))||r.quality!=='candidate'||typeof r.prompt_version!=='string')throw Error('反馈记录无效。');
}
export function validateExtension(value: unknown): asserts value is LearningExtension {
 const e = value as LearningExtension;
 if (!e || e.version !== 1 || !e.profile || !Array.isArray(e.catalog) || e.catalog.length > 20000 || !Array.isArray(e.events) || e.events.length > 1000000 || !e.hooks || typeof e.hooks !== 'object' || Array.isArray(e.hooks)) throw Error('扩展学习数据格式无效。');
 if (e.memory!==undefined) validateMemory(e.memory);
 const p=e.profile;
 if(p&&typeof p==='object')validateAdditions(e);
 if (typeof p.goal!=='string'||p.goal.length>200||typeof p.level!=='string'||p.level.length>100||typeof p.interests!=='string'||p.interests.length>500||!Number.isInteger(p.dailyMinutes)||p.dailyMinutes<5||p.dailyMinutes>120||!Number.isInteger(p.newLimit)||p.newLimit<0||p.newLimit>30||typeof p.researchConsent!=='boolean') throw Error('学习计划无效。');
 if(new Set(e.catalog.map(card=>card?.word)).size!==e.catalog.length)throw Error('词库内容或来源信息不完整。');
 e.catalog.forEach(validateCard);
 if(new Set(e.events.map(event=>event?.id)).size!==e.events.length)throw Error('练习事件格式无效。');
 e.events.forEach(validateEvent);
 for(const [key,text] of Object.entries(e.hooks))if(key.length>200||typeof text!=='string'||text.length>2000)throw Error('个人记忆提示无效。');
 if(e.readings!==undefined){if(!Array.isArray(e.readings)||e.readings.length>5000)throw Error('阅读资料无效。');e.readings.forEach(validateReading);}
 if(e.tutor!==undefined){if(!Array.isArray(e.tutor)||e.tutor.length>50000)throw Error('反馈记录过多。');e.tutor.forEach(validateTutor);}
}
