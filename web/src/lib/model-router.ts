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
  { id: 'research_analyst', name: '学习分析', light: false, instruction: 'Analyze only the supplied learning observations. State limitations and hypotheses. Return JSON only when the task asks for it. Never infer proven learning gains, invent numbers or change grades and due dates.' },
  { id: 'coach', name: '学习助手', light: false, instruction: 'You are the learning agent inside an English-learning app for a Chinese speaker. You talk with the learner and act through the listed tools only. Follow the JSON contract exactly. Never claim to have done something you did not do with a tool, and never change grades or review dates.' },
] as const;
export type AgentId = typeof AGENTS[number]['id'];
export interface ModelProfile {
  id: string; name: string; format: ApiFormat; baseUrl: string; model: string;
  apiKey?: string; hasKey?: boolean; allowInsecure?: boolean;
}
export interface RoutingConfig { schema: 1; enabled: boolean; mainModelId: string; models: ModelProfile[]; routes: Record<AgentId, string>; }
/** A photo to read, as base64 without the data-URL head. */
export interface Picture { mime: string; data: string; }
export type Message = { role: 'system' | 'user' | 'assistant'; content: string; picture?: Picture };
export type WireRequest = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
export type ModelTransport = (profile: ModelProfile, request: WireRequest, signal: AbortSignal, timeoutMs: number) => Promise<unknown>;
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
  // An agent added after this configuration was saved starts on the main model; stored mappings stay as they are.
  return {...value,routes:{...Object.fromEntries(AGENTS.map(agent=>[agent.id,value.mainModelId])),...value.routes} as RoutingConfig['routes']};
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
/** The address that lists what a key can use. */
export function modelsEndpoint(profile: Pick<ModelProfile, 'format' | 'baseUrl'>): string {
  const base = profile.baseUrl.replace(/\/+$/, '');
  switch (profile.format) {
    case 'anthropic': return base.replace(/\/messages$/, '').replace(/\/v1$/, '') + '/v1/models';
    case 'gemini': return (/\/v1(beta)?$/.test(base) ? base : base + '/v1beta') + '/models';
    case 'ollama': return base.replace(/\/chat$/, '').replace(/\/api$/, '') + '/api/tags';
    default: return base.replace(/\/(chat\/completions|responses)$/, '') + '/models';
  }
}
const NOT_CHAT = /embed|tts|whisper|audio|realtime|transcri|speech|image|vision-|dall|moderation|rerank|sora|veo|imagen|babbage|davinci|aqa/i;
/** Model names a service offers for text, the quick everyday ones first. Only names from the answer, none from here. */
export function modelNames(format: ApiFormat, raw: unknown): string[] {
  const data = raw as Json, list: Json[] = format === 'gemini' || format === 'ollama' ? data?.models : data?.data;
  if (!Array.isArray(list)) throw Error('没有拿到模型列表。');
  const everyday = (name: string) => Number(/chat|flash|mini|haiku|turbo|lite|sonnet/i.test(name)) - Number(/reason|think|pro|opus|codex|search|preview|exp/i.test(name));
  return list.filter((item) => format !== 'gemini' || !Array.isArray(item?.supportedGenerationMethods) || item.supportedGenerationMethods.includes('generateContent'))
    .map((item) => ({ name: String((format === 'ollama' || format === 'gemini' ? item?.name : item?.id) ?? '').replace(/^models\//, ''), at: Number(item?.created) || Date.parse(item?.created_at ?? '') / 1000 || 0 }))
    .filter(({ name }) => name && name.length <= 200 && !NOT_CHAT.test(name))
    .sort((a, b) => everyday(b.name) - everyday(a.name) || b.at - a.at || a.name.localeCompare(b.name)).map(({ name }) => name).slice(0, 200);
}
/** Long enough for a dozen word entries, also from models that think before they answer. */
const MAX_OUTPUT = 8192;
export function wireRequest(profile: ModelProfile, messages: Message[]): WireRequest {
  if (!profile.baseUrl || !profile.model.trim()) throw Error('该模型未配置。');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const system = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n');
  const turns = messages.filter((message) => message.role !== 'system');
  /** Plain text stays a plain string, so services that know nothing about pictures see what they always saw. */
  const content = (message: Message, text: (value: string) => Json, picture: (value: Picture) => Json) => message.picture ? [picture(message.picture), text(message.content)] : message.content;
  const dataUrl = (picture: Picture) => `data:${picture.mime};base64,${picture.data}`;
  let body: Record<string, unknown>;
  switch (profile.format) {
    case 'anthropic':
      headers['anthropic-version'] = '2023-06-01';
      if (profile.apiKey) headers['x-api-key'] = profile.apiKey;
      body = { model: profile.model, system, messages: turns.map((message) => ({ role: message.role, content: content(message, (text) => ({ type: 'text', text }), ({ mime, data }) => ({ type: 'image', source: { type: 'base64', media_type: mime, data } })) })), max_tokens: MAX_OUTPUT, stream: false }; break;
    case 'gemini':
      if (profile.apiKey) headers['x-goog-api-key'] = profile.apiKey;
      body = { systemInstruction: { parts: [{ text: system }] }, contents: turns.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [...(message.picture ? [{ inlineData: { mimeType: message.picture.mime, data: message.picture.data } }] : []), { text: message.content }] })), generationConfig: { maxOutputTokens: MAX_OUTPUT } }; break;
    case 'openai_responses':
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      body = { model: profile.model, instructions: system, input: turns.map((message) => ({ role: message.role, content: content(message, (text) => ({ type: 'input_text', text }), (picture) => ({ type: 'input_image', image_url: dataUrl(picture) })) })), max_output_tokens: MAX_OUTPUT, store: false, stream: false }; break;
    case 'ollama':
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      body = { model: profile.model, messages: messages.map(({ role, content: text, picture }) => ({ role, content: text, ...(picture ? { images: [picture.data] } : {}) })), stream: false, options: { num_predict: MAX_OUTPUT } }; break;
    default:
      if (profile.apiKey) headers.Authorization = 'Bearer ' + profile.apiKey;
      // Omit temperature/token options for compatibility with reasoning models.
      body = { model: profile.model, messages: messages.map((message) => ({ role: message.role, content: content(message, (text) => ({ type: 'text', text }), (picture) => ({ type: 'image_url', image_url: { url: dataUrl(picture) } })) })), stream: false };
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
export interface Usage { input: number; output: number; }
/** What the service says it counted; null when it says nothing. */
export function usageOf(format: ApiFormat, raw: unknown): Usage | null {
  const data = raw as Json, count = (...values: unknown[]) => values.reduce<number>((sum, value) => sum + (Number.isFinite(value) ? Number(value) : 0), 0);
  const usage = format === 'gemini' ? { input: count(data?.usageMetadata?.promptTokenCount), output: count(data?.usageMetadata?.candidatesTokenCount, data?.usageMetadata?.thoughtsTokenCount) }
    : format === 'ollama' ? { input: count(data?.prompt_eval_count), output: count(data?.eval_count) }
    : format === 'openai_chat' ? { input: count(data?.usage?.prompt_tokens), output: count(data?.usage?.completion_tokens) }
    : { input: count(data?.usage?.input_tokens), output: count(data?.usage?.output_tokens) };
  return usage.input || usage.output ? usage : null;
}
/** What went wrong, as far as the service or the phone said so. Never the service's own words, which may hold the key. */
export function whyFailed(error: unknown): string {
  const text = error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? ''), status = Number(text.match(/HTTP\D{0,6}(\d{3})/)?.[1]);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '手机没有联网。连上网再试，本机的练习不受影响。';
  if (status === 401 || status === 403) return 'AI 服务不认这个密钥。去“设置 → AI 设置”检查一下。';
  if (status === 402) return 'AI 服务的余额不够了，充值后再试。';
  if (status === 429) return 'AI 服务说请求太多或额度用完了。等一会儿再试，还不行就看看余额。';
  if (status === 404) return 'AI 服务不认这个模型名或地址。去“设置 → AI 设置”重新选一个模型。';
  // Gemini answers a wrong key this way too.
  if (status === 400) return 'AI 服务没有接受这次请求，多半是密钥、模型名或地址有一个不对。去“设置 → AI 设置”检查一下。';
  if (status >= 500) return 'AI 服务那边出了问题，过一会儿再试。';
  if (text.includes('超时')) return 'AI 太久没有回应，再试一次。常常这样就换一个快一点的模型。';
  if (text.includes('格式检查')) return 'AI 答了，但格式不对，这次没用上。再试一次；总这样就换一个模型。';
  if (/连接失败|Failed to fetch|NetworkError|Load failed/i.test(text)) return '没有连上 AI 服务。检查一下网络和服务地址。';
  return '';
}
export interface RoutedResult { text: string; modelId: string; modelName: string; /** The model set for this task failed and the main one answered. An unfilled profile is not a failure. */ usedFallback: boolean; model?:string; apiFormat?:string; }
export interface RouteOptions { picture?: Picture; onUsage?: (usage: Usage | null) => void; }
export async function routeTask(config: RoutingConfig, agentId: AgentId, input: string, transport: ModelTransport, timeoutMs = 40000, check: (text: string) => boolean = () => true, options: RouteOptions = {}): Promise<RoutedResult> {
  config = validateConfig(config);
  const agent = AGENTS.find((item) => item.id === agentId);
  if (!agent || !input.trim() || input.length > 12000) throw Error('请选择任务并输入不超过 12000 字的文本。');
  if (!config.enabled) throw Error('AI 未启用；本地练习仍然可用。');
  const primary = config.routes[agentId];
  const filled = (id: string) => { const model = config.models.find((item) => item.id === id); return Boolean(model?.baseUrl && model.model.trim()); };
  const ids = [...new Set([primary, config.mainModelId])].filter((id) => id === config.mainModelId || filled(id));
  // Two requests at most: another model when the first one fails, or the same model again when only the form of its answer was wrong.
  let malformed = false, reason = '';
  for (let index = 0; index < 2; index++) {
    const id = ids[index] ?? (malformed ? ids[0] : ''), last = index === 1 || ids.length === 1;
    const profile = config.models.find((model) => model.id === id)!;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const request = wireRequest(profile, [{ role: 'system', content: agent.instruction }, { role: 'user', content: malformed && !ids[index] ? input + '\nYour previous answer did not follow the output contract. Return only what it asks for.' : input, ...(options.picture ? { picture: options.picture } : {}) }]);
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('模型超时。')); }, timeoutMs); });
      const raw = await Promise.race([transport(profile, request, controller.signal, timeoutMs), timeout]);
      options.onUsage?.(usageOf(profile.format, raw));
      const text = responseText(profile.format, raw);
      if (!check(text)) { malformed = true; throw Error('回答未通过任务格式检查。'); }
      return { text, modelId: profile.id, modelName: profile.name, usedFallback: id !== ids[0], model:profile.model, apiFormat:profile.format };
    } catch (error) {
      reason = whyFailed(error);
      if (last && !(index === 0 && malformed)) throw Error(options.picture && (!reason || /HTTP\D{0,6}(400|404|413|415|422)/.test(String((error as Error)?.message))) ? '这次没有读出照片里的字。请确认你连接的模型能看图片，或者把文字复制进来。' : reason || 'AI 暂不可用，请检查网络、额度或模型设置。本机学习记录不受影响。');
    } finally { if (timer) clearTimeout(timer); }
  }
  throw Error('AI 暂不可用。');
}
