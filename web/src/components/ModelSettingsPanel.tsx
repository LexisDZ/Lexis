'use client';
import { useEffect, useRef, useState } from 'react';
import { AGENTS, API_FORMATS, defaultRoutingConfig, type RoutingConfig, type ModelProfile } from '@/lib/model-router';
import { isNativeModelStorage, loadModelConfig, resetModelConfig, saveModelConfig } from '@/lib/model-connection';
import { AiAssistantPanel } from './AiAssistantPanel';
const labels = { openai_chat: 'OpenAI Chat / 兼容接口', openai_responses: 'OpenAI Responses', anthropic: 'Anthropic Messages', gemini: 'Gemini generateContent', ollama: 'Ollama Chat' };
export function ModelSettingsPanel() {
  const [config, setConfig] = useState<RoutingConfig>(defaultRoutingConfig);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [resetConfirm, setResetConfirm] = useState(false);
  const lock = useRef(false);
  useEffect(() => { let active = true; loadModelConfig().then((value) => { if (active) setConfig(value); }).catch(() => { if (active) setMessage('模型配置无法读取，请清除配置后重设；学习记录不受影响。'); }).finally(() => { if (active) setBusy(false); }); return () => { active = false; }; }, []);
  function update(id: string, patch: Partial<ModelProfile>) { setConfig((value) => ({ ...value, models: value.models.map((item) => item.id === id ? { ...item, ...patch } : item) })); }
  async function save() {
    if (lock.current) return; lock.current = true; setBusy(true); setMessage('');
    try { await saveModelConfig(config); setConfig(await loadModelConfig()); setMessage('模型配置已保存。'); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : '保存失败。'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function reset() {
    if (lock.current) return; lock.current = true; setBusy(true);
    try { await resetModelConfig(); setConfig(defaultRoutingConfig()); setResetConfirm(false); setMessage('模型配置和密钥已清除，学习记录保留。'); }
    catch { setMessage('清除失败。'); } finally { lock.current = false; setBusy(false); }
  }
  return <div className="stack model-settings"><section className="panel stack"><h2>你的 AI 助手</h2>
    <p>{isNativeModelStorage() ? '手机加密保存模型配置和密钥，学习备份不包含密钥。' : '浏览器仅在当前页面内存中保存配置与密钥，刷新后需重新填写；服务需允许浏览器跨域请求。'}</p>
    <label><input type="checkbox" aria-label="启用联网 AI" disabled={busy} checked={config.enabled} onChange={(event) => setConfig({ ...config, enabled: event.target.checked })} />启用联网 AI</label>
    <p>启用后，进入练习会把备选新词及释义、本轮要复习的单词和学习计划（目标、兴趣、程度等）发给背词规划 Agent，由它挑今天的新词；新词快用完或有查词加入的词时，还会把目标、兴趣、程度和已有词发给练习材料 Agent 选新词（可在词库关闭）。阅读生成发送目标与近期词条。点单词查释义用本机词典，不联网；双击句子会把这一句发给翻译 Agent，点“AI 讲解”会发送所选文字及当前句。失败回退可能使用另一服务。</p>
    {config.models.map((profile) => <details key={profile.id} className="fold model-fold"><summary><span>{profile.name}<br /><small>{profile.model || '尚未配置'} · {labels[profile.format]}</small></span></summary><fieldset className="stack"><legend className="sr-only">{profile.name}</legend>
      <label>显示名称<input aria-label={profile.id + ' 名称'} value={profile.name} disabled={busy} onChange={(event) => update(profile.id, { name: event.target.value })} /></label>
      <label>API 格式<select aria-label={profile.id + ' API格式'} value={profile.format} disabled={busy} onChange={(event) => update(profile.id, { format: event.target.value as ModelProfile['format'] })}>{API_FORMATS.map((format) => <option key={format} value={format}>{labels[format]}</option>)}</select></label>
      <label>API 基础地址<input aria-label={profile.id + ' 地址'} placeholder="https://服务域名/v1" value={profile.baseUrl} disabled={busy} onChange={(event) => update(profile.id, { baseUrl: event.target.value.trim(), hasKey: false })} /></label>
      <label>模型名<input aria-label={profile.id + ' 模型'} value={profile.model} disabled={busy} onChange={(event) => update(profile.id, { model: event.target.value })} /></label>
      <label>API Key<input aria-label={profile.id + ' 密钥'} type="password" autoComplete="off" value={profile.apiKey ?? ''} disabled={busy} placeholder={profile.hasKey ? '已保存；留空保持（地址不变时）' : '无鉴权服务可留空'} onChange={(event) => update(profile.id, { apiKey: event.target.value })} /></label>
      <label><input type="checkbox" checked={!!profile.allowInsecure} disabled={busy} onChange={(event) => update(profile.id, { allowInsecure: event.target.checked })} />允许无密钥的本地 HTTP（文本不加密）</label>
      <button className="secondary-button" disabled={busy || config.models.length <= 1 || config.mainModelId === profile.id || AGENTS.some((agent) => config.routes[agent.id] === profile.id)} onClick={() => setConfig({ ...config, models: config.models.filter((item) => item.id !== profile.id) })}>删除此模型</button>
    </fieldset></details>)}
    <button className="secondary-button" disabled={busy || config.models.length >= 10} onClick={() => setConfig({ ...config, models: [...config.models, { id: crypto.randomUUID(), name: '专用模型', format: 'openai_chat', baseUrl: '', model: '' }] })}>添加模型</button>
    <label>主模型<select aria-label="主模型" disabled={busy} value={config.mainModelId} onChange={(event) => setConfig({ ...config, mainModelId: event.target.value })}>{config.models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <details className="fold"><summary>任务与模型分配</summary><div className="stack">{AGENTS.map((agent) => <label key={agent.id}>{agent.name}<select aria-label={agent.name + ' 路由'} disabled={busy} value={config.routes[agent.id]} onChange={(event) => setConfig({ ...config, routes: { ...config.routes, [agent.id]: event.target.value } })}>{config.models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>)}</div></details>
    <p>翻译、词汇提示、句子简化默认走轻量模型，其余走主模型。任何专用模型超时、HTTP 错误、空回答或响应异常都会转主模型一次；主模型不会循环重试。</p>
    <div className="model-actions"><button className="primary-button" disabled={busy} onClick={save}>保存模型配置</button></div>
    <button className="secondary-button" disabled={busy} onClick={() => setResetConfirm(true)}>清除模型配置和密钥</button>
    {resetConfirm ? <div><p>确认清除全部模型设置？学习记录不会删除。</p><button disabled={busy} onClick={reset}>确认清除模型配置</button><button disabled={busy} onClick={() => setResetConfirm(false)}>取消</button></div> : null}
    {message ? <p role="status">{message}</p> : null}
    </section><AiAssistantPanel /></div>;
}
