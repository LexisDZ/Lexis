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
  // One tap gives a dictionary gloss and two taps the sentence, from bundled data: fetch stays disabled.
  const clueWord = (await page.locator('.sentence-clue').innerText()).match(/[A-Za-z]{5,}/)[0];
  await tapWord(page, '.sentence-clue', clueWord);
  await page.getByRole('dialog', { name: '单词释义' }).getByText('词典释义来自 ECDICT', { exact: false }).waitFor();
  await tapWord(page, '.sentence-clue', clueWord, 2);
  await page.getByRole('dialog', { name: '句子翻译' }).getByText('整句翻译需要联网 AI', { exact: false }).waitFor();
  assert.ok(await page.locator('.gloss-list li').count() > 0, 'Without AI a sentence falls back to offline word glosses');
  await page.getByRole('button', { name: '关闭释义', exact: true }).click();
  await context.setOffline(true);
  await page.locator('.word-card textarea').first().fill(firstWord);
  await page.keyboard.press('Enter');
  await page.locator('.answer-check').getByText('与参考一致', { exact: true }).waitFor();
  await page.locator('.rating-grid').getByText('天后', { exact: false }).first().waitFor();
  // One tap on a rating saves and moves on; an optional sentence is saved with it.
  await page.locator('summary').filter({ hasText: '用它造个句（可选）' }).click();
  await page.locator('.word-card .reconstruction textarea').fill('Today I use ' + firstWord + ' in my work.');
  await page.screenshot({path:resolve(web, '../.test-artifacts/compare-card.png')});
  await page.getByRole('button', { name: '还算顺利', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 2'));
  await page.locator('.saved-note').getByText('已保存 · 3 天后', { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.activeElement?.tagName !== 'TEXTAREA'), 'a first meeting does not open the keyboard');
  state = await rawState();
  assert.equal(state.attempts.length, 2);
  assert.equal(state.attempts[0].word, firstWord);
  assert.equal(state.attempts[1].phase, 'reconstruction');
  // Return to a saved card: its feedback remains and another rating is hidden.
  await page.locator('summary').filter({hasText: '本轮任务'}).click();
  await page.locator('.queue-item').first().click();
  await page.locator('.word-card').getByText('本次回答已保存。', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: '还算顺利', exact: true }).count(), 0);
  await page.getByRole('button', { name: '下一项', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 2'));
  assert.equal((await rawState()).attempts.length, 2, 'Returning to a completed card must not save reconstruction twice');
  // The session is full-screen: no tab bar until the learner exits, and progress survives the exit.
  assert.equal(await page.locator('.bottom-nav').count(), 0);
  await page.getByRole('button', { name: '退出练习', exact: true }).click();
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).waitFor();
  await page.getByText('项待完成', { exact: true }).waitFor();
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 2'));
  // "Don't know" shows the answer, records the lapse and stays for study; moving on writes nothing more.
  const beforeSkip = (await rawState()).attempts.length;
  const roundSize = await page.locator('.queue-item').count();
  await page.getByRole('button', { name: '不认识', exact: true }).click();
  await page.locator('.word-card').getByText('隔几项会再问你一次。', { exact: false }).waitFor();
  await page.getByRole('button', { name: '下一项', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.includes('目标 3'));
  state = await rawState();
  assert.equal(state.attempts.length, beforeSkip + 1, 'Skipping the sentence records only the review');
  assert.equal(state.attempts.at(-1).phase, 'study');
  assert.equal(state.attempts.at(-1).confidence, null, 'An untouched confidence scale is not a self-report');
  // A wrong typed answer cannot be rated as fine: the only way on is to record the lapse.
  await page.locator('.word-card textarea').first().fill('zzzz');
  await page.getByRole('button', { name: '显示答案并进入反馈' }).click();
  await page.getByRole('button', { name: '记为没想起来，继续', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '还算顺利', exact: true }).count(), 0);
  // The missed word is asked again in this round; passing it then leads to tomorrow, so there is nothing to grade.
  const missedWord = state.attempts.at(-1).word;
  assert.equal(await page.locator('.queue-item').count(), roundSize + 1);
  await page.locator('summary').filter({hasText: '本轮任务'}).click();
  // One wrong letter is named as such, and there is no fine-grained rating for it.
  await page.locator('.queue-item').nth(3).click();
  const fourth = state.batches[0].words[3];
  await page.locator('.word-card textarea').first().fill(fourth.slice(0, 2) + fourth.slice(3));
  await page.keyboard.press('Enter');
  await page.locator('.answer-check').getByText('只差一个字母，不算忘记', { exact: true }).waitFor();
  assert.equal(await page.locator('.rating-button').count(), 2);
  await page.locator('.queue-item').last().click();
  await page.locator('.word-card').getByText('重练', { exact: true }).waitFor();
  await page.locator('.word-card textarea').first().fill(missedWord);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '想起来了', exact: true }).waitFor();
  assert.equal(await page.locator('.rating-button').count(), 2);
  await page.screenshot({path:resolve(web, '../.test-artifacts/relearn-card.png')});
  await page.getByRole('button', { name: '想起来了', exact: true }).click();
  await page.getByRole('heading', { name: '本轮练习完成' }).waitFor();
  await page.screenshot({path:resolve(web, '../.test-artifacts/session-summary.png')});
  assert.equal((await rawState()).attempts.at(-1).gap_days, 0);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  // Back returns to where the learner came from, not a fixed parent.
  await page.getByRole('button', { name: '去阅读', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).waitFor();
  await page.goBack();
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).waitFor();
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).click();
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-reading.png')});
  await tapWord(page, '.reading-paragraph', 'learners');
  await page.getByRole('button', { name: '加入生词本', exact: true }).click();
  await page.getByText('已在待核对词库', { exact: true }).waitFor();
  const added = (await rawState()).extension.catalog.find((entry) => entry.word === 'learner');
  assert.ok(added && added.reviewed === false && added.source_url.includes('ECDICT'), 'A looked-up word enters the library as an unreviewed, sourced candidate');
  await tapWord(page, '.reading-paragraph', 'coherent', 2);
  await page.getByRole('button', { name: '复述这句话', exact: true }).click();
  await page.locator('.reader-layout textarea').fill('Learners need to use language and practise later.');
  await page.getByRole('button', { name: '保存复述', exact: true }).click();
  await page.getByRole('button', { name: '复述已保存', exact: true }).waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 5);
  assert.equal(state.attempts.at(-1).correctness, 'unknown');
  assert.ok(state.attempts.at(-1).source_quote.endsWith('.'));
  await page.getByRole('button', { name: '练习', exact: true }).click();
  await page.getByRole('button', { name: '错题重做', exact: true }).click();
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
  assert.equal(envelope.state.attempts.length, 5);
  assert.equal(envelope.state.mistakes.length, 1);
  await page.screenshot({ path: join(output, 'offline-mobile.png'), fullPage: true });
  // Reopen the static bundle with no backend process. Only the static host is
  // allowed for loading files; application fetch/XHR/WebSocket stay forbidden.
  await context.setOffline(false);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '练习', exact: true }).click();
  await page.getByRole('button', { name: '错题重做', exact: true }).click();
  await page.locator('.mistake-card').first().waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 5);
  assert.equal(state.mistakes.length, 1);
  // Restore through the actual file picker UI and keep the evidence.
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.getByRole('button', { name: '数据备份', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('button', { name: '确认替换并恢复', exact: true }).click();
  await page.getByRole('button', { name: '开始主动回忆', exact: true }).waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 5);
  assert.ok(state.restoreEpoch);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  assert.deepEqual(rejected, [], 'The app attempted an API or external request');
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.log('PASS: offline startup, word/sentence lookup, review/reconstruction, retelling, backup/import and restart at 390x844; zero API/external requests.');
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
