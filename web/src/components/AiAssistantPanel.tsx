'use client';
import { useRef, useState } from 'react';
import { AGENTS, type AgentId, type RoutedResult } from '@/lib/model-router';
import { runAgent } from '@/lib/model-connection';
import { saveTutor, flagTutor } from '@/lib/learning-hub';
import { parseTutorFeedback, type TutorFeedback } from '@/lib/tutor-feedback';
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
  return <section className="panel ai-assistant"><h3>AI 陪练</h3>
    <p>点击运行后，仅发送本次输入；专用模型失败时会将同一输入交给主模型。需要网络，不影响本地复习。</p>
    <label>Agent<select aria-label="AI Agent" value={agent} disabled={busy} onChange={(event) => { setAgent(event.target.value as AgentId); setResult(null); }}>
      {AGENTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    {selectedText === undefined ? <label>本次输入<textarea aria-label="AI 输入" maxLength={12000} rows={5} value={input} disabled={busy} onChange={(event) => setInput(event.target.value)} /></label> : <p>{selectedText}</p>}
    <button className="primary-button" disabled={busy || !(selectedText ?? input).trim()} onClick={run}>{busy ? 'AI 处理中…' : '运行 AI 任务'}</button>
    {result ? <div role="status" className="stack"><p>{result.usedFallback ? '已自动转主模型' : '使用模型'}：{result.modelName}</p>{feedback?<><p>{feedback.feedback}</p><blockquote>{feedback.evidence_quote}</blockquote><p>仍需核对：{feedback.uncertainty}</p><div className="hook-box">接下来：{feedback.next_task}</div></>:<p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.text}</p>}<small>候选反馈已记录模型与提示版本，不会修改评分或复习日期。</small>{savedId?<button className="secondary-button" disabled={flagged} onClick={async()=>{try{await flagTutor(savedId);setFlagged(true);}catch{setError('标记未保存，请重试。');}}}>{flagged?'已标记待核对':'这条反馈可能有误'}</button>:null}</div> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
