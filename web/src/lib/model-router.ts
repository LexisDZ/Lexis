export const API_FORMATS = ['openai_chat', 'openai_responses', 'anthropic', 'gemini', 'ollama'] as const;
export type ApiFormat = typeof API_FORMATS[number];
export const AGENTS = [
  { id: 'vocabulary_planner', name: '背词规划', light: false, instruction: "Choose today's new words from the supplied list, following the supplied policy. Return requested JSON only. Never invent words, morphology or etymology, and never change due dates or grades." },
  { id: 'reading_author', name: '阅读创作', light: false, instruction: 'Create original learner-appropriate English reading material and evidence-based tasks. Follow the JSON contract. Never claim a published source, validated level or proven learning effect.' },
  { id: 'translation', name: '翻译', light: true, instruction: 'Translate the supplied English into natural Chinese. Return only the translation.' },
  { id: 'vocabulary_hint', name: '词汇提示', light: true, instruction: 'Explain the supplied vocabulary briefly in Chinese with one English example. Mark uncertainty.' },
  { id: 'sentence_simplifier', name: '句子简化', light: true, instruction: 'Rewrite the supplied English in simpler English, preserving meaning. Return only the rewrite.' },
  { id: 'reading_tutor', name: '阅读讲解', light: false, instruction: 'Explain the supplied English in Chinese, covering meaning, structure and one retelling exercise.' },
  { id: 'content_compiler', name: '练习材料', light: false, instruction: 'Propose useful English words or write study entries as the task says. Return requested JSON only. Never invent sources, frequency, levels or etymology.' },
  { id: 'feedback_interpreter', name: '回答反馈', light: false, instruction: 'Give concise feedback on the supplied learner answer. Distinguish observed errors from uncertainty. Never declare mastery or change a schedule.' },
  { id: 'conversation_tutor', name: '对话陪练', light: false, instruction: 'Respond as an English conversation tutor. Give one useful correction and ask one follow-up question.' },
  { id: 'research_analyst', name: '学习分析', light: false, instruction: 'Analyze only the supplied learning observations. State limitations and hypotheses. Never infer proven learning gains or change learner state.' },
] as const;
export type AgentId = typeof AGENTS[number]['id'];
export interface ModelProfile {
  id: string; name: string; format: ApiFormat; baseUrl: string; model: string;
  apiKey?: string; hasKey?: boolean; allowInsecure?: boolean;
}
export interface RoutingConfig { schema: 1; enabled: boolean; mainModelId: string; models: ModelProfile[]; routes: Record<AgentId, string>; }
export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
export type WireRequest = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
export type ModelTransport = (profile: ModelProfile, request: WireRequest, signal: AbortSignal) => Promise<unknown>;
export function defaultRoutingConfig(): RoutingConfig {
  return { schema: 1, enabled: false, mainModelId: 'main', models: [
    { id: 'main', name: '主模型', format: 'openai_chat', baseUrl: '', model: '' },
    { id: 'light', name: '轻量模型', format: 'openai_chat', baseUrl: '', model: '' },
  ], routes: Object.fromEntries(AGENTS.map((agent) => [agent.id, agent.light ? 'light' : 'main'])) as Record<AgentId, string> };
}
export function validateConfig(value: RoutingConfig): RoutingConfig {
  value = upgradeAgentRoutes(value);
  if (value.schema !== 1 || typeof value.enabled !== 'boolean' || !Array.isArray(value.models) || value.models.length < 1 || value.models.length > 10) throw Error('模型配置格式无效。');
  const ids = new Set<string>();
  for (const model of value.models) {
    if (!/^[a-zA-Z0-9_-]{1,60}$/.test(model.id) || ids.has(model.id) || !API_FORMATS.includes(model.format) || typeof model.name !== 'string' || !model.name.trim() || model.name.length > 100 || typeof model.model !== 'string' || model.model.length > 200 || typeof model.baseUrl !== 'string' || model.baseUrl.length > 2000 || /[\r\n]/.test(model.apiKey ?? '') || (model.apiKey?.length ?? 0) > 4096) throw Error('模型名称、地址或密钥格式无效。');
    ids.add(model.id);
    if (model.baseUrl) {
      const url = new URL(model.baseUrl);
      if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && model.allowInsecure && !model.apiKey && !model.hasKey))) throw Error('使用 HTTPS；无密钥的本地 HTTP 需明确启用。');
    }
  }
  if (!ids.has(value.mainModelId) || !value.routes || AGENTS.some((agent) => !ids.has(value.routes[agent.id]))) throw Error('每个 Agent 和主模型都必须指向现有模型。');
  const main = value.models.find((model) => model.id === value.mainModelId)!;
  if (value.enabled && (!main.baseUrl || !main.model.trim())) throw Error('启用 AI 前，请填写主模型地址和模型名。');
  return structuredClone(value);
}
export function upgradeAgentRoutes(value: RoutingConfig): RoutingConfig {
  if(!value || !value.routes) return value;
  return {...value,routes:{...value.routes,vocabulary_planner:value.routes.vocabulary_planner??value.mainModelId,reading_author:value.routes.reading_author??value.mainModelId}};
}
export function endpoint(profile: ModelProfile): string {
  let base = profile.baseUrl.replace(/\/+$/, '');
  switch (profile.format) {
    case 'openai_chat': return base.endsWith('/chat/completions') ? base : base + '/chat/completions';
    case 'openai_responses': return base.endsWith('/responses') ? base : base + '/responses';
    case 'anthropic': return base.endsWith('/messages') ? base : base + (base.endsWith('/v1') ? '/messages' : '/v1/messages');
    case 'ollama': return base.endsWith('/api/chat') ? base : base + (base.endsWith('/api') ? '/chat' : '/api/chat');
    case 'gemini':
      if (!/\/v1(beta)?$/.test(base)) base += '/v1beta';
      return base + '/models/' + encodeURIComponent(profile.model.replace(/^models\//, '')) + ':generateContent';
  }
}
export function wireRequest(profile: ModelProfile, messages: Message[]): WireRequest {
  if (!profile.baseUrl || !profile.model.trim()) throw Error('该模型未配置。');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const system = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n');
  const turns = messages.filter((message) => message.role !== 'system');
  let body: Record<string, unknown>;
  switch (profile.format) {
    case 'anthropic':
      headers['anthropic-version'] = '2023-06-01';
      if (profile.apiKey) headers['x-api-key'] = profile.apiKey;
      body = { model: profile.model, system, messages: turns, max_tokens: 2048, stream: false }; break;
    case 'gemini':
      if (profile.apiKey) headers['x-goog-api-key'] = profile.apiKey;
      body = { systemInstruction: { parts: [{ text: system }] }, contents: turns.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] })), generationConfig: { maxOutputTokens: 2048 } }; break;
    case 'openai_responses':
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      body = { model: profile.model, instructions: system, input: turns, max_output_tokens: 2048, store: false, stream: false }; break;
    case 'ollama':
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      body = { model: profile.model, messages, stream: false, options: { num_predict: 2048 } }; break;
    default:
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      // Omit temperature/token options for compatibility with reasoning models.
      body = { model: profile.model, messages, stream: false };
  }
  return { url: endpoint(profile), headers, body };
}
type Json = Record<string, any>; // Provider envelopes differ; validate before returning text.
export function responseText(format: ApiFormat, raw: unknown): string {
  const data = raw as Json;
  if (!data || typeof data !== 'object' || data.error) throw Error('模型返回错误。');
  let text: unknown;
  if (format === 'openai_chat') {
    const choice = data.choices?.[0];
    if (!choice || (choice.finish_reason && choice.finish_reason !== 'stop') || choice.message?.refusal) throw Error('模型未完成文本回答。');
    text = choice.message?.content;
  } else if (format === 'openai_responses') {
    if (data.status !== 'completed') throw Error('模型回答未完成。');
    const blocks = (data.output ?? []).filter((item: Json) => item.type === 'message').flatMap((item: Json) => item.content ?? []);
    if (blocks.some((block: Json) => block.type === 'refusal')) throw Error('模型拒绝回答。');
    text = blocks.filter((block: Json) => block.type === 'output_text').map((block: Json) => block.text).join('\n');
  } else if (format === 'anthropic') {
    if (data.stop_reason && !['end_turn', 'stop_sequence'].includes(data.stop_reason)) throw Error('模型回答未完成。');
    text = (data.content ?? []).filter((block: Json) => block.type === 'text').map((block: Json) => block.text).join('\n');
  } else if (format === 'gemini') {
    const candidate = data.candidates?.[0];
    if (!candidate || candidate.finishReason !== 'STOP') throw Error('模型回答被阻止或未完成。');
    text = (candidate.content?.parts ?? []).filter((part: Json) => typeof part.text === 'string' && !part.thought).map((part: Json) => part.text).join('\n');
  } else {
    if (data.done !== true || data.done_reason === 'length') throw Error('模型回答未完成。');
    text = data.message?.content;
  }
  if (typeof text !== 'string' || !text.trim() || text.length > 50000) throw Error('模型返回空白或异常文本。');
  return text.trim();
}
export interface RoutedResult { text: string; modelId: string; modelName: string; usedFallback: boolean; model?:string; apiFormat?:string; }
export async function routeTask(config: RoutingConfig, agentId: AgentId, input: string, transport: ModelTransport, timeoutMs = 40000, check: (text: string) => boolean = () => true): Promise<RoutedResult> {
  config = validateConfig(config);
  const agent = AGENTS.find((item) => item.id === agentId);
  if (!agent || !input.trim() || input.length > 12000) throw Error('请选择任务并输入不超过 12000 字的文本。');
  if (!config.enabled) throw Error('AI 未启用；本地练习仍然可用。');
  const primary = config.routes[agentId];
  const ids = [...new Set([primary, config.mainModelId])];
  for (let index = 0; index < ids.length; index++) {
    const profile = config.models.find((model) => model.id === ids[index])!;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const request = wireRequest(profile, [{ role: 'system', content: agent.instruction }, { role: 'user', content: input }]);
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('模型超时。')); }, timeoutMs); });
      const raw = await Promise.race([transport(profile, request, controller.signal), timeout]);
      const text = responseText(profile.format, raw);
      if (!check(text)) throw Error('回答未通过任务格式检查。');
      return { text, modelId: profile.id, modelName: profile.name, usedFallback: index > 0, model:profile.model, apiFormat:profile.format };
    } catch {
      if (index === ids.length - 1) throw Error('AI 暂不可用，请检查网络、额度或模型设置。本机学习记录不受影响。');
    } finally { if (timer) clearTimeout(timer); }
  }
  throw Error('AI 暂不可用。');
}
