import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
const source = ts.transpileModule(readFileSync(new URL('../src/lib/model-router.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
vm.runInNewContext(source, { exports: module.exports, module, structuredClone, URL, AbortController, setTimeout, clearTimeout });
const { wireRequest, responseText, defaultRoutingConfig, validateConfig, routeTask, AGENTS } = module.exports;
const good = (text = '有效回答') => ({ choices: [{ finish_reason: 'stop', message: { content: text } }] });
function config() { const value = defaultRoutingConfig(); value.enabled = true; value.models.forEach((model) => { model.baseUrl = 'https://example.invalid/v1'; model.model = model.id; }); return value; }
test('five formats construct protocol-specific URLs, authorization and bodies', () => {
  const messages = [{ role: 'system', content: 'system' }, { role: 'user', content: 'question' }];
  const base = { id: 'main', name: 'main', baseUrl: 'https://example.invalid', model: 'test-model', apiKey: 'fixture-secret' };
  for (const format of ['openai_chat', 'openai_responses', 'anthropic', 'gemini', 'ollama']) {
    const wire = wireRequest({ ...base, format }, messages);
    assert.ok(wire.url.startsWith(base.baseUrl));
    assert.ok(!wire.url.includes(base.apiKey));
    assert.ok(JSON.stringify(wire.body).includes('question'));
    if (format === 'anthropic') { assert.equal(wire.headers['x-api-key'], base.apiKey); assert.equal(wire.url, base.baseUrl + '/v1/messages'); }
    else if (format === 'gemini') { assert.equal(wire.headers['x-goog-api-key'], base.apiKey); assert.equal(wire.body.contents[0].role, 'user'); assert.ok(wire.url.endsWith('/v1beta/models/test-model:generateContent')); }
    else assert.equal(wire.headers.Authorization, 'Bearer ' + base.apiKey);
    if (format === 'openai_responses') assert.equal(wire.body.store, false);
    if (format === 'ollama') assert.equal(wire.body.stream, false);
  }
  assert.equal(wireRequest({ ...base, format: 'anthropic', baseUrl: base.baseUrl + '/v1' }, messages).url, base.baseUrl + '/v1/messages');
  assert.equal(wireRequest({ ...base, format: 'openai_chat', baseUrl: base.baseUrl + '/chat/completions' }, messages).url, base.baseUrl + '/chat/completions');
});
test('five response formats return text and discard reasoning blocks', () => {
  assert.equal(responseText('openai_chat', good()), '有效回答');
  assert.equal(responseText('openai_responses', { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'response' }] }] }), 'response');
  assert.equal(responseText('anthropic', { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: 'private' }, { type: 'text', text: 'answer' }] }), 'answer');
  assert.equal(responseText('gemini', { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thought', thought: true }, { text: 'answer' }] } }] }), 'answer');
  assert.equal(responseText('ollama', { done: true, message: { content: 'answer' } }), 'answer');
});
test('lightweight success avoids main; other agents use main by default', async () => {
  const value = config(), ids = [];
  const transport = async (profile) => { ids.push(profile.id); return good(); };
  assert.equal((await routeTask(value, 'translation', 'text', transport)).usedFallback, false);
  await routeTask(value, 'reading_tutor', 'text', transport);
  assert.deepEqual(ids, ['light', 'main']);
});
test('HTTP failures and malformed, empty, refused or truncated answers fall back once', async () => {
  for (const failure of [Error('HTTP 401'), Error('HTTP 429'), Error('HTTP 500'), Error('offline'), {}, good(''), { choices: [{ finish_reason: 'length', message: { content: 'truncated' } }] }, { choices: [{ message: { refusal: 'refused' } }] }, { error: 'provider-error' }]) {
    const ids = [];
    const result = await routeTask(config(), 'translation', 'input', async (profile) => { ids.push(profile.id); if (profile.id === 'light') { if (failure instanceof Error) throw failure; return failure; } return good(); });
    assert.equal(result.modelId, 'main'); assert.equal(result.usedFallback, true); assert.deepEqual(ids, ['light', 'main']);
  }
});
test('custom per-agent model can use another API and fall back to main', async () => {
  const value = config(); value.models.push({ id: 'custom', name: 'custom', format: 'gemini', baseUrl: 'https://example.invalid', model: 'x' }); value.routes.feedback_interpreter = 'custom';
  const ids = [];
  const result = await routeTask(value, 'feedback_interpreter', 'answer', async (profile) => { ids.push(profile.id); return profile.id === 'custom' ? { candidates: [{ finishReason: 'SAFETY' }] } : good(); });
  assert.deepEqual(ids, ['custom', 'main']); assert.equal(result.usedFallback, true);
});
test('timeout aborts lightweight and starts main, without retry loops', async () => {
  let signal;
  const result = await routeTask(config(), 'translation', 'input', async (profile, _, nextSignal) => { if (profile.id === 'light') { signal = nextSignal; return new Promise(() => {}); } return good(); }, 10);
  assert.equal(signal.aborted, true); assert.equal(result.usedFallback, true);
  const value = config(); value.routes.translation = 'main'; let count = 0;
  await assert.rejects(routeTask(value, 'translation', 'input', async () => { count++; throw Error('secret must not escape'); }), /AI 暂不可用/);
  assert.equal(count, 1);
});
test('disabled config makes no request; task validator failure reroutes', async () => {
  let count = 0; await assert.rejects(routeTask(defaultRoutingConfig(), 'translation', 'input', async () => { count++; }), /未启用/); assert.equal(count, 0);
  const result = await routeTask(config(), 'translation', 'input', async (profile) => good(profile.id), 40, (text) => text === 'main');
  assert.equal(result.usedFallback, true);
});
test('configuration rejects invalid routes, duplicate profiles, credentials in URLs and HTTP secrets', () => {
  for (const change of [
    (value) => value.routes.translation = 'missing',
    (value) => value.models.push({ ...value.models[0] }),
    (value) => value.models[0].baseUrl = 'https://secret@example.invalid',
    (value) => { value.models[0].baseUrl = 'http://example.invalid'; value.models[0].allowInsecure = true; value.models[0].apiKey = 'secret'; },
    (value) => value.models[0].apiKey = 'key\r\nInjected: value',
  ]) { const value = config(); change(value); assert.throws(() => validateConfig(value)); }
  const value = config(); value.models[0].baseUrl = 'http://127.0.0.1:11434'; value.models[0].allowInsecure = true;
  assert.equal(validateConfig(value).models.length, 2);
  assert.equal(AGENTS.length, 10);
});

test('legacy eight-agent configurations default the new planner and author to main',()=>{
 const value=config();delete value.routes.vocabulary_planner;delete value.routes.reading_author;
 const upgraded=validateConfig(value);
 assert.equal(upgraded.routes.vocabulary_planner,value.mainModelId);
 assert.equal(upgraded.routes.reading_author,value.mainModelId);
 assert.equal(value.routes.vocabulary_planner,undefined);
});