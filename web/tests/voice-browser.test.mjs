/** The app's own voice in a real browser: the worker, what is kept, words nobody knows, the choice of a voice, and working offline. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { picture, readState } from './page-state.mjs';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'), build = join(web, 'build'), output = resolve(web, '../.test-artifacts');
mkdirSync(output, { recursive: true });
if (!existsSync(join(build, 'voice/worker.js'))) throw new Error('Run npm run build before browser tests.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.wasm': 'application/wasm' }, asked = [];
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname), path = resolve(build, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (pathname.startsWith('/voice/')) asked.push(pathname.slice(7));
  if (!path.startsWith(build + sep) || !existsSync(path)) { response.writeHead(404); response.end(); return; }
  response.setHeader('Content-Type', mime[extname(path)] ?? 'application/octet-stream');
  response.end(readFileSync(path));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port, executablePath = process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }), page = await context.newPage(), errors = [], calls = [];
  page.setDefaultTimeout(9000);
  page.on('pageerror', (error) => errors.push(error.message));
  // What is heard: clips of the app's voice by their length, and what the system voice was given.
  await context.addInitScript(() => {
    localStorage.setItem('lexis-setup-dismissed', '1');
    window.heard = []; window.spoken = []; window.mute = false;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...rest) { const data = this.buffer.getChannelData(0); window.heard.push({ seconds: this.buffer.duration, peak: data.reduce((most, value) => Math.max(most, Math.abs(value)), 0), at: performance.now() }); return start.apply(this, rest); };
    window.speechSynthesis.speak = (item) => { window.spoken.push([item.lang, item.text]); setTimeout(() => window.mute ? item.onerror?.({ error: 'voice-unavailable' }) : item.onend?.(new Event('end')), 20); };
  });
  await context.route('https://fixture.invalid/**', async (route) => {
    let request = {};
    try { request = JSON.parse(route.request().postDataJSON().messages.at(-1).content); } catch { /* The first question is plain text. */ }
    calls.push(request);
    const content = /read aloud/.test(request.task ?? '') ? JSON.stringify({ words: request.words.map((word) => word === 'blorptastic' ? { word, gb: 'blɔːpˈtæstɪk', us: 'blɔːrpˈtæstɪk' } : { word, gb: 'ˈelɪfənt', us: 'ˈelɪfənt' }) }) : 'Hello.';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }) });
  });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.locator('.bottom-nav').waitFor();
  const button = (name) => page.getByRole('button', { name, exact: true }), home = async () => { while (await page.locator('.bottom-nav').count() === 0) { await page.getByRole('button', { name: /^(返回|退出练习)$/ }).click(); await page.waitForTimeout(60); } }, open = async (...names) => { await home(); for (const name of names) await button(name).first().click(); };
  const heard = () => page.evaluate(() => window.heard.length), next = async (run, count = 1) => { const before = await heard(); await run(); await page.waitForFunction((wanted) => window.heard.length >= wanted, before + count); return page.evaluate((from) => window.heard.slice(from), before); };
  const clips = () => page.evaluate(() => new Promise((done) => { const open = indexedDB.open('lexis-voice', 1); open.onsuccess = () => { const all = open.result.transaction('clips').objectStore('clips').getAllKeys(); all.onsuccess = () => { done(all.result.map(String)); open.result.close(); }; }; }));

  // Nothing of the 35 MB is loaded in a browser before somebody wants to hear something.
  await page.waitForTimeout(4500);
  assert.deepEqual(asked, []);

  // The first card of a round speaks by itself, in the app's voice.
  const [first] = await next(() => page.locator('.today-hero .primary-button, .hero-start, .primary-button').first().click());
  assert.ok(first.seconds > .4 && first.seconds < 2 && first.peak > .1 && first.peak < .95, JSON.stringify(first));
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  // After that the coming words are made in the background, with their sentences, and a tap sounds at once.
  for (let wait = 0; wait < 60 && (await clips()).length < 6; wait++) await page.waitForTimeout(300);
  const kept = await clips(); assert.ok(kept.every((key) => /^1\nbf_isabella\n1\n/.test(key)), kept[0]); assert.ok(kept.some((key) => key.split('\n')[3].includes(' ')), 'sentences too: ' + JSON.stringify(kept));
  let pressed = 0; const [again] = await next(async () => { pressed = await page.evaluate(() => { const at = performance.now(); document.querySelector('.speak-button').click(); return at; }); });
  assert.ok(again.at - pressed < 400, 'a kept clip took ' + Math.round(again.at - pressed) + ' ms');

  // A word from an import that no dictionary has: the system voice reads it and says so; it is never guessed.
  await open('词库', '添加新词'); await page.locator('summary').filter({ hasText: '导入自己的词书' }).click();
  const word = (name, example) => ({ word: name, meaning_zh: '测试词', phonetic: '', example, collocations: [], topics: [], family: [], roots: [], memory_hooks: [] });
  await page.getByLabel('导入词书').setInputFiles({ name: 'pack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/pack', license: 'CC0', version: '1', words: [word('blorptastic', 'What a blorptastic day.'), word('doomscrolling', 'Doomscrolling at night is bad.')] })) });
  await page.waitForTimeout(600);
  assert.ok((await page.evaluate(readState)).extension, 'the state can still be read');
  const say = (text, options = {}) => page.evaluate(([value, more]) => new Promise((done) => { const worker = new Worker('/voice/worker.js', { type: 'module' }); worker.onmessage = ({ data }) => { if (data.id === 1) { done({ ok: data.ok, reason: data.reason, words: data.words, samples: data.pcm?.length, guessed: data.guessed }); worker.terminate(); } }; worker.postMessage({ id: 1, type: 'say', say: { text: value }, style: { voice: 'bf_isabella', speed: 1 }, ...more }); }), [text, options]);
  const strange = await say('blorptastic'); assert.deepEqual([strange.ok, strange.reason, strange.words], [false, 'unknown', ['blorptastic']]);
  const rough = await say('blorptastic', { guess: true }); assert.ok(rough.ok && rough.samples > 9000); assert.deepEqual(rough.guessed, ['blorptastic']);
  assert.ok((await say('doomscrolling')).ok, 'built from its parts'); assert.ok((await say('We met Blorptastic today.')).ok, 'inside a sentence it is read'); assert.equal((await say('你好')).reason, 'unreadable');

  // Looked up from the page: read by the system voice, then learnt from the learner's own model, once.
  await home(); await page.evaluate(() => { const line = document.createElement('p'); line.id = 'probe'; line.textContent = 'blorptastic'; line.style.cssText = 'position:fixed;top:120px;left:20px;z-index:9;font-size:30px;background:#fff'; document.querySelector('.screen').append(line); });
  const look = async () => { await page.locator('#probe').click(); await page.locator('.lookup-word').waitFor(); await button('朗读').click(); };
  await look(); await page.waitForFunction(() => window.spoken.length === 1); assert.deepEqual(await page.evaluate(() => window.spoken[0]), ['en-US', 'blorptastic']);
  await page.getByText('发音词典里没有这个词，用的是手机自带的语音。').waitFor(); await button('关闭释义').click();
  // No system voice either: the letters decide, and the screen says it is a guess.
  await page.evaluate(() => { window.mute = true; }); await next(look); await page.getByText('发音词典里没有这个词，读音是按拼写推测的。').waitFor(); await button('关闭释义').click(); await page.evaluate(() => { window.mute = false; document.getElementById('probe').remove(); });

  await open('设置', 'AI 设置'); await page.getByLabel('服务商', { exact: true }).selectOption('其他'); await page.locator('.fold.quiet > summary').click(); await page.locator('.model-fold summary').first().click();
  for (const id of ['main', 'light']) { await page.getByLabel(id + ' 地址', { exact: true }).fill('https://fixture.invalid/' + id + '/v1'); await page.getByLabel(id + ' 模型', { exact: true }).fill(id + '-fixture'); }
  await button('连接').click(); await page.getByText('连上了。', { exact: true }).waitFor(); await home();
  const probe = (text) => page.evaluate((value) => { document.getElementById('probe')?.remove(); const line = document.createElement('p'); line.id = 'probe'; line.textContent = value; line.style.cssText = 'position:fixed;top:120px;left:20px;z-index:9;font-size:30px;background:#fff'; document.querySelector('.screen').append(line); }, text);
  await probe('blorptastic'); await look(); const wanted = () => calls.filter((call) => /read aloud/.test(call.task ?? ''));
  for (let wait = 0; wait < 60 && !wanted().length; wait++) await page.waitForTimeout(100);
  assert.deepEqual(wanted().map((call) => call.words), [['blorptastic']]); await page.waitForTimeout(700); await button('关闭释义').click();
  const system = await page.evaluate(() => window.spoken.length); await next(look); assert.equal(await page.evaluate(() => window.spoken.length), system, 'the app reads it itself now'); await button('关闭释义').click();
  // An answer that belongs to another word is refused, and the word is not asked about again.
  await probe('quaxity'); await look(); for (let wait = 0; wait < 60 && wanted().length < 2; wait++) await page.waitForTimeout(100);
  await page.waitForTimeout(500); await button('关闭释义').click(); await look(); await page.waitForFunction((before) => window.spoken.length >= before + 2, system); await page.waitForTimeout(1800); assert.equal(wanted().length, 2); await button('关闭释义').click(); await page.evaluate(() => document.getElementById('probe').remove());

  // Another voice, slower, and the phone's own.
  await open('设置', '朗读声音'); assert.equal(await page.getByRole('radio').count(), 5); assert.equal(await page.getByRole('radio', { name: '英音女声' }).getAttribute('aria-checked'), 'true');
  const [normal] = await next(() => page.getByRole('radio', { name: '美音男声' }).click()); await page.waitForTimeout(300); const [slow] = await next(() => button('慢一点').click()); assert.ok(slow.seconds > normal.seconds * 1.1, `${slow.seconds} after ${normal.seconds}`);
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('lexis-voice'), localStorage.getItem('lexis-voice-slow')]), ['am_puck', '1']); await page.getByText('音标仍是英式的。', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await picture(page, { path: join(output, 'voice-settings.png') });
  const silent = await heard(), before = await page.evaluate(() => window.spoken.length); await page.getByRole('radio', { name: '手机自带' }).click(); await page.waitForFunction((count) => window.spoken.length > count, before); assert.equal(await heard(), silent);
  await next(() => page.getByRole('radio', { name: '英音女声' }).click()); await button('返回').click(); await page.getByText('英音女声').waitFor();

  // A long text: cut into pieces, each made while the one before is heard, and stopped at once.
  await open('阅读'); await page.locator('.article-row, .menu-row, .reading-item, article button').first().click(); await page.locator('.reading-paragraph').first().waitFor();
  const read = page.locator('.chip').filter({ has: page.locator('svg') }).first(); await next(() => read.click()); await page.locator('.reading-paragraph.speaking').waitFor(); await read.click(); const stopped = await heard(); await page.waitForTimeout(1500); assert.equal(await heard(), stopped, 'nothing sounds after stopping');

  // Stored in the browser on request, the voice also works without a network.
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; }); await page.reload({ waitUntil: 'networkidle' }); await page.evaluate(() => indexedDB.deleteDatabase('lexis-voice'));
  assert.ok((await say('Everything is stored now.')).ok); await context.setOffline(true); assert.ok((await say('And it still speaks.')).ok, 'offline'); await context.setOffline(false);
  assert.deepEqual(errors, []);
  console.log('Voice: worker, kept clips, unknown words, the learner’s model, choice and pace, long texts and offline use pass.');
} catch (error) { const page = browser.contexts()[0]?.pages()[0]; if (page) { await picture(page, { path: join(output, 'voice-failed.png') }).catch(() => {}); console.log(await page.evaluate(() => JSON.stringify({ heard: window.heard, spoken: window.spoken })).catch(() => '')); } throw error; } finally { await browser.close(); server.close(); }
