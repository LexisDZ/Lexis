import assert from 'node:assert/strict';
import { picture } from './page-state.mjs';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { tapWord } from './lookup-gestures.mjs';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(web, 'build');
if (!existsSync(join(build, 'index.html'))) throw new Error('Run npm run build before browser tests.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webp': 'image/webp' };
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
  const home=async()=>{while(await page.locator('.bottom-nav').count()===0){await page.getByRole('button',{name:'返回',exact:true}).click();await page.waitForTimeout(80);}};
  const fits=async(where)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,where+' overflows at '+width);
  await fits('welcome');
  // The rest runs as an install from before the packs, with the twelve demo words.
  await page.evaluate(()=>localStorage.setItem('lexis-setup-dismissed','1'));await page.reload({waitUntil:'networkidle'});
  await page.getByRole('button',{name:'设置',exact:true}).click();
  await page.getByRole('button',{name:'深色',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  await page.reload({waitUntil:'networkidle'});assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  if(width===390)await picture(page, {path:join(output,'mobile-dark-home.png')});
  await page.locator('.start-button').waitFor();await fits('today');
  await page.locator('.start-button').click();await page.locator('.answer-reveal.study').waitFor();await fits('new word');await page.getByRole('button',{name:'先考考我',exact:true}).click();await page.locator('.word-card textarea').fill('analyze');await page.keyboard.press('Enter');await page.locator('.rating-grid').waitFor();await fits('session');
  for(const button of await page.locator('.rating-button').all()){const box=await button.boundingBox();assert.ok(box.width>=44&&box.height>=44);}
  await page.getByRole('button',{name:'退出练习',exact:true}).click();
  await page.getByRole('button',{name:'更多练习',exact:true}).click();
  if(width===390)await picture(page, {path:join(output,'mobile-dark-practice-hub.png')});
  await page.getByRole('button',{name:'写作',exact:true}).click();
  await page.getByLabel('你的回答',{exact:true}).fill('I analyze my choices before I decide.');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.getByText('已保存。',{exact:true}).waitFor();
  await home();await page.locator('.agent-bar').click();await fits('agent');await home();await page.getByRole('button',{name:'设置',exact:true}).click();
  // With a character: every page still fits, and the figure stands on no button of the home page.
  await page.getByRole('button',{name:'形象',exact:true}).click();await fits('characters');await page.getByRole('button',{name:'千问大小姐',exact:true}).click();await page.locator('.companion-stage').waitFor();await page.locator('summary').filter({hasText:'人设'}).click();await fits('character');
  for(const pick of await page.locator('.companion-pick').all()){const box=await pick.boundingBox();assert.ok(box.width>=44&&box.height>=44);}
  await home();await page.locator('.pet-says').waitFor();await fits('today with a figure');
  {const figure=await page.locator('.pet-body').boundingBox();for(const other of ['.ring-minutes','.start-button','.top-bar .icon-button','.agent-bar']){const box=await page.locator(other).first().boundingBox();assert.ok(figure.x>=box.x+box.width||figure.x+figure.width<=box.x||figure.y>=box.y+box.height||figure.y+figure.height<=box.y,`the figure covers ${other} at ${width}`);}}
  if(width===390)await picture(page, {path:join(output,'mobile-dark-companion.png')});
  await page.locator('.pet-body').click();await page.locator('.figure-says').waitFor();await fits('agent with a figure');await home();await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'图标',exact:true}).click();await page.locator('.icon-grid img').first().waitFor();await fits('icons');for(const pick of await page.locator('.icon-pick label').all()){const box=await pick.boundingBox();assert.ok(box.width>=44&&box.height>=44);}await page.getByRole('button',{name:'返回',exact:true}).click();await page.getByRole('button',{name:'形象',exact:true}).click();await page.getByRole('button',{name:'不用',exact:true}).click();await page.getByText('让谁陪你学？',{exact:true}).waitFor();await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'它眼中的我',exact:true}).click();await page.getByText('它记得的事',{exact:true}).waitFor();await fits('about');await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'学习记录',exact:true}).click();
  await page.getByText('过几天还记得吗',{exact:true}).waitFor();
  if(width===390)await picture(page, {path:join(output,'mobile-dark-evidence.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await home();await page.getByRole('button',{name:'词库',exact:true}).click();
  await page.getByRole('button',{name:'添加新词',exact:true}).click();
  await fits('packs');await page.locator('summary').filter({hasText:'常用 1000 词'}).click();await page.getByRole('button',{name:'挑词',exact:true}).click();
  // Each word shows its meaning before it can be added; one can be left out and the rest of the page added together.
  await page.getByPlaceholder('在 1000 个词里找',{exact:true}).waitFor();
  await page.locator('.word-row > summary').first().click();
  await page.getByRole('button',{name:'先不加',exact:true}).first().click();
  await page.locator('.word-row > summary').first().click();
  await page.getByRole('button',{name:'只加这个',exact:true}).first().click();
  await page.getByPlaceholder('在 999 个词里找',{exact:true}).waitFor();
  await page.getByRole('button',{name:'加入这 10 个词',exact:true}).click();
  await page.getByText('已加入 10 个词。',{exact:true}).waitFor();
  await page.getByPlaceholder('在 989 个词里找',{exact:true}).waitFor();await fits('review');
  if(width===390)await picture(page, {path:join(output,'mobile-dark-library.png')});
  await home();await page.getByPlaceholder('搜索 23 个在学的词',{exact:true}).waitFor();
  await page.getByRole('button',{name:'设置',exact:true}).click();
  await page.getByRole('button',{name:'学习计划',exact:true}).click();
  await page.getByRole('group',{name:'每天最多几个新词'}).getByRole('button',{name:'不学',exact:true}).click();await fits('plan');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.getByText('已保存。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'AI 设置',exact:true}).click();
  // A known service needs a model name and a key only; disconnecting keeps what was typed.
  await page.getByRole('button',{name:'连接',exact:true}).click();await page.getByText('请填写主模型地址和模型名',{exact:false}).waitFor();
  await page.getByLabel('main 模型',{exact:true}).fill('fixture-model');await page.getByLabel('main 密钥',{exact:true}).fill('wrong-key');
  await context.route('https://api.deepseek.com/**',route=>route.fulfill({status:401,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{}'}));
  await page.getByRole('button',{name:'连接',exact:true}).click();
  await page.getByText('正在使用 fixture-model',{exact:true}).waitFor();
  await page.getByText('已保存，但没有收到回答。',{exact:false}).waitFor();
  await page.getByRole('button',{name:'断开',exact:true}).click();
  await page.getByRole('button',{name:'连接',exact:true}).waitFor();assert.equal(await page.getByLabel('main 模型',{exact:true}).inputValue(),'fixture-model');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(width===390)await picture(page, {path:join(output,'mobile-dark-settings.png')});
  await page.getByRole('button',{name:'返回',exact:true}).click();
  await page.getByRole('button',{name:'浅色',exact:true}).click();
  await page.getByLabel('减少透明效果',{exact:true}).check();
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.icon-button')).backdropFilter),'none');
  await page.getByLabel('减少透明效果',{exact:true}).uncheck();
  await page.locator('summary').filter({hasText:'断网也能打开'}).click();
  await page.getByRole('button',{name:'存到浏览器',exact:true}).click();
  await page.getByText('存好了。',{exact:true}).waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'今天',exact:true}).waitFor();
  await context.setOffline(false);
  await page.getByRole('button',{name:'阅读',exact:true}).click();await page.getByRole('button',{name:'A New Paradigm for Language Learning',exact:true}).click();await page.locator('.reading-paragraph mark').first().waitFor();await tapWord(page,'.reading-paragraph','paradigm',2);await page.getByRole('button',{name:'复述这句话',exact:true}).click();
  await page.getByRole('button',{name:'回到文章',exact:true}).click();
  assert.ok(await page.locator('.reader-card').isVisible());
  await home();
  for(const button of await page.locator('.bottom-nav button').all()){const box=await button.boundingBox();assert.ok(box.width>=44&&box.height>=44);}
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS: 320/390/430/768 dark/light restart, content import/review, practice persistence, evidence, plan and model settings; no overflow.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
