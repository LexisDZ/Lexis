import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(web, 'build');
if (!existsSync(join(build, 'index.html'))) throw new Error('Run npm run build before browser tests.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const path = resolve(build, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!path.startsWith(build + sep) || !existsSync(path)) { response.writeHead(404); response.end(); return; }
  response.setHeader('Content-Type', mime[extname(path)] ?? 'application/octet-stream');
  response.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const executablePath = process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

let browser;
try{
 browser=await chromium.launch({executablePath,headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const calls=[];
 const words=['journey','ticket','luggage'].map(word=>({word,meaning_zh:'旅行相关释义',example:'We discuss '+word+' today.',collocations:['my '+word],memory_hook:'想象一次旅行。',reason:'适合机场交流。'}));
 await context.route('https://fixture.invalid/**',async route=>{
  calls.push({url:route.request().url(),body:route.request().postDataJSON()});
  const request=JSON.parse(route.request().postDataJSON().messages.at(-1).content);
let content=JSON.stringify({words});
if(request.history){content=JSON.stringify({reply:'That sounds like a good plan.',feedback:'意思清楚，可以补充具体细节。',next_question:'What will you do next?'});}
else if(request.activities){const order=[...request.activities].reverse().sort((a,b)=>Number(a.status==='new')-Number(b.status==='new'));content=JSON.stringify({summary:'先检索再关联主题，穿插不同语境。',order:order.map(x=>({id:x.id,reason:'Agent 按主题与回忆证据编排',connection:'避免集中相似词'}))});}
else if(request.target_length){const targets=request.targets.map(x=>x.word);const paragraph='A traveler thinks about '+targets.join(', ')+'. She meets a friend at a small station and they discuss a simple plan for the afternoon. They decide to leave early, take some water and look at a map together. The friend asks a question and she explains the plan in her own words.';content=JSON.stringify({title:'A planned afternoon',paragraphs:[paragraph,paragraph],target_words:targets,questions:[{question:'Where do they meet?',answer:'At a station.',evidence_quote:'a small station'},{question:'What do they take?',answer:'Water.',evidence_quote:'take some water'}],retell_task:'Retell the plan.',transfer_task:'Plan your own afternoon.',difficulty_note:'Short sentences and familiar context; level unverified.'});}
else if(request.selected){content=JSON.stringify({quote:request.selected,translation:'语境中的意思',explanation:'结合本句的结构与含义。',usage:'用于当前场景的表达。',uncertainty:'AI 解释仍需核对。',practice:'换一个场景使用这个表达。'});}
if(route.request().url().includes('/light/'))content='invalid json';
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({choices:[{finish_reason:'stop',message:{content}}]})});
 });
 await page.goto(origin,{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'我的',exact:true}).click();
 await page.getByRole('button',{name:'AI 模型',exact:true}).click();
 for(const id of ['main','light']){
  await page.locator('.model-fold summary').nth(id==='main'?0:1).click();
  await page.getByLabel(id+' 地址',{exact:true}).fill('https://fixture.invalid/'+id+'/v1');
  await page.getByLabel(id+' 模型',{exact:true}).fill(id+'-fixture');
 }
 await page.locator('summary').filter({hasText:'任务与模型分配'}).click();
 await page.getByLabel('练习材料 路由',{exact:true}).selectOption('light');
 await page.getByLabel('启用联网 AI',{exact:true}).check();
 await page.getByRole('button',{name:'保存模型配置',exact:true}).click();
 await page.getByText('模型配置已保存。',{exact:true}).waitFor();
 await page.getByRole('button',{name:'返回我的',exact:true}).click();
 await page.getByRole('button',{name:'词书与记忆',exact:true}).click();
 await page.getByLabel('本批主题',{exact:true}).fill('机场交流');
 await page.getByLabel('生成数量',{exact:true}).selectOption('3');
 await page.getByRole('button',{name:'生成单词并存入词库',exact:true}).click();
 await page.getByText('已存入词库 3 个 AI 候选词。核对后即可加入学习。',{exact:true}).waitFor();
 assert.equal(calls.length,2);assert.ok(calls[0].url.includes('/light/')&&calls[1].url.includes('/main/'));
 const article=page.locator('article').filter({hasText:'journey · AI 生成，待核对'});
 await article.getByText('编辑与来源核对',{exact:true}).click();
 await article.getByLabel('词条释义',{exact:true}).fill('旅程；旅行');
 await article.getByLabel('词条修订理由',{exact:true}).fill('核对旅行场景的释义');
 await article.getByRole('button',{name:'保存修订',exact:true}).click();
 await article.getByText('修订已保存。',{exact:true}).waitFor();
 await article.getByRole('button',{name:'我已核对此词，加入学习'}).click();
 await page.getByRole('button',{name:'练习',exact:true}).click();
 await page.getByText('Agent 已安排顺序',{exact:true}).waitFor();
 await page.locator('summary').filter({hasText:'为什么现在练这个词？'}).click();
 await page.getByText('Agent 按主题与回忆证据编排',{exact:true}).waitFor();
 const planner=calls.find(x=>JSON.parse(x.body.messages.at(-1).content).activities);assert.ok(planner);
 const state=await page.evaluate(()=>new Promise((resolve,reject)=>{const open=indexedDB.open('lexis-offline-v1',2);open.onsuccess=()=>{const db=open.result,tx=db.transaction('learning'),r=tx.objectStore('learning').get('state');r.onsuccess=()=>resolve(r.result);tx.oncomplete=()=>db.close();};open.onerror=()=>reject(open.error);}));
 assert.equal(state.extension.catalog.length,3);assert.equal(state.extension.catalog[0].generation.model,'main-fixture');
 await page.getByRole('button',{name:'阅读',exact:true}).click();
await page.getByRole('button',{name:'我的材料',exact:true}).click();
await page.getByRole('button',{name:'AI 生成阅读文章',exact:true}).click();
await page.getByRole('heading',{name:'A planned afternoon',exact:true}).waitFor();
await page.locator('.reading-token').filter({hasText:/^traveler$/}).first().click();
await page.getByRole('dialog').getByText('语境中的意思',{exact:true}).waitFor();
 mkdirSync(resolve(web,'../.test-artifacts'),{recursive:true});
 await page.screenshot({path:resolve(web,'../.test-artifacts/reading-agent-sheet.png')});
await page.getByRole('button',{name:'关闭阅读解释'}).click();
assert.equal(await page.getByRole('dialog').count(),0);
await page.getByRole('button',{name:'点句解释',exact:true}).click();
await page.locator('.sentence-token').first().click();
await page.getByRole('dialog').getByText('语境中的意思',{exact:true}).waitFor();
await page.getByRole('button',{name:'关闭阅读解释'}).click();
await page.reload({waitUntil:'networkidle'});
await page.getByRole('button',{name:'阅读',exact:true}).click();await page.getByRole('button',{name:'我的材料',exact:true}).click();
await page.getByRole('button',{name:'A planned afternoon',exact:true}).waitFor();
 await page.getByRole('button',{name:'我的',exact:true}).click();await page.getByRole('button',{name:'词书与记忆',exact:true}).click();
 await page.getByText('13 个可练习词 · 2 个待核对词',{exact:true}).waitFor();
 await page.getByRole('button',{name:'我的',exact:true}).click();
 await page.getByRole('button',{name:'AI 模型',exact:true}).click();
 await page.locator('.model-fold summary').first().click();
 await page.getByLabel('main 地址',{exact:true}).fill('https://fixture.invalid/main/v1');
 await page.getByLabel('main 模型',{exact:true}).fill('main-fixture');
 await page.getByLabel('启用联网 AI',{exact:true}).check();
 await page.getByRole('button',{name:'保存模型配置',exact:true}).click();
 await page.getByText('模型配置已保存。',{exact:true}).waitFor();
 await page.getByRole('button',{name:'我的',exact:true}).click();
await page.getByRole('button',{name:'多技能练习',exact:true}).click();
await page.getByText('多轮情景对话',{exact:true}).click();
await page.getByLabel('你的下一句话',{exact:true}).fill('I would like a ticket.');
await page.getByRole('button',{name:'发送并继续对话',exact:true}).click();
await page.getByText('意思清楚，可以补充具体细节。',{exact:true}).waitFor();
await page.getByLabel('你的下一句话',{exact:true}).fill('I will go to London.');
await page.getByRole('button',{name:'发送并继续对话',exact:true}).click();
await page.waitForFunction(()=>document.querySelectorAll('.conversation-turn').length===4);
const conversations=calls.map(x=>JSON.parse(x.body.messages.at(-1).content)).filter(x=>x.history);assert.equal(conversations[1].history.length,2);
await page.getByRole('button',{name:'我的',exact:true}).click();
await page.getByRole('button',{name:'多技能练习',exact:true}).click();
await page.getByText('多轮情景对话',{exact:true}).click();
await page.getByRole('button',{name:'继续上次对话',exact:true}).click();
assert.equal(await page.locator('.conversation-turn').count(),4);
await page.getByLabel('你的回答 / 练习观察',{exact:true}).fill('I analyze my choices.');
await page.getByRole('button',{name:'保存练习',exact:true}).click();
await page.getByText('练习已保存。',{exact:true}).waitFor();
await page.getByRole('button',{name:'进入下一步：换一种表达',exact:true}).click();
await page.locator('.selected-quote').filter({hasText:'给同事提出一个工作建议'}).waitFor();
await page.getByRole('button',{name:'我的',exact:true}).click();await page.getByRole('button',{name:'学习证据',exact:true}).click();
await page.getByRole('heading',{name:'我的能力地图',exact:true}).waitFor();
await page.locator('summary').filter({hasText:'写作与改写'}).last().click();
await page.getByText('人工核对这次产出',{exact:true}).click();
await page.getByLabel('评分依据与建议',{exact:true}).fill('主旨清楚；需要更多细节。');
await page.getByRole('button',{name:'保存人工核对',exact:true}).click();
await page.getByText('人工核对已独立保存。',{exact:true}).waitFor();
await page.getByText('个人学习比较：先回忆还是先看答案？',{exact:true}).click();
await page.getByLabel('我理解此比较的局限，并同意在本机记录计划与回答',{exact:true}).check();
await page.getByRole('button',{name:'建立并固定比较计划',exact:true}).click();
await page.getByText('先尝试回忆',{exact:true}).waitFor();
await page.getByRole('button',{name:'保存这一步',exact:true}).click();
await page.getByRole('button',{name:'继续',exact:true}).click();
await page.getByText('先看参考，再自己表达',{exact:true}).waitFor();
assert.deepEqual(errors,[]);
 console.log('PASS: generated vocabulary, invalid specialist -> main fallback, Agent queue order, generated reading/questions, word/sentence sheet, persistence.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
