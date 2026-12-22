import type { WordCard } from './types';
export type Strand = 'input' | 'output' | 'focus' | 'fluency';
export interface LearnerProfile { goal: string; level: string; interests: string; dailyMinutes: number; newLimit: number; researchConsent: boolean; }
export interface CatalogEntry extends WordCard { source_url: string; license: string; content_version: string; /** In learning. Set by the learner's own check, or by the word agent when `reviewed_by` says so. */ reviewed: boolean; reviewed_by?: 'agent'; personal_hook?: string; generation?: { batch_id:string; model_id:string; model:string; api_format:string; created_at:string; prompt_version:string; goal:string; topic:string; level:string; reason:string; /** What the entry was checked against on this device. */ screening?: { dictionary:string; version:string; rank:number|null }; }; }
export interface PracticeEvent {
 id: string; activity: 'delayed' | 'writing' | 'listening' | 'speaking' | 'reading' | 'mistake' | 'diagnostic' | 'reflection';
 strand: Strand; target: string; prompt: string; response: string; created_at: string;
 correctness: 'correct' | 'incorrect' | 'unknown'; hints: number; duration_ms: number;
 scoring_version: 'practice-v1'; delay_days?: number; source_attempt?: string;
 rubric?: { task: number; clarity: number; accuracy: number }; note?: string;
 audio_data?: string;
}
export interface ReadingMaterial { id:string; title:string; text:string; source_url:string; license:string; version:string; created_at:string; generation?: {model_id:string;model:string;prompt_version:string;topic:string;targets:string[];questions:Array<{question:string;answer:string;evidence_quote:string}>;retell_task:string;transfer_task:string;difficulty_note:string}; }
export interface TutorRecord { id:string; agent:string; input:string; output:string; model_id:string; created_at:string; prompt_version:string; quality:'candidate'; flagged?:boolean; }
export interface LearningExtension { version: 1; profile: LearnerProfile; catalog: CatalogEntry[]; events: PracticeEvent[]; hooks: Record<string,string>; readings?:ReadingMaterial[]; tutor?:TutorRecord[]; }
export function emptyExtension(): LearningExtension { return { version: 1, profile: { goal:'日常交流',level:'未诊断',interests:'',dailyMinutes:20,newLimit:6,researchConsent:false },catalog:[],events:[],hooks:{} }; }
export function validateExtension(value: unknown): asserts value is LearningExtension {
 const e = value as LearningExtension;
 if (!e || e.version !== 1 || !e.profile || !Array.isArray(e.catalog) || e.catalog.length > 5000 || !Array.isArray(e.events) || e.events.length > 100000 || !e.hooks || typeof e.hooks !== 'object' || Array.isArray(e.hooks)) throw Error('扩展学习数据格式无效。');
 const p=e.profile;
 if (typeof p.goal!=='string'||p.goal.length>200||typeof p.level!=='string'||p.level.length>100||typeof p.interests!=='string'||p.interests.length>500||!Number.isInteger(p.dailyMinutes)||p.dailyMinutes<5||p.dailyMinutes>120||!Number.isInteger(p.newLimit)||p.newLimit<0||p.newLimit>30||typeof p.researchConsent!=='boolean') throw Error('学习计划无效。');
 const ids=new Set<string>();
 for(const card of e.catalog) {
  if(!card||typeof card.word!=='string'||! /^[a-z]+(?:[-'][a-z]+)*$/.test(card.word)||ids.has(card.word)||typeof card.meaning_zh!=='string'||!card.meaning_zh.trim()||card.meaning_zh.length>500||typeof card.example!=='string'||card.example.length>2000||typeof card.phonetic!=='string'||typeof card.cefr!=='string'||!Number.isFinite(card.frequency_rank)||card.frequency_rank<0||typeof card.source_url!=='string'||typeof card.license!=='string'||!card.license.trim()||typeof card.content_version!=='string'||!card.content_version.trim()||typeof card.reviewed!=='boolean')throw Error('词库内容或来源信息不完整。');
  if(card.reviewed_by!==undefined&&(card.reviewed_by!=='agent'||!card.generation))throw Error('词条审核标记无效。');
  if(card.generation){const g=card.generation;for(const key of ['batch_id','model_id','model','api_format','created_at','prompt_version','goal','topic','level','reason'] as const)if(typeof g[key]!=='string'||!g[key].trim()||g[key].length>2000)throw Error('AI 生成记录不完整。');if(!Number.isFinite(Date.parse(g.created_at))||card.source_url!=='urn:lexis:ai:'+g.batch_id||card.frequency_rank!==0||card.cefr!=='未标注')throw Error('AI 来源或等级无效。');}
  else {const url=new URL(card.source_url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('词库来源地址无效。');}
  for(const key of ['roots','family','collocations','memory_hooks','topics','prerequisites'] as const)if(!Array.isArray(card[key])||card[key].length>40||card[key].some((text)=>typeof text!=='string'||text.length>2000))throw Error('词条字段无效。');
  ids.add(card.word);
 }
 const eventIds=new Set<string>();
 for(const event of e.events) {
  if(!event||typeof event.id!=='string'||eventIds.has(event.id)||!['delayed','writing','listening','speaking','reading','mistake','diagnostic','reflection'].includes(event.activity)||!['input','output','focus','fluency'].includes(event.strand)||typeof event.target!=='string'||event.target.length>200||typeof event.prompt!=='string'||event.prompt.length>12000||typeof event.response!=='string'||event.response.length>12000||!Number.isFinite(Date.parse(event.created_at))||!['correct','incorrect','unknown'].includes(event.correctness)||!Number.isInteger(event.hints)||event.hints<0||event.hints>20||!Number.isFinite(event.duration_ms)||event.duration_ms<0||event.duration_ms>86400000||event.scoring_version!=='practice-v1')throw Error('练习事件格式无效。');
  if(event.delay_days!==undefined&&![1,7,30].includes(event.delay_days))throw Error('复测日期无效。');
  if(event.rubric&&Object.values(event.rubric).some(x=>!Number.isInteger(x)||x<0||x>3))throw Error('评价量表无效。');
  if(event.audio_data!==undefined&&(typeof event.audio_data!=='string'||event.audio_data.length>2800000||!/^data:audio\/(mp4|webm|ogg)(;codecs=[a-z0-9,.-]+)?;base64,[A-Za-z0-9+/=]+$/.test(event.audio_data)))throw Error('录音数据无效或过大。');
  eventIds.add(event.id);
 }
 for(const [key,text] of Object.entries(e.hooks))if(key.length>200||typeof text!=='string'||text.length>2000)throw Error('个人记忆提示无效。');
 if(e.readings!==undefined){if(!Array.isArray(e.readings)||e.readings.length>500)throw Error('阅读资料无效。');for(const r of e.readings){if(!r||typeof r.id!=='string'||typeof r.title!=='string'||!r.title.trim()||r.title.length>200||typeof r.text!=='string'||!r.text.trim()||r.text.length>50000||typeof r.license!=='string'||!r.license.trim()||typeof r.version!=='string'||!Number.isFinite(Date.parse(r.created_at)))throw Error('阅读资料不完整。');if(r.generation){const g=r.generation;if(r.source_url!=='urn:lexis:reading:'+r.id||typeof g.model_id!=='string'||typeof g.model!=='string'||g.prompt_version!=='reading-json-v1'||typeof g.topic!=='string'||!Array.isArray(g.targets)||g.targets.length>5||g.targets.some(x=>typeof x!=='string')||!Array.isArray(g.questions)||g.questions.length<2||g.questions.length>4||g.questions.some(q=>typeof q.question!=='string'||typeof q.answer!=='string'||typeof q.evidence_quote!=='string'||!r.text.includes(q.evidence_quote))||[g.retell_task,g.transfer_task,g.difficulty_note].some(x=>typeof x!=='string'||x.length>1000))throw Error('AI 阅读记录无效。');}else{const u=new URL(r.source_url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('阅读来源无效。');}}}
 if(e.tutor!==undefined){if(!Array.isArray(e.tutor)||e.tutor.length>10000)throw Error('反馈记录过多。');for(const r of e.tutor)if(!r||typeof r.id!=='string'||typeof r.agent!=='string'||typeof r.model_id!=='string'||typeof r.input!=='string'||r.input.length>12000||typeof r.output!=='string'||r.output.length>50000||!Number.isFinite(Date.parse(r.created_at))||r.quality!=='candidate'||typeof r.prompt_version!=='string')throw Error('反馈记录无效。');}
}
