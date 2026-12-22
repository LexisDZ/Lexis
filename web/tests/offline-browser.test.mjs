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
  const start = page.locator('.start-button');
  /** Subpages have a back button and no tab bar. */
  const home = async () => { while (await page.locator('.bottom-nav').count() === 0) { await page.getByRole('button', { name: '返回', exact: true }).click(); await page.waitForTimeout(80); } };
  // First run: three taps, a page on how a card works, one on the agent, then the first round. Back leads to Today, not to the questions.
  await page.getByRole('heading', { name: '主要为了什么', exact: false }).waitFor();
  assert.equal(await page.locator('.bottom-nav').count(), 0);
  await page.getByRole('button', { name: '四级', exact: true }).click();
  await page.getByRole('button', { name: '能读短文', exact: false }).click();
  await page.getByRole('button', { name: '20 分钟', exact: true }).click();
  await page.getByRole('button', { name: '知道了', exact: true }).click();
  await page.getByRole('button', { name: '开始背词', exact: true }).click();
  await page.locator('.word-card textarea').first().waitFor();
  await page.goBack();
  await start.waitFor();
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-home.png')});
  const startBox = await start.boundingBox();
  assert.ok(startBox.y + startBox.height < 600, 'Primary task must be on the first screen');
  assert.equal(await page.locator('.bottom-nav button').count(), 3);
  await start.click();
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
  assert.deepEqual([state.extension.profile.goal, state.extension.profile.level, state.extension.profile.dailyMinutes], ['四级', '能读短文', 20]);
  assert.deepEqual(state.extension.packs, ['cet4']);
  /** The word behind the meaning on screen. */
  const wordOnCard = async () => { const meaning = await page.locator('.prompt-main').innerText(); return state.extension.catalog.find((entry) => entry.meaning_zh === meaning).word; };
  const firstWord = await wordOnCard();
  // One tap gives a dictionary gloss and two taps the sentence, from bundled data: fetch stays disabled.
  const clueWord = (await page.locator('.sentence-clue').innerText()).match(/[A-Za-z]{5,}/)[0];
  await tapWord(page, '.sentence-clue', clueWord);
  await page.getByRole('dialog', { name: '单词释义' }).getByText('词典释义来自 ECDICT', { exact: false }).waitFor();
  await tapWord(page, '.sentence-clue', clueWord, 2);
  await page.getByRole('dialog', { name: '句子翻译' }).getByText('整句翻译要先连接 AI', { exact: false }).waitFor();
  assert.ok(await page.locator('.gloss-list li').count() > 0, 'Without AI a sentence falls back to offline word glosses');
  await page.getByRole('button', { name: '关闭释义', exact: true }).click();
  await context.setOffline(true);
  await page.locator('.word-card textarea').first().fill(firstWord);
  await page.keyboard.press('Enter');
  await page.locator('.answer-check').getByText('对了', { exact: true }).waitFor();
  await page.locator('.rating-grid').getByText('天后', { exact: false }).first().waitFor();
  // One tap on a rating saves and moves on; an optional sentence is saved with it.
  await page.locator('summary').filter({ hasText: '用法和造句' }).click();
  await page.locator('.word-card .reconstruction textarea').fill('Today I use ' + firstWord + ' in my work.');
  await page.screenshot({path:resolve(web, '../.test-artifacts/compare-card.png')});
  await page.getByRole('button', { name: '记得', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.startsWith('2'));
  await page.locator('.saved-note').getByText('上一个：3 天后', { exact: false }).waitFor();
  assert.ok(await page.evaluate(() => document.activeElement?.tagName !== 'TEXTAREA'), 'a first meeting does not open the keyboard');
  state = await rawState();
  assert.equal(state.attempts.length, 2);
  assert.equal(state.attempts[0].word, firstWord);
  assert.equal(state.attempts[1].phase, 'reconstruction');
  // Return to a saved card: its feedback remains and another rating is hidden.
  await page.locator('summary').filter({hasText: '更多'}).click();
  await page.locator('.queue-item').first().click();
  await page.locator('.word-card').getByText('已记下，3 天后再问你。', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: '记得', exact: true }).count(), 0);
  await page.getByRole('button', { name: '下一个', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.startsWith('2'));
  assert.equal((await rawState()).attempts.length, 2, 'Returning to a completed card must not save reconstruction twice');
  // The session is full-screen: no tab bar until the learner exits, and progress survives the exit.
  assert.equal(await page.locator('.bottom-nav').count(), 0);
  await page.getByRole('button', { name: '退出练习', exact: true }).click();
  await page.getByRole('button', { name: '接着背', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.startsWith('2'));
  // "Don't know" shows the answer, records the lapse and stays for study; moving on writes nothing more.
  const beforeSkip = (await rawState()).attempts.length;
  const roundSize = await page.locator('.queue-item').count();
  await page.getByRole('button', { name: '不认识', exact: true }).click();
  await page.locator('.word-card').getByText('隔几个词再问你。', { exact: false }).waitFor();
  await page.getByRole('button', { name: '下一个', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.queue-item.active')?.textContent?.startsWith('3'));
  state = await rawState();
  assert.equal(state.attempts.length, beforeSkip + 1, 'Skipping the sentence records only the review');
  assert.equal(state.attempts.at(-1).phase, 'study');
  assert.equal(state.attempts.at(-1).confidence, null, 'An untouched confidence scale is not a self-report');
  // A wrong typed answer cannot be rated as fine: the only way on is to record the lapse.
  await page.locator('.word-card textarea').first().fill('zzzz');
  await page.getByRole('button', { name: '看答案', exact: true }).click();
  await page.getByRole('button', { name: '知道了，等会儿再问我', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '记得', exact: true }).count(), 0);
  // The missed word is asked again in this round; passing it then leads to tomorrow, so there is nothing to grade.
  const missedWord = state.attempts.at(-1).word;
  assert.equal(await page.locator('.queue-item').count(), roundSize + 1);
  await page.locator('summary').filter({hasText: '更多'}).click();
  // One wrong letter is named as such, and there is no fine-grained rating for it.
  await page.locator('.queue-item').nth(3).click();
  const fourth = await wordOnCard();
  await page.locator('.word-card textarea').first().fill(fourth.slice(0, -3) + fourth.slice(-2));
  await page.keyboard.press('Enter');
  await page.locator('.answer-check').getByText('只差一个字母', { exact: true }).waitFor();
  assert.equal(await page.locator('.rating-button').count(), 2);
  await page.locator('.queue-item').last().click();
  await page.locator('.word-card').getByText('再问一次', { exact: true }).waitFor();
  await page.locator('.word-card textarea').first().fill(missedWord);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '想起来了', exact: true }).waitFor();
  assert.equal(await page.locator('.rating-button').count(), 2);
  await page.screenshot({path:resolve(web, '../.test-artifacts/relearn-card.png')});
  await page.getByRole('button', { name: '想起来了', exact: true }).click();
  await page.getByRole('heading', { name: '背完了' }).waitFor();
  await page.screenshot({path:resolve(web, '../.test-artifacts/session-summary.png')});
  assert.equal((await rawState()).attempts.at(-1).gap_days, 0);
  await page.getByRole('button', { name: '今天先到这', exact: true }).click();
  // Back returns to where the learner came from, not a fixed parent.
  await page.getByRole('button', { name: '更多练习', exact: true }).click();
  await page.getByRole('button', { name: '听写', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '听写', exact: true }).waitFor();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: '今天', exact: true }).waitFor();
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  await page.getByRole('button', { name: 'A New Paradigm for Language Learning', exact: true }).click();
  await page.screenshot({path:resolve(web, '../.test-artifacts/mobile-reading.png')});
  await tapWord(page, '.reading-paragraph', 'learners');
  await page.getByRole('button', { name: '加入词库', exact: true }).click();
  await page.getByText('等你确认', { exact: true }).waitFor();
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
  // The looked-up word waits on Today, and one tap there adds it after its meaning has been shown.
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await page.getByRole('button', { name: '确认新词', exact: true }).click();
  await page.locator('.word-row', { hasText: 'learner' }).waitFor();
  await page.getByRole('button', { name: '加入这 1 个词', exact: true }).click();
  await page.getByRole('heading', { name: '都确认完了' }).waitFor();
  assert.equal((await rawState()).extension.catalog.find((entry) => entry.word === 'learner').reviewed, true);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '更多练习', exact: true }).click();
  await page.getByRole('button', { name: '说错的', exact: true }).click();
  await page.getByRole('button', { name: '＋ 记一条', exact: true }).click();
  await page.getByLabel('错题题目', {exact:true}).fill('Describe the chart.');
  await page.getByLabel('错题原回答', {exact:true}).fill('There are many evidences.');
  await page.getByLabel('错题参考表达', {exact:true}).fill('There is a great deal of evidence.');
  await page.getByRole('button', {name:'保存错题',exact:true}).click();
  await page.locator('.mistake-card').first().waitFor();
  await home();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '数据备份', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出备份', exact: true }).click();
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
  await page.getByRole('button', { name: '更多练习', exact: true }).click();
  await page.getByRole('button', { name: '说错的', exact: true }).click();
  await page.locator('.mistake-card').first().waitFor();
  state = await rawState();
  assert.equal(state.attempts.length, 5);
  assert.equal(state.mistakes.length, 1);
  // Restore through the actual file picker UI and keep the evidence.
  await home();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '数据备份', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(backup);
  await page.getByRole('button', { name: '确认替换并恢复', exact: true }).click();
  await page.getByRole('heading', { name: '今天', exact: true }).waitFor();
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
