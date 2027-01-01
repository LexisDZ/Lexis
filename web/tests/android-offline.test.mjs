import { readState, source } from './page-state.mjs';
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
const state = () => evaluate(source(readState));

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
  // A new word is shown first; this test wants the question.
  if (await evaluate('!!document.querySelector(".answer-reveal.study")')) { await click('先考考我'); await until('!!document.querySelector(".word-card textarea")'); }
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
  // The figure of a chosen character, by real touches: a drag moves it, holding it is a pat, a tap calls the agent, and the back key returns.
  await click('设置'); await until('!!document.querySelector("[aria-label=形象]")'); await click('形象'); await until('!!document.querySelector(".companion-pick")'); await click('DeepSeek 娘'); await until('!!document.querySelector(".companion-stage")');
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await until('!!document.querySelector("[aria-label=形象]")'); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await until('(() => { const image = document.querySelector(".pet .figure"); return !!image && image.complete && image.naturalWidth > 0; })()');
  const figure = () => evaluate('(() => { const box = document.querySelector(".pet-body").getBoundingClientRect(), r = devicePixelRatio; return [box.x + box.width / 2, box.y + box.height / 2, innerWidth, innerHeight].map((n) => Math.round(n * r)); })()'), touch = (...args) => adb('shell', 'input', 'touchscreen', ...args.map(String));
  // The icon on the home screen changes once the app is left, and the app is still the same one afterwards.
  const entry = () => adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', 'com.lexis.ai').trim().split(/\r?\n/).at(-1), worn = async (name) => { for (let at = 0; at < 30; at++) { if (entry() === 'com.lexis.ai/.Icon' + name) return; await wait(300); } throw new Error('launcher entry is ' + entry()); };
  const running = adb('shell', 'pidof', 'com.lexis.ai').trim(); await evaluate('window.stillHere = 1'); adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await worn('_deepseek'); await wait(1200);
  adb('shell', 'am', 'start', '-n', 'com.lexis.ai/.Icon_deepseek'); await wait(800); assert.equal(adb('shell', 'pidof', 'com.lexis.ai').trim(), running, 'changing the icon does not end the app'); assert.equal(await evaluate('window.stillHere'), 1, 'the page was not loaded again');
  // A picture of the learner's own: the launcher asks whether to add it.
  assert.equal(await evaluate('(async () => { const canvas = document.createElement("canvas"); canvas.width = canvas.height = 432; const c = canvas.getContext("2d"); c.fillStyle = "#ff8800"; c.fillRect(0, 0, 432, 432); c.fillStyle = "#ffffff"; c.fillRect(150, 150, 132, 132); return (await Capacitor.Plugins.SystemLook.pin({ picture: canvas.toDataURL("image/png").split(",")[1] })).asked; })()'), true);
  await wait(1500); const front = adb('shell', 'dumpsys', 'window').match(/mCurrentFocus=.*/)?.[0] ?? ''; assert.match(front, /AddItemActivity|Pin|launcher/i, front); writeFileSync(join(folder, 'android-pin.png'), execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 20000 })); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(700);
  assert.equal(await evaluate('Capacitor.Plugins.SystemLook.icon({ name: "nobody" }).then(() => "taken", () => "refused")'), 'refused');
  await evaluate('localStorage.removeItem("lexis-companion-place")'); const [fromX, fromY, wide, high] = await figure();
  touch('swipe', fromX, fromY, Math.round(wide * .3), Math.round(high * .6), 600); await wait(900); const [toX, toY] = await figure();
  assert.ok(toX < wide * .3 && toY > high * .5, 'dragged to the other side: ' + [fromX, fromY, toX, toY]); assert.equal(await evaluate('!!document.querySelector(".today-page")'), true, 'a drag opens nothing');
  // Written down by the page itself: on a busy computer the pat may be over before anybody asks.
  await evaluate('window.sawActs = []; new MutationObserver(() => window.sawActs.push(document.querySelector(".pet-body")?.dataset.act)).observe(document.querySelector(".pet-body"), { attributes: true, attributeFilter: ["data-act"] })');
  touch('swipe', toX, toY, toX, toY, 900); await until('window.sawActs.includes("pat")'); assert.equal(await evaluate('!!document.querySelector(".today-page")'), true, 'a pat opens nothing'); writeFileSync(join(folder, 'android-companion.png'), execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 20000 }));
  await wait(400); touch('tap', toX, toY); await until('!!document.querySelector(".agent-figure, .agent-hello")'); assert.equal(await evaluate('document.querySelector(".top-bar h1").innerText'), 'DeepSeek 娘');
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await until('!!document.querySelector(".today-page")'); await click('设置'); await until('!!document.querySelector("[aria-label=形象]")'); await click('形象'); await until('!!document.querySelector(".companion-pick")'); await click('不用'); await until('!document.querySelector(".companion-stage")'); adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await worn('');
  writeFileSync(join(folder, 'android-verification.json'), JSON.stringify({
    device: serial, api: adb('shell', 'getprop', 'ro.build.version.sdk').trim(),
    network: 'Wi-Fi and mobile data disabled', appOrigin: 'https://localhost',
    attemptsSaved: reconstructs ? 3 : 2, wordLookup: 'offline dictionary sheet shown', sentenceLookup: 'double tap offered retelling', restartPreserved: true, testedAt: new Date().toISOString(),
  }, null, 2));
  console.log('PASS: Android APK starts without network, saves review/reconstruction/retelling and preserves records after force-stop/relaunch; the figure can be dragged, patted and tapped, and the home screen icon follows it.');
} finally {
  if (socket) socket.close();
  try { adb('forward', '--remove', 'tcp:9224'); } catch {}
}
