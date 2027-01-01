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
const state = () => evaluate(source(readState));

const plugin=(method,args={})=>evaluate('Capacitor.nativePromise("LearningAudio",'+JSON.stringify(method)+','+JSON.stringify(args)+')');
try{
 adb('shell','am','force-stop','com.lexis.ai');adb('shell','am','start','-n','com.lexis.ai/.MainActivity');
 await connect();await until("!!document.querySelector('.start-button:not(:disabled), .welcome')");if(await evaluate('!!document.querySelector(".welcome")'))await click('跳过');await until("!!document.querySelector('.start-button:not(:disabled)')");
 await click('设置');await until('document.body.innerText.includes("跟随系统")');await click('深色');await until('document.documentElement.dataset.theme==="dark"');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');
 await click('返回');await until('!!document.querySelector("[aria-label=更多练习]")');await click('更多练习');await until('!!document.querySelector("[aria-label=跟读]")');await click('跟读');
 // Grant only the dedicated emulator test app. Physical devices are rejected by the shared preamble.
 adb('shell','pm','grant','com.lexis.ai','android.permission.RECORD_AUDIO');
 // Where the phone can listen, the recorder is an extra in a fold.
 await until('!!document.querySelector(".learning-hub select")');await evaluate('[...document.querySelectorAll(".learning-hub summary")].find(x=>x.textContent.includes("录下来自己听"))?.click()');
 await until('[...document.querySelectorAll("button")].some(x=>x.textContent==="录音")');await click('录音');await until('document.body.innerText.includes("停止录音")');await wait(2200);await click('停止录音');
 await until('!!document.querySelector(".learning-hub audio")');
 const src=await evaluate('document.querySelector(".learning-hub audio").src');
 assert.ok(src.startsWith('data:audio/mp4;base64,')&&src.length>1000);
 await click('保存这段录音');await until('document.body.innerText.includes("已保存。")');
 const stored=await state();assert.ok(stored.extension.events.at(-1).audio_data.length>1000);
 // Reading an article aloud goes on to the next paragraph only when this one was spoken.
 const spoken=await evaluate('(async()=>{const start=performance.now();await Capacitor.nativePromise("LearningAudio","speak",{text:"One two three four five.",wait:true});return performance.now()-start;})()');assert.ok(spoken>700,'speaking ended after '+Math.round(spoken)+' ms');
 socket.close();adb('shell','am','force-stop','com.lexis.ai');adb('shell','am','start','-n','com.lexis.ai/.MainActivity');
 await connect();await until('document.documentElement?.dataset.theme==="dark" && !!document.querySelector(".today-page")');
 assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark');
 const persisted=await state();assert.equal(persisted.extension.events.at(-1).audio_data,stored.extension.events.at(-1).audio_data);
 // The Chinese voice of the listening mode must not stay on for the next English word; without the voice pack it says so and changes nothing.
 const chinese=await plugin('speak',{text:'你好',lang:'zh',wait:true}).then(()=>'spoken',()=>'no voice pack');assert.ok(await evaluate('(async()=>{const start=performance.now();await Capacitor.nativePromise("LearningAudio","speak",{text:"One two three.",wait:true});return performance.now()-start;})()')>400);
 // The widget, the lit screen and the backup folder answer without a screen of their own.
 await evaluate('Capacitor.nativePromise("SystemLook","widget",{day:new Date().toLocaleDateString("sv-SE"),minutes:7,title:"测试"})');await evaluate('Capacitor.nativePromise("SystemLook","keepOn",{on:true})');await evaluate('Capacitor.nativePromise("SystemLook","keepOn",{on:false})');
 assert.equal((await evaluate('Capacitor.nativePromise("LearningFiles","folder",{})')).name,'');const files=(method,args={})=>evaluate('Capacitor.nativePromise("LearningFiles",'+JSON.stringify(method)+','+JSON.stringify(args)+')');
 await files('begin');await files('append',{data:'{}'});await assert.rejects(files('saveInFolder',{filename:'lexis-auto-2026-01-01.json',keep:4}));await files('begin');await files('append',{data:'{}'});await assert.rejects(files('saveInFolder',{filename:'photo.jpg',keep:4}));
 // Three megabytes, then the system's file picker over the app: as an option of that call the text would have to fit into the activity's saved state, and the app was closed for it.
 await evaluate('(async()=>{const send=(method,args)=>Capacitor.nativePromise("LearningFiles",method,args);await send("begin",{});for(let n=0;n<8;n++)await send("append",{data:"学".repeat(200000)+"x".repeat(200000)});send("save",{filename:"lexis-device-test.json"}).then(()=>{window.exported="saved";},(error)=>{window.exported=String(error.message??error);});})()');
 await wait(5000);const running=adb('shell','pidof','com.lexis.ai').trim();assert.ok(running,'the app is still there behind the picker');adb('shell','input','keyevent','KEYCODE_BACK');await wait(2500);assert.equal(adb('shell','pidof','com.lexis.ai').trim(),running,'and the same process comes back');await until('typeof window.exported==="string"');assert.match(await evaluate('window.exported'),/取消/);
 let tts;try{await plugin('speak',{text:'Practice a little every day.'});tts='accepted';}catch{tts='voice pack unavailable';}
 mkdirSync(join(root,'.test-artifacts'),{recursive:true});
 writeFileSync(join(root,'.test-artifacts/android-audio-theme.json'),JSON.stringify({nativeRecording:true,recordingPersisted:true,darkRestart:true,tts,physicalMicrophoneQualityTested:false,testedAt:new Date().toISOString()},null,2));
 console.log('PASS: Android recording bytes, learning record persistence, dark theme restart; TTS '+tts+', Chinese '+chinese);
}finally{try{await plugin('cancel');}catch{}if(socket)socket.close();try{adb('forward','--remove','tcp:9224');}catch{}}
