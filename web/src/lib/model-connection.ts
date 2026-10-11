import { Capacitor, registerPlugin } from '@capacitor/core';
import { defaultRoutingConfig, routeTask, validateConfig, upgradeAgentRoutes, type AgentId, type RoutingConfig, type ModelTransport } from './model-router';
const native = registerPlugin<{
  load(): Promise<{ config: RoutingConfig | null }>;
  save(options: { config: RoutingConfig }): Promise<void>;
  reset(): Promise<void>;
  post(options: { profileId: string; body: string }): Promise<{ data: string }>;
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
const transport: ModelTransport = async (profile, request, signal) => {
  if (Capacitor.isNativePlatform()) return JSON.parse((await native.post({ profileId: profile.id, body: JSON.stringify(request.body) })).data);
  const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw Error('模型 HTTP 请求失败。');
  const text = await response.text();
  if (text.length > 2 * 1024 * 1024) throw Error('模型响应过大。');
  return JSON.parse(text);
};
export async function runAgent(agent: AgentId, input: string, check?: (text:string)=>boolean) {
  const config = Capacitor.isNativePlatform() ? await loadModelConfig() : structuredClone(sessionConfig);
  return routeTask(config, agent, input, transport, 40000, check);
}
export const isNativeModelStorage = () => Capacitor.isNativePlatform();
