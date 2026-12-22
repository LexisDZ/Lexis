import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireCurrentApk } from './android-current.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const serial = process.env.LEXIS_ANDROID_SERIAL ?? 'emulator-5554';
if (!serial.startsWith('emulator-')) throw new Error('This smoke test only operates on an isolated emulator.');
const adbPath = join(process.env.ANDROID_HOME || join(root, '.android-sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const adb = (...args) => execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', timeout: 20000 });
requireCurrentApk(root, adb);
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
const tapText = (selector, word, times) => evaluate('(() => { for (const element of document.querySelectorAll(' + JSON.stringify(selector) + ')) { const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); for (let node = walker.nextNode(); node; node = walker.nextNode()) { const index = node.data.indexOf(' + JSON.stringify(word) + '); if (index < 0) continue; element.scrollIntoView({ block: "center", behavior: "instant" }); const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + ' + word.length + '); const box = range.getBoundingClientRect(); for (let count = 0; count < ' + times + '; count++) node.parentElement.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 })); return true; } } throw Error("Missing text: " + ' + JSON.stringify(word) + '); })()');
const state = () => evaluate('(async()=>new Promise((resolve,reject)=>{const open=indexedDB.open("lexis-offline-v1",2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction("learning","readonly"),get=tx.objectStore("learning").get("state");get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};}))()');

try {
  adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable');
  adb('shell', 'am', 'force-stop', 'com.lexis.ai');
  adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.MainActivity');
  await connect();
  await until("!!document.querySelector('.start-button:not(:disabled), .welcome')");if(await evaluate('!!document.querySelector(".welcome")'))await click('跳过');await until("!!document.querySelector('.start-button:not(:disabled)')");
  assert.equal(await evaluate('isSecureContext && !!indexedDB && !!crypto.randomUUID && location.origin==="https://localhost"'), true);
  await evaluate('window.fetch=()=>{throw Error("Network forbidden")}; window.XMLHttpRequest=class {constructor(){throw Error("XHR forbidden")}}');
  await evaluate('document.querySelector(".start-button").click()');
  await until('!!document.querySelector(".queue-item")');
  const before = await state();
  const word = before.batches[0].words[0];
  await fill('.word-card textarea', word);
  await click('看答案');
  // With saved progress the first card may be another word; a wrong typed answer offers only the lapse button.
  await until('[...document.querySelectorAll(".word-card button")].some(b=>["记得","知道了，等会儿再问我"].includes(b.getAttribute("aria-label")||b.textContent.trim()))');
  const rated = await evaluate('[...document.querySelectorAll(".word-card button")].some(b=>b.getAttribute("aria-label")==="记得")');
  assert.equal(await evaluate('document.querySelectorAll(".word-card .rating-grid").length + [...document.querySelectorAll(".word-card button")].filter(b=>b.textContent.trim()==="知道了，等会儿再问我").length'), 1, 'Either the rating grid or the lapse button, never both');
  // The emulator keeps earlier runs' progress, so the first card may be any task. A collocation
  // card already holds the learner's sentence and offers no second one.
  const reconstructs = await evaluate('!!document.querySelector(".word-card .reconstruction textarea")');
  if (reconstructs) await fill('.word-card .reconstruction textarea', 'Today I use ' + word + ' in a different sentence.');
  await click(rated ? '记得' : '知道了，等会儿再问我');
  await until('document.querySelector(".queue-item.active")?.textContent.startsWith("2")');
  await until('document.querySelector(".saved-note")?.innerText.includes("上一个：")');
  const saved = await state();
  assert.equal(saved.attempts.length, before.attempts.length + (reconstructs ? 2 : 1));
  await click('退出练习');await until("!!document.querySelector('.bottom-nav')");
  await click('阅读');await until('!!document.querySelector(\'[aria-label="A New Paradigm for Language Learning"]\')');await click('A New Paradigm for Language Learning');await until('!!document.querySelector(".reader-text")');
  await tapText('.reading-paragraph', 'technology', 1);
  await until('document.querySelector(".lookup-sheet")?.innerText.includes("ECDICT")');
  await tapText('.reading-paragraph', 'technology', 2);
  await click('复述这句话');
  await until('!!document.querySelector(".reader-layout textarea")');
  await fill('.reader-layout textarea', 'Technology can help people, but learners still need practice.');
  await click('保存复述');
  await until('document.querySelector(".reader-layout")?.innerText.includes("复述已保存")');
  const recorded = await state();
  assert.equal(recorded.attempts.length, before.attempts.length + (reconstructs ? 3 : 2));
  assert.equal(recorded.attempts.at(-1).correctness, 'unknown');
  assert.ok(recorded.attempts.at(-1).source_quote);
  const folder = join(root, '.test-artifacts'); mkdirSync(folder, { recursive: true });
  const screenshot = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 20000 });
  writeFileSync(join(folder, 'android-offline.png'), screenshot);
  socket.close();
  adb('shell', 'am', 'force-stop', 'com.lexis.ai');
  adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.MainActivity');
  await connect();
  await until('!!document.querySelector(".today-page")');
  const restarted = await state();
  assert.deepEqual(restarted.progress, recorded.progress);
  assert.deepEqual(restarted.attempts, recorded.attempts);
  writeFileSync(join(folder, 'android-verification.json'), JSON.stringify({
    device: serial, api: adb('shell', 'getprop', 'ro.build.version.sdk').trim(),
    network: 'Wi-Fi and mobile data disabled', appOrigin: 'https://localhost',
    attemptsSaved: reconstructs ? 3 : 2, wordLookup: 'offline dictionary sheet shown', sentenceLookup: 'double tap offered retelling', restartPreserved: true, testedAt: new Date().toISOString(),
  }, null, 2));
  console.log('PASS: Android APK starts without network, saves review/reconstruction/retelling and preserves records after force-stop/relaunch.');
} finally {
  if (socket) socket.close();
  try { adb('forward', '--remove', 'tcp:9224'); } catch {}
}
