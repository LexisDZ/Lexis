import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('../build',import.meta.url)));
// The characters' pictures may not be used commercially: LEXIS_COMPANIONS=off makes a build without them and without the setting.
const figures=join(root,'companions');if(process.env.LEXIS_COMPANIONS==='off')rmSync(figures,{recursive:true,force:true});
const files=['index.html','manifest.json'].filter(x=>existsSync(join(root,x)));
// Only what the pages load. A sync client or an editor may leave its own short-lived files here; one that is gone later makes the whole offline copy fail.
const served=/\.(js|css|json|woff2?|ttf|svg|png|jpe?g|webp|ico|txt)$/;
function walk(folder){for(const item of readdirSync(folder,{withFileTypes:true})){const path=join(folder,item.name);if(item.isDirectory())walk(path);else if(served.test(item.name))files.push(relative(root,path).replaceAll('\\','/'));}}
if(existsSync(join(root,'_next/static')))walk(join(root,'_next/static'));
const digest=createHash('sha256');for(const path of files)digest.update(readFileSync(join(root,path)));
const cache='lexis-static-'+digest.digest('hex').slice(0,16);
// The voice is 35 MB: it is stored when it is first used, and again only when one of its files changed.
const voice=existsSync(join(root,'voice'))?readdirSync(join(root,'voice')).filter(x=>/\.(js|wasm|onnx|json|txt)$/.test(x)).sort():[],voiceDigest=createHash('sha256');for(const file of voice)voiceDigest.update(readFileSync(join(root,'voice',file)));
const voiceCache='lexis-voice-'+voiceDigest.digest('hex').slice(0,16);
// So is each picture of a character, one by one: only the chosen one is ever loaded.
const figureDigest=createHash('sha256');if(existsSync(figures))for(const path of readdirSync(figures,{recursive:true}).map(x=>String(x).replaceAll('\\','/')).filter(x=>x.endsWith('.webp')).sort()){figureDigest.update(path);figureDigest.update(readFileSync(join(figures,path)));}
const figureCache='lexis-figures-'+figureDigest.digest('hex').slice(0,16);
const worker=[
 'const CACHE='+JSON.stringify(cache)+',ASSETS='+JSON.stringify(files.map(x=>'/'+x))+',VOICE_CACHE='+JSON.stringify(voiceCache)+',VOICE='+JSON.stringify(voice.map(x=>'/voice/'+x))+',FIGURE_CACHE='+JSON.stringify(figureCache)+';',
 "self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));",
 "self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('lexis-static-')&&key!==CACHE||key.startsWith('lexis-voice-')&&key!==VOICE_CACHE||key.startsWith('lexis-figures-')&&key!==FIGURE_CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));",
 "self.addEventListener('fetch',event=>{const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin)return;if(request.mode==='navigate'){event.respondWith(fetch(request).catch(()=>caches.match('/index.html')));return;}if(ASSETS.includes(url.pathname))event.respondWith(caches.match(request).then(hit=>hit||fetch(request)));else if(VOICE.includes(url.pathname)||/^\\/companions\\/[a-z0-9_/-]+\\.webp$/.test(url.pathname))event.respondWith(caches.open(VOICE.includes(url.pathname)?VOICE_CACHE:FIGURE_CACHE).then(cache=>cache.match(request).then(hit=>hit||fetch(request).then(answer=>{if(answer.ok)event.waitUntil(cache.put(request,answer.clone()).catch(()=>{}));return answer;}))));});"
].join('\n');
writeFileSync(join(root,'sw.js'),worker);
console.log('Generated offline cache:',files.length,'static files');
