'use client';
import { useEffect, useRef, useState } from 'react';
import { approveWord, delayedTasks, exportResearch, getLearningHub, importCatalog, savePersonalHook, savePractice, saveProfile } from '@/lib/learning-hub';
import { localDate } from '@/lib/local-content';
import { emptyExtension, type PracticeEvent } from '@/lib/learning-extension';
import { saveBackupFile } from '@/lib/backup-files';
import { AiAssistantPanel } from './AiAssistantPanel';
import { nativeAudio, hasNativeAudio } from '@/lib/learning-audio';
import bundledPack from '@/lib/ecdict-common.json';
import { AiVocabularyPanel } from './AiVocabularyPanel';
import { SkillMap } from './SkillMap';
import { useActiveClock } from './useActiveClock';
import { ConversationPractice } from './ConversationPractice';
import { CatalogEditor } from './CatalogEditor';
import { HumanReview } from './HumanReview';
import { PRACTICE_PATH, practicePathPrompt } from '@/lib/practice-path';
import { LearningExperiment } from './LearningExperiment';
type Hub = Awaited<ReturnType<typeof getLearningHub>>;
type Mode = 'library'|'plan'|'practice'|'evidence';
const labels: Record<string,string>={delayed:'延迟复测',writing:'写作与改写',listening:'听写',speaking:'跟读与重录',reading:'阅读输入',mistake:'错题重做',diagnostic:'起点检查',reflection:'练习感受'};
export function LearningHub({ mode, onChanged }: { mode: Mode; onChanged:()=>void }) {
 const [hub,setHub]=useState<Hub|null>(null);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const [profile,setProfile]=useState(emptyExtension().profile);const [query,setQuery]=useState('');const [selected,setSelected]=useState('');
 const [activity,setActivity]=useState<PracticeEvent['activity']>('writing');const [response,setResponse]=useState('');const [rubric,setRubric]=useState({task:1,clarity:1,accuracy:1});
 const [pathStep,setPathStep]=useState(0);
 const [due,setDue]=useState<Awaited<ReturnType<typeof delayedTasks>>>([]);const [stage,setStage]=useState('');const [result,setResult]=useState<PracticeEvent|null>(null);
 const started=useRef(Date.now());const lock=useRef(false);const [hintUsed,setHintUsed]=useState(false);const [audio,setAudio]=useState('');const [recording,setRecording]=useState(false);
 const recorder=useRef<MediaRecorder|null>(null);const stream=useRef<MediaStream|null>(null);const audioRef=useRef('');
 const activeClock=useActiveClock(mode+':'+activity+':'+selected+':'+stage+':'+pathStep,mode==='practice'&&!result);
 async function refresh(){const next=await getLearningHub();setHub(next);setProfile(next.extension.profile);setDue(await delayedTasks());setSelected(value=>value||next.words[0]?.word||'');}
 useEffect(()=>{refresh().catch(()=>setMessage('学习资料暂时无法读取。'));return()=>{if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());if(audioRef.current)URL.revokeObjectURL(audioRef.current);if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();if(hasNativeAudio())nativeAudio.cancel().catch(()=>{});};},[]);
 async function action(fn:()=>Promise<unknown>){if(lock.current)return;lock.current=true;setBusy(true);setMessage('');try{await fn();await refresh();onChanged();}catch(e){setMessage(e instanceof Error?e.message:'操作失败，请重试。');}finally{lock.current=false;setBusy(false);}}
 const card=hub?.words.find(x=>x.word===selected);const pending=due.find(x=>x.source+':'+x.days===stage);
 const prompt=activity==='delayed'?hub?.words.find(x=>x.word===pending?.word)?.meaning_zh??'请选择到期复测':activity==='listening'?'听声音，写出你听到的词。':activity==='speaking'?card?.example||card?.word||'':activity==='diagnostic'?card?.meaning_zh??'':activity==='reading'?card?.example||card?.word||'':activity==='reflection'?'今天哪一步最费力？下一次想怎样练？':activity==='mistake'?hub?.extension.events.at(-1)?.prompt??'重写最近错题并换一个场景。': practicePathPrompt(card?.word??'目标词',pathStep);
 async function submit(){
  if(!response.trim())return;
  await action(async()=>{
   const target=pending&&activity==='delayed'?pending.word:selected;
   const exact=(activity==='listening'||activity==='diagnostic');
   let audioData: string | undefined;
   if(activity==='speaking'&&audio) {
     if(audio.startsWith('data:')) audioData=audio;
     else {const blob=await (await fetch(audio)).blob();audioData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('录音读取失败'));reader.readAsDataURL(blob);});}
   }
   const saved=await savePractice({...(audioData?{audio_data:audioData}:{}),activity,strand:activity==='reading'?'input':activity==='speaking'?'fluency':activity==='writing'?'output':'focus',target,prompt,response:response.trim(),correctness:exact?(response.trim().toLowerCase()===target?'correct':'incorrect'):'unknown',hints:hintUsed?1:0,duration_ms:activeClock.elapsed(),...(activity==='delayed'&&pending?{delay_days:pending.days,source_attempt:pending.source}:{}),...(['writing','speaking','reading'].includes(activity)?{rubric}:{}),note:'rubric 为自评；'+(activity==='writing'?'task-path-v1 step '+pathStep:'practice-v1')});
   setResult(saved);setMessage('练习已保存。');if(activity==='delayed')setStage('');
  });
 }
 function resetTask(){activeClock.reset();setAudio('');setResponse('');setResult(null);setHintUsed(false);started.current=Date.now();}
 function speak(text:string){if(hasNativeAudio()){nativeAudio.speak({text}).catch(e=>setMessage(e.message??'朗读不可用'));return;}if(!('speechSynthesis' in window)){setMessage('此设备没有可用朗读，请使用支持语音的系统 WebView。');return;}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-US';utterance.rate=.85;utterance.onerror=()=>setMessage('朗读失败，请安装系统英语语音包。');speechSynthesis.speak(utterance);}
 async function record(){
  if(hasNativeAudio()){try{if(recording){const result=await nativeAudio.stop();setAudio(result.data);setRecording(false);}else{await nativeAudio.start();setRecording(true);}}catch(e){setRecording(false);setMessage(e instanceof Error?e.message:'录音失败');}return;}
  if(recording){recorder.current?.stop();return;}
  try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('当前环境不支持录音。');
   stream.current=await navigator.mediaDevices.getUserMedia({audio:true});const chunks:BlobPart[]=[];const device=new MediaRecorder(stream.current);recorder.current=device;
   device.ondataavailable=e=>chunks.push(e.data);
   device.onstop=()=>{const blob=new Blob(chunks,{type:device.mimeType});if(audioRef.current)URL.revokeObjectURL(audioRef.current);audioRef.current=URL.createObjectURL(blob);setAudio(audioRef.current);stream.current?.getTracks().forEach(t=>t.stop());setRecording(false);};
   device.start();setRecording(true);setTimeout(()=>{if(device.state==='recording')device.stop();},60000);
  }catch{stream.current?.getTracks().forEach(t=>t.stop());setMessage('无法录音，请检查麦克风权限；录音仅在本页回放，不会自动上传。');}
 }
 if(!hub)return <p className="loading" role="status">{message||'正在读取学习资料…'}</p>;
 const events=hub.extension.events;
 return <section className="stack learning-hub">
 {mode==='plan'?<form className="panel stack" onSubmit={e=>{e.preventDefault();action(async()=>{await saveProfile(profile);setMessage('学习计划已保存。');});}}>
 <h2>适合你的学习节奏</h2><label>学习目标<input maxLength={200} value={profile.goal} onChange={e=>setProfile({...profile,goal:e.target.value})}/></label>
 <label>自评起点<select value={profile.level} onChange={e=>setProfile({...profile,level:e.target.value})}>{['未诊断','刚开始','能读简单句','能读短文','能表达复杂观点'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label>感兴趣的主题<input maxLength={500} value={profile.interests} onChange={e=>setProfile({...profile,interests:e.target.value})}/></label>
 <label>每日分钟<input type="number" min={5} max={120} value={profile.dailyMinutes} onChange={e=>setProfile({...profile,dailyMinutes:Number(e.target.value)})}/></label>
 <label>每日最多新词（0 为只复习）<input type="number" min={0} max={30} value={profile.newLimit} onChange={e=>setProfile({...profile,newLimit:Number(e.target.value)})}/></label>
 <label><input type="checkbox" checked={profile.researchConsent} onChange={e=>setProfile({...profile,researchConsent:e.target.checked})}/>允许手动导出不含原回答、词条和精确时间的研究指标</label>
 <button className="primary-button" disabled={busy}>保存学习计划</button><p>输入、输出、语言形式练习和熟悉材料的流利度练习都应有空间。自评起点不是 CEFR 认证。</p></form>:null}
 {mode==='library'?<>
 <div className="panel stack"><h2>词书与个人记忆</h2><p>{hub.words.length} 个可练习词 · {hub.extension.catalog.filter(x=>!x.reviewed).length} 个待核对词</p>
 <label>搜索单词<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="英文或中文"/></label>
 <AiVocabularyPanel profile={profile} onSaved={async()=>{setQuery('');await refresh();onChanged();}} />
 <button className="secondary-button" disabled={busy} onClick={()=>action(async()=>{const count=await importCatalog(JSON.stringify(bundledPack));setMessage('已加载 '+count+' 个候选词，请逐词核对后加入学习。');})}>加载 ECDICT 常见词 1000</button><small>开源词典聚合数据，非人工审核课程；保留原释义和版本，未虚构例句与 CEFR。</small>
 <details className="fold"><summary>导入有来源的词书</summary><div className="stack"><p>JSON 格式 lexis.content-pack.v1。导入后先核对释义、例句、来源和许可，再逐词确认进入学习。</p><input type="file" accept=".json,application/json" aria-label="导入词书" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)action(async()=>{if(file.size>10*1024*1024)throw Error('文件过大。');const count=await importCatalog(await file.text());setMessage('已导入 '+count+' 个候选词。');});}}/>
 <button className="secondary-button" onClick={()=>action(()=>saveBackupFile(JSON.stringify({format:'lexis.content-pack.v1',source_url:'https://example.org/your-licensed-source',license:'填写真实许可',version:'1',words:[{word:'example',meaning_zh:'例子',example:'This is an example.',collocations:['an example of'],topics:['daily']}]} ,null,2)))}>下载词书格式模板</button></div></details></div>
 {hub.extension.catalog.filter(x=>!x.reviewed&&(!query||x.word.includes(query)||x.meaning_zh.includes(query))).slice(0,30).map(x=><article className="panel stack" key={x.word}><h3>{x.word} · {x.generation?'AI 生成，待核对':'待核对'}</h3><p>{x.meaning_zh}</p><p>{x.example}</p>{x.generation?<div className="hook-box"><p>选词理由：{x.generation.reason}</p><p>搭配：{x.collocations.join(' · ')}</p><p>记忆场景：{x.memory_hooks.join('；')}</p><small>模型：{x.generation.model} · {x.generation.prompt_version}</small></div>:null}<small>来源：{x.source_url}<br/>许可：{x.license} · 版本 {x.content_version}</small><CatalogEditor card={x} onSaved={refresh}/><button className="secondary-button" disabled={busy} onClick={()=>action(()=>approveWord(x.word))}>我已核对此词，加入学习</button></article>)}
 {hub.words.filter(x=>!query||x.word.includes(query.toLowerCase())||x.meaning_zh.includes(query)).slice(0,50).map(x=><details className="fold" key={x.word}><summary>{x.word}<span>{x.meaning_zh}</span></summary><div className="stack"><p>{x.example}</p><p>搭配：{x.collocations.join(' · ')||'暂缺'}</p><p>词族：{x.family.join(' · ')||'暂缺'}</p><p>词根提示：{x.roots.join(' · ')||'暂缺'}（需核对来源）</p><p>{x.memory_hooks.join('；')}</p><small>{x.provenance??'来源未核实'}</small>{hub.extension.catalog.find(c=>c.word===x.word)?<CatalogEditor card={hub.extension.catalog.find(c=>c.word===x.word)!} onSaved={refresh}/>:null}<label>属于你的联想<textarea maxLength={2000} defaultValue={hub.extension.hooks[x.word]??''} onBlur={e=>action(()=>savePersonalHook(x.word,e.target.value))} placeholder="一个画面、一段经历、一个容易混淆的词…"/></label><button className="secondary-button" onClick={()=>speak(x.word)}>听发音</button></div></details>)}
 </>:null}
 {mode==='practice'?<><details className="fold"><summary>多轮情景对话</summary><div><ConversationPractice /></div></details>
 <div className="panel stack"><h2>多种方式，用出英语</h2><label>练习类型<select disabled={recording||busy} value={activity} onChange={e=>{setActivity(e.target.value as PracticeEvent['activity']);setPathStep(0);resetTask();}}>{Object.entries(labels).filter(([id])=>id!=='mistake').map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
 {activity==='delayed'?<label>1 / 7 / 30 日无提示复测<select value={stage} onChange={e=>{setStage(e.target.value);resetTask();}}><option value="">选择到期项目</option>{due.filter(x=>x.due<=localDate()).map(x=><option key={x.source+':'+x.days} value={x.source+':'+x.days}>{x.days} 日复测 · {x.due}</option>)}</select></label>:<label>{['listening','diagnostic'].includes(activity)?'题目编号':'目标词'}<select disabled={recording||busy} value={selected} onChange={e=>{setSelected(e.target.value);setPathStep(0);resetTask();}}>{hub.words.map((x,i)=><option value={x.word} key={x.word}>{['listening','diagnostic'].includes(activity)?'题目 '+(i+1):x.word}</option>)}</select></label>}
 {activity==='writing'?<div className="badge-row">{PRACTICE_PATH.map((step,index)=><span className="badge" key={step.label}>{index===pathStep?'● ':''}{index+1}. {step.label}</span>)}</div>:null}<p className="selected-quote">{prompt}</p>
 {['listening','speaking','reading'].includes(activity)?<button className="secondary-button" onClick={()=>speak(activity==='listening'?card?.word??'':card?.example||card?.word||'')}>播放英语</button>:null}
 {activity==='speaking'?<><button className="secondary-button" onClick={record}>{recording?'停止录音':'录音 / 重新录制'}</button>{audio?<audio controls src={audio}/>:null}<small>最长 60 秒；保存练习后录音随本机记录与学习备份保留。听两次录音，比较清晰度和停顿；不按口音判优劣。</small></>:null}
 <label>{activity==='reflection'?'你的感受':'你的回答 / 练习观察'}<textarea rows={4} maxLength={12000} value={response} disabled={!!result} onChange={e=>setResponse(e.target.value)}/></label>
 {['writing','speaking','reading'].includes(activity)?<fieldset className="stack"><legend>自评量表（0–3）</legend>{(['task','clarity','accuracy'] as const).map((key,i)=><label key={key}>{['完成表达目的','清楚可理解','形式与用词准确'][i]}<select value={rubric[key]} onChange={e=>setRubric({...rubric,[key]:Number(e.target.value)})}>{[0,1,2,3].map(n=><option key={n} value={n}>{n} · {['尚未做到','需要较多帮助','基本做到','能够独立做到'][n]}</option>)}</select></label>)}</fieldset>:null}
 {activity!=='delayed'?<label><input type="checkbox" checked={hintUsed} disabled={!!result} onChange={e=>setHintUsed(e.target.checked)}/>本次使用了提示或看过参考</label>:<p>请不查看词书或提示。记录反映本次无提示表现，不等于掌握全部用法。</p>}
 <button className="primary-button" disabled={busy||recording||!!result||!response.trim()||(activity==='delayed'&&!pending)} onClick={submit}>保存练习</button>
 {result?<div className="hook-box"><p>{result.correctness==='correct'?'本次精确校验通过。':result.correctness==='incorrect'?'请回看词书核对拼写。':'产出已保存，语言质量未自动判定。'}</p><button className="secondary-button" onClick={()=>{if(activity==='writing')setPathStep((pathStep+1)%PRACTICE_PATH.length);resetTask();}}>{activity==='writing'&&pathStep<2?'进入下一步：换一种表达':'继续练习'}</button></div>:null}</div>
 <details className="fold"><summary>需要 AI 反馈或变式？</summary><div><AiAssistantPanel selectedText={prompt+'\n学习者回答：'+response}/></div></details>
 <details className="fold"><summary>未来复测计划 · {due.length} 项</summary><div className="stack">{due.slice(0,30).map(x=><p key={x.source+':'+x.days}>{x.due} · {x.days} 日复测{x.due>localDate()?'（尚未到期）':''}</p>)}</div></details>
 </>:null}
 {mode==='evidence'?<>
 <SkillMap attempts={hub.attempts} events={events}/>
 <LearningExperiment />
 <div className="panel stack"><h2>看表现，而不只看次数</h2><p>{hub.attempts.length} 条词汇/复述尝试 · {events.length} 条专项练习</p>
 {(['input','output','focus','fluency'] as const).map((strand,i)=>{const subset=events.filter(x=>x.strand===strand);return <div className="hook-box" key={strand}><strong>{['意义输入','意义输出','语言形式','流利度'][i]}</strong><p>{subset.length} 次 · {Math.round(subset.reduce((n,x)=>n+x.duration_ms,0)/60000)} 分钟</p></div>;})}
 {[1,7,30].map(day=>{const trials=events.filter(x=>x.activity==='delayed'&&x.delay_days===day&&x.hints===0);return <p key={day}>{day} 日无提示召回：{trials.length?trials.filter(x=>x.correctness==='correct').length+' / '+trials.length:'尚无测量'}</p>;})}
 <p>AI 候选反馈 {hub.extension.tutor?.length??0} 条，用户标记待核对 {hub.extension.tutor?.filter(x=>x.flagged).length??0} 条（标记比例不等于实际错误率）。</p><p>自评量表、提示后回答和立即重建与延迟无提示成绩分开解释。样本少时不能推断学习方法的因果效果。</p>
 <button className="secondary-button" disabled={busy||!profile.researchConsent} onClick={()=>action(async()=>saveBackupFile(await exportResearch()))}>导出匿名研究指标</button><p>需先在学习计划中明确同意；导出不会包含原回答、目标词或密钥。</p></div>
 {(hub.extension.tutor??[]).slice(-20).reverse().map(t=><details className="fold" key={t.id}><summary>{t.agent==='human_review'?'人工产出核对':t.agent==='content_review'?'词条修订记录':'AI 候选反馈'} · {t.flagged?'待核对':t.model_id==='human'?'已记录':'未审核'}</summary><div className="stack"><small>{t.agent} · {t.model_id} · {t.prompt_version}</small><p style={{whiteSpace:'pre-wrap'}}>{t.output}</p></div></details>)}
 {events.slice(-20).reverse().map(x=><details className="fold" key={x.id}><summary>{labels[x.activity]}<span>{new Date(x.created_at).toLocaleDateString()}</span></summary><div className="stack"><p>{x.prompt}</p><p>{x.response}</p>{["writing","reading","speaking","mistake"].includes(x.activity)?<HumanReview eventId={x.id}/>:null}{x.audio_data?<audio controls src={x.audio_data}/>:null}<small>提示 {x.hints} 次 · {Math.round(x.duration_ms/1000)} 秒 · {x.scoring_version} · {x.correctness}</small></div></details>)}
 </>:null}
 {message?<p role="status" className="hook-box">{message}</p>:null}
 </section>;
}
