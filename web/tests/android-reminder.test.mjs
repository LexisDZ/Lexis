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
const state = () => evaluate('(async()=>new Promise((resolve,reject)=>{const open=indexedDB.open("lexis-offline-v1",2);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction("learning","readonly"),get=tx.objectStore("learning").get("state");get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};}))()');

try{
 adb('shell','pm','grant','com.lexis.ai','android.permission.POST_NOTIFICATIONS');
 adb('shell','am','force-stop','com.lexis.ai');adb('shell','am','start','-n','com.lexis.ai/.MainActivity');
 await connect();await until("!!document.querySelector('.start-button:not(:disabled), .welcome')");if(await evaluate('!!document.querySelector(".welcome")'))await click('跳过');await until("!!document.querySelector('.start-button:not(:disabled)')");
 const before=await state();await click('设置');await until('document.body.innerText.includes("每天提醒我")');
 const reminder=(method,args={})=>evaluate('Capacitor.nativePromise("LearningReminder",'+JSON.stringify(method)+','+JSON.stringify(args)+')'),line='设备测试的一句话 '+Date.now();
 /** Sets a daily reminder a few seconds ahead and waits until the phone has moved it to tomorrow by itself. */
 const daily=async()=>{const at=Date.now()+4000;await reminder('schedule',{at,daily:true});for(let attempt=0;attempt<24;attempt++){await wait(1500);const next=await reminder('status');if(next.at>at){assert.equal(next.daily,true);assert.equal(next.at-at,86400000,'the same time tomorrow');return;}}throw Error('The daily alarm did not go off');};
 const today=await evaluate('new Date().toLocaleDateString("sv-SE")'),shown=()=>adb('shell','dumpsys','notification','--noredact').includes(line);
 await reminder('note',{day:today,text:line});await daily();assert.equal(shown(),false,'quiet on a day that was already practised');
 await reminder('note',{day:'2000-01-01',text:line});await daily();assert.ok(shown(),'Daily reminder did not appear');
 await evaluate('Capacitor.nativePromise("LearningReminder","cancel",{})');
 assert.equal((await evaluate('Capacitor.nativePromise("LearningReminder","status",{})')).at,0);
 assert.deepEqual((await state()).attempts,before.attempts);
 console.log('PASS: Android notification permission, daily delivery at the same time, silence after practice, and cancellation; no learning state mutation.');
}finally{if(socket)socket.close();try{adb('forward','--remove','tcp:9224');}catch{}}
