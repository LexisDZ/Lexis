import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('../build',import.meta.url)));
const files=['index.html','manifest.json'].filter(x=>existsSync(join(root,x)));
function walk(folder){for(const item of readdirSync(folder,{withFileTypes:true})){const path=join(folder,item.name);if(item.isDirectory())walk(path);else files.push(relative(root,path).replaceAll('\\','/'));}}
if(existsSync(join(root,'_next/static')))walk(join(root,'_next/static'));
const digest=createHash('sha256');for(const path of files)digest.update(readFileSync(join(root,path)));
const cache='lexis-static-'+digest.digest('hex').slice(0,16);
const worker=[
 'const CACHE='+JSON.stringify(cache)+',ASSETS='+JSON.stringify(files.map(x=>'/'+x))+';',
 "self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));",
 "self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('lexis-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));",
 "self.addEventListener('fetch',event=>{const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin)return;if(request.mode==='navigate'){event.respondWith(fetch(request).catch(()=>caches.match('/index.html')));return;}if(ASSETS.includes(url.pathname))event.respondWith(caches.match(request).then(hit=>hit||fetch(request)));});"
].join('\n');
writeFileSync(join(root,'sw.js'),worker);
console.log('Generated offline cache:',files.length,'static files');
