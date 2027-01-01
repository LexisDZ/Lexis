/** The app's own voice on a device: made in the WebView's worker, words ahead of time, heard on the first card. Dedicated emulator only. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireCurrentApk } from './android-current.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), serial = process.env.LEXIS_ANDROID_SERIAL ?? 'emulator-5554';
if (!serial.startsWith('emulator-')) throw new Error('This test clears the app and only operates on an isolated emulator.');
const adbPath = join(process.env.ANDROID_HOME || join(root, '.android-sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const adb = (...args) => execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', timeout: 20000 }), wait = (ms) => new Promise((done) => setTimeout(done, ms));
requireCurrentApk(root, adb);
let socket, sequence = 0;
const pending = new Map();
async function connect() {
  let pid = '', page;
  for (let turn = 0; turn < 60 && !pid; turn++) { try { pid = adb('shell', 'pidof', 'com.lexis.ai').trim(); } catch { await wait(250); } }
  assert.ok(pid, 'App process is not running');
  adb('forward', 'tcp:9226', 'localabstract:webview_devtools_remote_' + pid);
  for (let turn = 0; turn < 50 && !page; turn++) { try { page = (await (await fetch('http://127.0.0.1:9226/json/list')).json()).find((target) => target.url === 'https://localhost/'); } catch { /* Not up yet. */ } if (!page) await wait(300); }
  assert.ok(page, 'Local app page did not load');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed; });
  socket.onmessage = (event) => { const message = JSON.parse(event.data), request = pending.get(message.id); if (request) { pending.delete(message.id); request(message); } };
}
const command = (method, params) => new Promise((done, failed) => { const id = ++sequence, timer = setTimeout(() => failed(new Error('CDP timed out: ' + method)), 60000); pending.set(id, (message) => { clearTimeout(timer); if (message.error) failed(new Error(message.error.message)); else done(message.result); }); socket.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) { const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; }
async function until(expression, ms = 20000) { for (const end = Date.now() + ms; Date.now() < end;) { if (await evaluate(expression)) return; await wait(200); } throw new Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText')); }
const click = (label) => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') || item.textContent.trim()) === ${JSON.stringify(label)}); if (!button) throw Error('No button ' + ${JSON.stringify(label)}); button.click(); })()`);
const clips = () => evaluate(`new Promise((done) => { const open = indexedDB.open('lexis-voice', 1); open.onupgradeneeded = () => open.transaction.abort(); open.onerror = () => done([]); open.onsuccess = () => { const all = open.result.transaction('clips').objectStore('clips').getAllKeys(); all.onsuccess = () => { done(all.result.map(String)); open.result.close(); }; }; })`);
const memory = () => Number(/TOTAL PSS:\s+(\d+)/.exec(adb('shell', 'dumpsys', 'meminfo', 'com.lexis.ai'))?.[1] ?? 0) / 1024;
try {
  adb('shell', 'pm', 'clear', 'com.lexis.ai');
  adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.MainActivity');
  await connect();
  await until("!!document.querySelector('.start-button:not(:disabled), .welcome')", 40000);
  await evaluate("(() => { window.heard = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...rest) { window.heard.push({ seconds: this.buffer.duration, state: this.context.state, at: performance.now() }); return start.apply(this, rest); }; })()");
  if (await evaluate("!!document.querySelector('.welcome')")) await click('跳过');
  await until("!!document.querySelector('.start-button:not(:disabled)')");
  const before = memory();
  // Nobody has asked for a sound yet: the words of today are read ahead by themselves.
  for (let turn = 0; turn < 150 && (await clips()).length < 12; turn++) await wait(400);
  const ahead = await clips(); assert.ok(ahead.length >= 12, ahead.length + ' clips were made ahead'); assert.ok(ahead.some((key) => key.split('\n')[3].includes(' ')) && ahead.every((key) => key.startsWith('1\nbf_isabella\n')));
  const after = memory();
  const pressed = await evaluate("(() => { const at = performance.now(); document.querySelector('.start-button').click(); return at; })()");
  await until('window.heard.length > 0'); const [first] = await evaluate('window.heard'); assert.equal(first.state, 'running'); assert.ok(first.seconds > .3 && first.seconds < 2.5);
  // A new worker, as after a restart: reading in the model, then a word and a sentence nobody has asked for before.
  const times = await evaluate(`new Promise((done, failed) => { const worker = new Worker('/voice/worker.js', { type: 'module' }), out = {}, texts = [['cold', 'marmalade'], ['word', 'lighthouse'], ['sentence', 'The old lighthouse keeper made marmalade for the whole village.'], ['kept', 'lighthouse']]; let at = 0, from = performance.now(); const next = () => { from = performance.now(); worker.postMessage({ id: at + 1, type: 'say', say: { text: texts[at][1] }, style: { voice: 'bf_isabella', speed: 1 }, keep: true }); }; worker.onerror = (event) => failed(Error(event.message || 'worker')); worker.onmessage = ({ data }) => { if (!data.ok) { failed(Error(JSON.stringify(data))); return; } out[texts[at][0]] = { ms: Math.round(performance.now() - from), seconds: data.pcm.length / 24000 }; if (++at < texts.length) next(); else { worker.terminate(); done(out); } }; next(); })`);
  assert.ok(times.kept.ms < 300 && times.sentence.seconds > 2, JSON.stringify(times));
  const webview = await evaluate("/Chrome\\/([\\d.]+)/.exec(navigator.userAgent)[1]");
  mkdirSync(join(root, '.test-artifacts'), { recursive: true });
  writeFileSync(join(root, '.test-artifacts/android-voice.json'), JSON.stringify({ webview, ahead: ahead.length, firstCardMs: Math.round(first.at - pressed), times, memoryMB: { before: Math.round(before), after: Math.round(after) }, heardByAPerson: false, testedAt: new Date().toISOString() }, null, 2));
  console.log('PASS: Android voice; WebView ' + webview + ', ' + ahead.length + ' clips ahead, first card after ' + Math.round(first.at - pressed) + ' ms, ' + JSON.stringify(times) + ', memory ' + Math.round(before) + ' → ' + Math.round(after) + ' MB');
} finally { socket?.close(); try { adb('forward', '--remove', 'tcp:9226'); } catch { /* Never set up. */ } }
