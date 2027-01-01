import { Capacitor, registerPlugin } from '@capacitor/core';
import { defaultRoutingConfig, modelNames, modelsEndpoint, routeTask, validateConfig, upgradeAgentRoutes, type AgentId, type ModelProfile, type Picture, type RoutingConfig, type ModelTransport } from './model-router';
import { countUsage } from './model-usage';
const native = registerPlugin<{
  load(): Promise<{ config: RoutingConfig | null }>;
  save(options: { config: RoutingConfig }): Promise<void>;
  reset(): Promise<void>;
  post(options: { profileId: string; body: string; timeoutMs: number }): Promise<{ data: string }>;
  models(options: { model: ModelProfile }): Promise<{ data: string }>;
}>('ModelGateway');
let sessionConfig = defaultRoutingConfig();
function publicConfig(config: RoutingConfig): RoutingConfig {
  return { ...structuredClone(config), models: config.models.map(({ apiKey, ...model }) => ({ ...model, hasKey: !!apiKey })) };
}
export async function loadModelConfig(): Promise<RoutingConfig> {
  if (Capacitor.isNativePlatform()) return upgradeAgentRoutes((await native.load()).config ?? defaultRoutingConfig());
  return upgradeAgentRoutes(publicConfig(sessionConfig));
}
export async function saveModelConfig(config: RoutingConfig): Promise<void> {
  config = validateConfig(config);
  if (Capacitor.isNativePlatform()) { await native.save({ config }); return; }
  sessionConfig = { ...structuredClone(config), models: config.models.map((model) => {
    const previous = sessionConfig.models.find((item) => item.id === model.id);
    return { ...model, apiKey: model.apiKey || (previous?.baseUrl === model.baseUrl ? previous.apiKey : '') };
  }) };
}
export async function resetModelConfig(): Promise<void> {
  if (Capacitor.isNativePlatform()) await native.reset();
  sessionConfig = defaultRoutingConfig();
}
const transport: ModelTransport = async (profile, request, signal, timeoutMs) => {
  if (Capacitor.isNativePlatform()) return JSON.parse((await native.post({ profileId: profile.id, body: JSON.stringify(request.body), timeoutMs })).data);
  const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const text = await response.text();
  if (text.length > 2 * 1024 * 1024) throw Error('模型响应过大。');
  return JSON.parse(text);
};
export async function runAgent(agent: AgentId, input: string, check?: (text:string)=>boolean, timeoutMs = 40000, picture?: Picture) {
  const config = Capacitor.isNativePlatform() ? await loadModelConfig() : structuredClone(sessionConfig);
  return routeTask(config, agent, input, transport, timeoutMs, check, { picture, onUsage: countUsage });
}
/** Asks the service which models this key can use, before anything is saved. The key goes only to that service. */
export async function listModels(profile: ModelProfile): Promise<string[]> {
  if (Capacitor.isNativePlatform()) return modelNames(profile.format, JSON.parse((await native.models({ model: profile })).data));
  const stored = sessionConfig.models.find((item) => item.id === profile.id), key = profile.apiKey || (stored?.baseUrl === profile.baseUrl ? stored.apiKey : '') || '';
  const headers: Record<string, string> = {};
  if (profile.format === 'anthropic') { headers['anthropic-version'] = '2023-06-01'; if (key) headers['x-api-key'] = key; }
  else if (key && profile.format === 'gemini') headers['x-goog-api-key'] = key;
  else if (key) headers.Authorization = 'Bearer ' + key;
  const response = await fetch(modelsEndpoint(profile), { headers, redirect: 'error', credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw Error('HTTP ' + response.status);
  return modelNames(profile.format, await response.json());
}
export const isNativeModelStorage = () => Capacitor.isNativePlatform();
