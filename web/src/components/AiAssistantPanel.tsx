'use client';
import { useRef, useState } from 'react';
import type { AgentId, RoutedResult } from '@/lib/model-router';
import { runAgent } from '@/lib/model-connection';
import { saveTutor, flagTutor } from '@/lib/learning-hub';
import { parseTutorFeedback, type TutorFeedback } from '@/lib/tutor-feedback';
/** What can be done with a passage; everything else is asked in the agent's own screen. */
const JOBS: ReadonlyArray<{ id: AgentId; name: string }> = [{ id: 'translation', name: '翻译' }, { id: 'sentence_simplifier', name: '说得更简单' }, { id: 'reading_tutor', name: '讲解' }];
export function AiAssistantPanel({ selectedText }: { selectedText?: string }) {
  const [agent, setAgent] = useState<AgentId>('translation');
  const [input, setInput] = useState('');
  const [result, setResult] = useState<RoutedResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [feedback, setFeedback] = useState<TutorFeedback|null>(null);
  const [savedId, setSavedId] = useState('');
  const [flagged, setFlagged] = useState(false);
  async function run() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setResult(null); setFeedback(null); setSavedId(''); setFlagged(false);
    try {
      const original=selectedText??input;
      const structured=['feedback_interpreter','reading_tutor'].includes(agent);
      const prompt=structured?original+'\nReturn only JSON: {"feedback":"concise feedback","evidence_quote":"exact quote from learner input above","uncertainty":"limits of this judgement","next_task":"one repair or transfer task"}.':original;
      const response=await runAgent(agent,prompt,structured?(text)=>{try{parseTutorFeedback(text,original);return true;}catch{return false;}}:undefined);
      if(structured)setFeedback(parseTutorFeedback(response.text,original));
      setResult(response);
      try {const saved=await saveTutor({agent,input:original,output:response.text,model_id:response.modelId,prompt_version:structured?'tutor-json-v1':'agent-text-v1'});setSavedId(saved.id);}catch{setError('回答已获得，但本机记录未保存。请先备份并检查存储空间。');}
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : '请求失败。'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="ai-assistant">
    <div className="segmented" role="group" aria-label="让 AI 做什么">{JOBS.map((job) => <button key={job.id} aria-pressed={agent === job.id} disabled={busy} onClick={() => { setAgent(job.id); setResult(null); }}>{job.name}</button>)}</div>
    {selectedText === undefined ? <label>英文内容<textarea aria-label="AI 输入" maxLength={12000} rows={5} value={input} disabled={busy} onChange={(event) => setInput(event.target.value)} /></label> : <p>{selectedText}</p>}
    <button className="primary-button" disabled={busy || !(selectedText ?? input).trim()} onClick={run}>{busy ? '稍等…' : '发送'}</button>
    {result ? <div role="status" className="stack"><p>{result.usedFallback ? '换主模型后成功' : '模型'}：{result.modelName}</p>{feedback?<><p>{feedback.feedback}</p><blockquote>{feedback.evidence_quote}</blockquote><p>不确定的地方：{feedback.uncertainty}</p><div className="hook-box">接下来：{feedback.next_task}</div></>:<p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.text}</p>}<small>AI 的回答没有人工核对，不会影响复习安排。</small>{savedId?<button className="secondary-button" disabled={flagged} onClick={async()=>{try{await flagTutor(savedId);setFlagged(true);}catch{setError('标记未保存，请重试。');}}}>{flagged?'已标记':'这条好像不对'}</button>:null}</div> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
