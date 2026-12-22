import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { tapWord } from './lookup-gestures.mjs';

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
 const output=resolve(web,'../.test-artifacts');mkdirSync(output,{recursive:true});
 for(const width of [320,390,430,768]){
  const context=await browser.newContext({viewport:{width,height:844}});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'我的',exact:true}).click();
  await page.getByRole('button',{name:'深色',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  await page.reload({waitUntil:'networkidle'});assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  if(width===390)await page.screenshot({path:join(output,'mobile-dark-home.png')});
  await page.getByRole('button',{name:'练习',exact:true}).click();
  if(width===390)await page.screenshot({path:join(output,'mobile-dark-practice-hub.png')});
  await page.getByRole('button',{name:'写作与改写',exact:true}).click();
  await page.getByLabel('你的回答 / 练习观察',{exact:true}).fill('I analyze my choices before I decide.');
  await page.getByRole('button',{name:'保存练习',exact:true}).click();
  await page.getByText('练习已保存。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'我的',exact:true}).click();
  await page.getByRole('button',{name:'学习证据',exact:true}).click();
  await page.getByText('看表现，而不只看次数',{exact:true}).waitFor();
  if(width===390)await page.screenshot({path:join(output,'mobile-dark-evidence.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'词库',exact:true}).click();
  await page.getByRole('button',{name:'添加新词',exact:true}).click();
  await page.getByRole('button',{name:'加载 ECDICT 常见词 1000',exact:true}).click();
  await page.getByText('已加载 1000 个候选词，请逐词核对后加入学习。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'我已核对此词，加入学习'}).first().click();
  await page.getByText('13 个可练习词 · 999 个待核对词',{exact:true}).waitFor();
  if(width===390)await page.screenshot({path:join(output,'mobile-dark-library.png')});
  await page.getByRole('button',{name:'我的',exact:true}).click();
  await page.getByRole('button',{name:'学习计划',exact:true}).click();
  await page.getByLabel('每日最多新词（0 为只复习）',{exact:true}).fill('0');
  await page.getByRole('button',{name:'保存学习计划',exact:true}).click();
  await page.getByText('学习计划已保存。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'AI 模型',exact:true}).click();
  await page.locator('.model-fold summary').first().click();
  await page.getByLabel('main 名称',{exact:true}).fill('日常主模型');
  await page.getByRole('button',{name:'保存模型配置',exact:true}).click();
  await page.getByText('模型配置已保存。',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(width===390)await page.screenshot({path:join(output,'mobile-dark-settings.png')});
  await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'浅色',exact:true}).click();
  await page.getByRole('button',{name:'准备离线资源',exact:true}).click();
  await page.getByText('离线资源已准备好。',{exact:true}).waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'开始主动回忆'}).waitFor();
  await context.setOffline(false);
  await page.getByRole('button',{name:'阅读',exact:true}).click();await page.getByRole('button',{name:'A New Paradigm for Language Learning',exact:true}).click();await tapWord(page,'.reading-paragraph','paradigm',2);await page.getByRole('button',{name:'复述这句话',exact:true}).click();
  await page.getByRole('button',{name:'← 返回文章',exact:true}).click();
  assert.ok(await page.locator('.reader-card').isVisible());
  for(const button of await page.locator('.bottom-nav button').all()){const box=await button.boundingBox();assert.ok(box.width>=44&&box.height>=44);}
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS: 320/390/430/768 dark/light restart, content import/review, practice persistence, evidence, plan and model settings; no overflow.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
