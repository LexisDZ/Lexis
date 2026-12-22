import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const serial = process.env.LEXIS_ANDROID_SERIAL ?? 'emulator-5554';
if (!serial.startsWith('emulator-')) throw new Error('This smoke test only operates on an isolated emulator.');
const adbPath = join(process.env.ANDROID_HOME || join(root, '.android-sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const adb = (...args) => execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', timeout: 20000 });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket;
let sequence = 0;
let pending = new Map();

async function connect() {
  let pid;
  for (let index = 0; index < 40; index++) {
    try { pid = adb('shell', 'pidof', 'com.lexis.ai').trim(); } catch {}
    if (pid) break;
    await wait(250);
  }
  assert.ok(pid, 'App process is not running');
  adb('forward', 'tcp:9224', 'localabstract:webview_devtools_remote_' + pid);
  let page;
  for (let index = 0; index < 30; index++) {
    try { page = (await (await fetch('http://127.0.0.1:9224/json/list')).json()).find((target) => target.url === 'https://localhost/'); } catch {}
    if (page) break;
    await wait(300);
  }
  assert.ok(page, 'Local app page did not load');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result);
  };
}
function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timed out: ' + method)); }, 15000);
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
async function until(expression) {
  for (let index = 0; index < 50; index++) {
    if (await evaluate(expression)) return;
    await wait(150);
  }
  throw new Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText'));
}
async function click(label) {
  await evaluate('(() => { const button=[...document.querySelectorAll("button")].find(x=>(x.getAttribute("aria-label") || x.textContent.trim())===' + JSON.stringify(label) + '); if(!button||button.disabled)throw Error("Unavailable button: " + ' + JSON.stringify(label) + '); button.click(); })()');
}
async function fill(selector, value) {
  await evaluate('(() => {const input=document.querySelector(' + JSON.stringify(selector) + '); if(!input)throw Error("Missing input"); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(input,' + JSON.stringify(value) + '); input.dispatchEvent(new Event("input",{bubbles:true}));})()');
}
const state = () => evaluate('(async()=>new Promise((resolve,reject)=>{const open=indexedDB.open("lexis-offline-v1",2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction("learning","readonly"),get=tx.objectStore("learning").get("state");get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};}))()');

import http from 'node:http';
const calls = [];
const server = http.createServer((request, response) => {
  let input = ''; request.on('data', (data) => input += data);
  request.on('end', () => {
    calls.push({ path: request.url, body: JSON.parse(input), authorization: request.headers.authorization });
    response.setHeader('Content-Type', 'application/json');
    if (request.url.startsWith('/light/')) { response.writeHead(429); response.end(JSON.stringify({ error: 'fixture-limit' })); return; }
    const data = request.url.startsWith('/main/') ? { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '主模型译文' }] }] } :
      request.url.startsWith('/anthropic/') ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'anthropic fixture' }] } :
      request.url.startsWith('/gemini/') ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'gemini fixture' }] } }] } :
      request.url.startsWith('/ollama/') ? { done: true, message: { content: 'ollama fixture' } } :
      { choices: [{ finish_reason: 'stop', message: { content: 'chat fixture' } }] };
    response.end(JSON.stringify(data));
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const native = (method, args = {}) => evaluate('Capacitor.nativePromise("ModelGateway",' + JSON.stringify(method) + ',' + JSON.stringify(args) + ')');
const agentIds = ['translation', 'vocabulary_hint', 'sentence_simplifier', 'reading_tutor', 'content_compiler', 'feedback_interpreter', 'conversation_tutor', 'research_analyst'];
try {
  adb('reverse', 'tcp:' + port, 'tcp:' + port);
  adb('shell', 'am', 'force-stop', 'com.lexis.ai');
  adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.MainActivity');
  await connect(); await until('!!document.querySelector(".stat-row strong")');
  const fixture = { schema: 1, enabled: false, mainModelId: 'main',
    models: [{ id: 'main', name: '主模型', format: 'openai_chat', baseUrl: 'https://fixture.invalid/v1', model: 'main', apiKey: 'fixture-key-do-not-persist-plaintext' }],
    routes: Object.fromEntries(agentIds.map((id) => [id, 'main'])) };
  await native('save', { config: fixture });
  let loaded = (await native('load')).config;
  assert.equal(loaded.models[0].apiKey, undefined); assert.equal(loaded.models[0].hasKey, true);
  const disk = adb('shell', 'run-as', 'com.lexis.ai', 'cat', 'shared_prefs/model-routing.xml');
  assert.ok(!disk.includes('fixture-key-do-not-persist-plaintext'));
  assert.ok(!disk.includes('https://fixture.invalid'));
  socket.close(); adb('shell', 'am', 'force-stop', 'com.lexis.ai'); adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.MainActivity');
  await connect(); await until('typeof Capacitor !== "undefined" && !!document.querySelector(".stat-row strong")');
  loaded = (await native('load')).config; assert.equal(loaded.models[0].hasKey, true);
  // A blank key keeps the previous key only for an unchanged endpoint.
  await native('save', { config: loaded }); assert.equal((await native('load')).config.models[0].hasKey, true);
  const profiles = [['main', 'openai_responses'], ['light', 'openai_chat'], ['chat', 'openai_chat'], ['anthropic', 'anthropic'], ['gemini', 'gemini'], ['ollama', 'ollama']].map(([id, format]) => ({
    id, name: id === 'main' ? '主模型' : id, format, baseUrl: 'http://127.0.0.1:' + port + '/' + id + (format.startsWith('openai') ? '/v1' : ''), model: id, allowInsecure: true,
  }));
  const routed = { schema: 1, enabled: true, mainModelId: 'main', models: profiles, routes: Object.fromEntries(agentIds.map((id) => [id, id === 'translation' ? 'light' : 'main'])) };
  await native('save', { config: routed });
  assert.equal((await native('load')).config.models[0].hasKey, false, 'Changing endpoint must never carry the old key to another service');
  await click('我的'); await click('AI 模型'); await until("!!document.querySelector('textarea[aria-label]')");
  await until("!!document.querySelector('fieldset input') && !document.querySelector('fieldset input').disabled");
  await click('保存模型配置');
  await until('document.body.innerText.includes("模型配置已保存")');
  await fill('[aria-label="AI 输入"]', 'Learning needs practice.');
  await click('运行 AI 任务');
  await until('document.body.innerText.includes("已自动转主模型")');
  assert.ok((await evaluate('document.body.innerText')).includes('主模型译文'));
  assert.deepEqual(calls.slice(0, 2).map((call) => call.path), ['/light/v1/chat/completions', '/main/v1/responses']);
  for (const id of ['chat', 'anthropic', 'gemini', 'ollama']) {
    const body = id === 'gemini' ? { contents: [{ role: 'user', parts: [{ text: 'fixture' }] }] } : { model: id, messages: [{ role: 'user', content: 'fixture' }], stream: false, max_tokens: 32 };
    const answer = await native('post', { profileId: id, body: JSON.stringify(body) });
    assert.ok(answer.data.includes('fixture'));
  }
  assert.ok(calls.every((call) => !call.authorization), 'No old key may reach the HTTP fixture');
  assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
  await native('reset');
  assert.equal((await native('load')).config, null);
  const folder = join(root, '.test-artifacts'); mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'android-model-routing.json'), JSON.stringify({ api: adb('shell', 'getprop', 'ro.build.version.sdk').trim(), encryptedConfig: true, restartPreserved: true, secretRedacted: true, changedEndpointDropsKey: true, formats: 5, automaticFallback: 'chat HTTP 429 -> responses main', fixtureOnly: true, testedAt: new Date().toISOString() }, null, 2));
  console.log('PASS: native encrypted settings/restart, secret redaction, five HTTP adapters and UI 429 -> main fallback.');
} finally {
  try { await native('reset'); } catch {}
  if (socket) socket.close();
  try { adb('forward', '--remove', 'tcp:9224'); adb('reverse', '--remove', 'tcp:' + port); } catch {}
  await new Promise((resolve) => server.close(resolve));
}
