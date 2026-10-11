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
try {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-gpu', '--disable-background-networking', '--disable-extensions'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const rejected = [], errors = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (!url.startsWith(origin + '/') || new URL(url).pathname.startsWith('/api/')) { rejected.push(url); return route.abort(); }
    return route.continue();
  });
  await context.addInitScript(() => {
    window.fetch = () => { throw new Error('fetch is disabled for offline smoke test'); };
    window.XMLHttpRequest = class { constructor() { throw new Error('XHR is disabled'); } };
    window.WebSocket = class { constructor() { throw new Error('WebSocket is disabled'); } };
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'networkidle' });
  mkdirSync(resolve(web, '../.test-artifacts'), {recursive:true});
  await page.getByRole('button', {name:'开始主动回忆'}).waitFor();
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-home.png')});
  const startBox = await page.getByRole('button', {name:'开始主动回忆'}).boundingBox();
  assert.ok(startBox.y + startBox.height < 600, 'Primary task must be on the first screen');
  assert.equal(await page.locator('.bottom-nav button').count(), 5);
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).click();
  await page.locator('.word-card textarea').first().waitFor();
  const initialCount = await page.locator('.queue-item').count();
  assert.ok(initialCount > 0);
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-practice.png')});
  const inputBox=await page.locator('.word-card textarea').first().boundingBox();
  assert.ok(inputBox.y + inputBox.height < 600, 'Current question and answer must precede queue');
  const rawState = () => page.evaluate(async () => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('lexis-offline-v1', 2);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('learning', 'readonly');
        const get = tx.objectStore('learning').get('state');
        get.onsuccess = () => resolve(get.result);
        tx.oncomplete = () => db.close();
      };
    });
  });
  let state = await rawState();
  const firstWord = state.batches[0].words[0];
  await context.setOffline(true);
  await page.locator('.word-card textarea').first().fill(firstWord);
  await page.getByRole('button', { name: '显示答案并进入反馈' }).click();
  assert.ok(await page.locator('.word-card textarea').first().isDisabled());
  await page.getByRole('button', { name: '还算顺利', exact: true }).click();
  await page.locator('.word-card').getByText('本次回答已保存。', { exact: false }).waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 1);
  const savedWord = state.attempts[0].word;
  await page.locator('.word-card textarea').nth(1).fill('Today I use ' + savedWord + ' in my work.');
  await page.getByRole('button', { name: '保存重建并进入下一项' }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 2'));
  state = await rawState();
  assert.equal(state.attempts.length, 2);
  assert.equal(state.attempts[1].phase, 'reconstruction');
  // Return to a saved card: its feedback remains and another rating is hidden.
  await page.locator('summary').filter({hasText: '本轮练习与时长'}).click();
  await page.locator('.queue-item').first().click();
  await page.locator('.word-card').getByText('本次回答已保存。', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: '还算顺利', exact: true }).count(), 0);
  await page.getByRole('button', { name: '保存重建并进入下一项' }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 2'));
  assert.equal((await rawState()).attempts.length, 2, 'Returning to a completed card must not save reconstruction twice');
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  await page.getByRole('button', { name: '内置文章', exact: true }).click();
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-reading.png')});
  await page.getByText('离线选句与复述',{exact:true}).click();
  await page.locator('.reader-text .reader-sentence').last().click();
  await page.locator('.reader-layout textarea').fill('Learners need to use language and practise later.');
  await page.getByRole('button', { name: '保存复述', exact: true }).click();
  await page.getByRole('button', { name: '复述已保存', exact: true }).waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 3);
  assert.equal(state.attempts[2].correctness, 'unknown');
  assert.ok(state.attempts[2].source_quote.endsWith('.'));
  await page.getByRole('button', { name: '错题', exact: true }).click();
  await page.getByRole('button', { name: '记录第一条错题' }).click();
  await page.getByLabel('错题题目', {exact:true}).fill('Describe the chart.');
  await page.getByLabel('错题原回答', {exact:true}).fill('There are many evidences.');
  await page.getByLabel('错题参考表达', {exact:true}).fill('There is a great deal of evidence.');
  await page.getByRole('button', {name:'保存错题',exact:true}).click();
  await page.locator('.mistake-card').first().waitFor();
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.getByRole('button', { name: '数据备份', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出学习备份', exact: true }).click();
  const download = await downloadPromise;
  const output = resolve(web, '../.test-artifacts');
  mkdirSync(output, { recursive: true });
  const backup = join(output, 'browser-backup.json');
  await download.saveAs(backup);
  const envelope = JSON.parse(readFileSync(backup, 'utf8'));
  assert.equal(envelope.state.attempts.length, 3);
  assert.equal(envelope.state.mistakes.length, 1);
  await page.screenshot({ path: join(output, 'offline-mobile.png'), fullPage: true });
  // Reopen the static bundle with no backend process. Only the static host is
  // allowed for loading files; application fetch/XHR/WebSocket stay forbidden.
  await context.setOffline(false);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '错题', exact: true }).click();
  await page.locator('.mistake-card').first().waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 3);
  assert.equal(state.mistakes.length, 1);
  // Restore through the actual file picker UI and keep the evidence.
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.getByRole('button', { name: '数据备份', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('button', { name: '确认替换并恢复', exact: true }).click();
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 3);
  assert.ok(state.restoreEpoch);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  assert.deepEqual(rejected, [], 'The app attempted an API or external request');
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.log('PASS: offline startup, review/reconstruction, retelling, backup/import and restart at 390x844; zero API/external requests.');
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
