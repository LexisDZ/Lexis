'use client';
import { useRef, useState } from 'react';
import { AGENTS, type AgentId, type RoutedResult } from '@/lib/model-router';
import { runAgent } from '@/lib/model-connection';
export function AiAssistantPanel({ selectedText }: { selectedText?: string }) {
  const [agent, setAgent] = useState<AgentId>('translation');
  const [input, setInput] = useState('');
  const [result, setResult] = useState<RoutedResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setResult(null);
    try { setResult(await runAgent(agent, selectedText ?? input)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : '请求失败。'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="panel stack"><h3>AI 陪练</h3>
    <p>点击运行后，仅发送本次输入；专用模型失败时会将同一输入交给主模型。需要网络，不影响本地复习。</p>
    <label>Agent<select aria-label="AI Agent" value={agent} disabled={busy} onChange={(event) => { setAgent(event.target.value as AgentId); setResult(null); }}>
      {AGENTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    {selectedText === undefined ? <label>本次输入<textarea aria-label="AI 输入" maxLength={12000} rows={5} value={input} disabled={busy} onChange={(event) => setInput(event.target.value)} /></label> : <p>{selectedText}</p>}
    <button className="primary-button" disabled={busy || !(selectedText ?? input).trim()} onClick={run}>{busy ? 'AI 处理中…' : '运行 AI 任务'}</button>
    {result ? <div role="status"><p>{result.usedFallback ? '已自动转主模型' : '使用模型'}：{result.modelName}</p><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.text}</p><small>模型生成内容，请核对；不会修改评分或复习日期。</small></div> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
