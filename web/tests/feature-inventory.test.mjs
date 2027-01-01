/**
 * Everything the app can do, done once through the real screens and checked in the stored data. Screens get
 * simplified; this list is what must survive it. Remove an entry only when the feature itself is dropped on purpose.
 */
import { readState, writeOldState, picture } from './page-state.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { tapWord } from './lookup-gestures.mjs';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = join(web, 'build'), output = resolve(web, '../.test-artifacts');
mkdirSync(output, { recursive: true });
if (!existsSync(join(build, 'index.html'))) throw new Error('Run npm run build before browser tests.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.webp': 'image/webp' };
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const path = resolve(build, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!path.startsWith(build + sep) || !existsSync(path)) { response.writeHead(404); response.end(); return; }
  response.setHeader('Content-Type', mime[extname(path)] ?? 'application/octet-stream');
  response.end(readFileSync(path));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port;
const executablePath = process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const done = [], failed = [];
let browser;

/** One learner in one browser, with the shortcuts every feature below needs. Without `guide`, an install from before the packs: the twelve demo words. */
async function learner({ guide = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, reducedMotion: 'reduce', permissions: ['microphone'] });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (error) => errors.push(error.message));
  if (!guide) await context.addInitScript(() => localStorage.setItem('lexis-setup-dismissed', '1'));
  await page.goto(origin, { waitUntil: 'networkidle' });
  if (!guide) await page.locator('.bottom-nav').waitFor();
  const button = (name, options = {}) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}), ...options });
  const tap = (name) => button(name).first().click();
  const home = async () => { while (await page.locator('.bottom-nav').count() === 0) { await page.getByRole('button', { name: /^(返回|退出练习)$/ }).click(); await page.waitForTimeout(60); } };
  const open = async (...names) => { await home(); for (const name of names) await tap(name); };
  const fold = (text, scope = page) => scope.locator('summary').filter({ hasText: text }).first().click();
  const says = (text, exact = true) => page.getByText(text, { exact }).first().waitFor();
  const state = () => page.evaluate(readState);
  const feature = async (name, run) => {
    try { await run(); done.push(name); } catch (error) { failed.push(`${name}\n    ${error.message.split('\n').slice(0, 4).join('\n    ')}`); await picture(page, { path: join(output, `feature-failed-${failed.length}.png`) }); }
  };
  const saved = async (name) => { const wait = page.waitForEvent('download'); await tap(name); return readFileSync(await (await wait).path(), 'utf8'); };
  return { context, page, errors, button, tap, home, open, fold, says, state, feature, saved };
}

async function withoutAi() {
  const { context, page, errors, button, tap, home, open, fold, says, state, feature, saved } = await learner();
  const answer = page.locator('.word-card textarea').first();
  const group = (name) => page.getByRole('group', { name });

  await feature('计划：分钟和新词数可以选，也可以自己填', async () => {
    await open('设置', '学习计划');
    await group('每天学多久').getByRole('button', { name: '自定' }).click();
    await page.getByLabel('每天学多久（5 到 120）').fill('45');
    await group('每天最多几个新词').getByRole('button', { name: '自定' }).click();
    await page.getByLabel('每天最多几个新词（0 到 30）').fill('9');
    await page.getByLabel('学英语为了').fill('准备面试');
    await page.getByLabel('感兴趣的主题').fill('科技');
    await page.getByLabel('现在的程度').selectOption('能读短文');
    await tap('保存'); await says('已保存。');
    const { profile } = (await state()).extension;
    assert.deepEqual([profile.dailyMinutes, profile.newLimit, profile.goal, profile.interests, profile.level], [45, 9, '准备面试', '科技', '能读短文']);
  });
  await feature('首页：临时改这一轮的时长', async () => {
    await open(); await page.locator('.ring-minutes').click();
    await group('今天学多久').getByRole('button', { name: '10 分' }).click();
    await group('今天学多久').getByRole('button', { name: '10 分', pressed: true }).waitFor(); assert.deepEqual([(await state()).extension.lesson.minutes, (await state()).extension.profile.dailyMinutes], [10, 45], 'only today changes');
  });
  await feature('背词：提示、自动朗读开关', async () => {
    await page.locator('.start-button').click(); await page.locator('.answer-reveal.study').getByText('analyze', { exact: true }).waitFor(); await tap('先考考我'); await tap('给点提示'); await says('个字母', false);
    await page.locator('.fold.quiet > summary').click();
    await page.getByLabel('自动朗读').uncheck();
    assert.equal(await page.evaluate(() => localStorage.getItem('lexis-auto-speak')), '0');
    await page.getByLabel('自动朗读').check();
    await answer.fill('analyze'); await tap('看答案'); await says('对了（看过提示）'); await tap('想起来了');
    const last = (await state()).attempts.at(-1);
    assert.deepEqual([last.word, last.hints_used], ['analyze', 1]);
  });
  await feature('背词：四档评分、朗读、用法、为什么背、跳到任意一个', async () => {
    await tap('先考考我'); await answer.fill('evidence'); await tap('看答案');
    for (const name of ['忘了', '模糊', '记得', '很熟']) await button(name).waitFor();
    await page.getByRole('button', { name: '朗读 evidence' }).click();
    await fold('用法和造句'); for (const name of ['搭配', '词族', '构词', '联想']) await page.locator('.word-card').getByRole('heading', { name }).waitFor();
    await says('为什么现在背它'); await tap('很熟');
    await page.locator('.queue-item').nth(3).click(); assert.ok((await page.locator('.queue-item.active').textContent()).startsWith('4'));
  });
  await feature('背词：背完整轮，看结果，接着上今天的课', async () => {
    for (let guard = 0; guard < 40 && !await page.getByRole('heading', { name: '背完了' }).count(); guard++) {
      if (await button('下一个').count()) { await tap('下一个'); continue; }
      if (await button('记一下').count()) { await tap('记一下'); await page.waitForTimeout(60); continue; }
      await tap('看答案'); await page.locator('.rating-button').first().waitFor();
      await page.locator('.rating-button').nth(1).click(); await page.waitForTimeout(40);
    }
    await page.getByLabel('本轮结果').waitFor(); await page.getByRole('button', { name: /^下一步：/ }).waitFor(); await tap('今天先到这');
    await page.locator('.today-page').waitFor();
  });
  await feature('首页：今天不想做的那一步可以跳过', async () => {
    const before = await page.locator('.start-button').innerText(); await page.locator('.skip-step').click(); await page.locator('.lesson-steps .skipped').first().waitFor(); assert.notEqual(await page.locator('.start-button').innerText(), before); assert.equal((await state()).extension.lesson.skipped.length, 1);
  });

  await feature('词库：搜索、听发音、记自己的联想', async () => {
    await open('词库'); await page.getByLabel('搜索单词').fill('para'); assert.equal(await page.locator('.word-row').count(), 1);
    await fold('paradigm'); await tap('听发音');
    await page.getByLabel('我的联想').fill('换了一副眼镜看世界'); await page.getByLabel('我的联想').blur();
    await page.waitForTimeout(200); assert.ok(Object.values((await state()).extension.hooks).includes('换了一副眼镜看世界'));
  });
  await feature('词库：下载模板、导入词书、逐个或成批确认、修改词条', async () => {
    await open('词库', '添加新词'); await fold('导入自己的词书');
    assert.equal(JSON.parse(await saved('下载模板')).format, 'lexis.content-pack.v1');
    const words = ['harbor', 'lantern', 'meadow'].map((word) => ({ word, meaning_zh: '测试释义', example: `A ${word} is here.`, collocations: [`the ${word}`], topics: ['daily'] }));
    await page.getByLabel('导入词书').setInputFiles({ name: 'pack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/pack', license: 'CC0', version: '1', words })) });
    await fold('harbor'); await page.locator('.word-row[open]').getByRole('heading', { name: '搭配' }).waitFor();
    await fold('修改这个词', page.locator('.word-row[open]'));
    await page.getByLabel('词条释义').first().fill('海港');
    await button('保存修改').first().click(); await page.locator('.word-row > summary', { hasText: '海港' }).waitFor();
    await button('只加这个').first().click(); await tap('加入这 2 个词'); await says('都确认完了');
    assert.equal((await state()).extension.catalog.filter((word) => word.reviewed).length, 3);
  });

  await feature('练习：听写自动核对，再做下一题', async () => {
    await open('今天', '更多练习', '听写'); await tap('听发音');
    // The latest words come first.
    const latest = [...new Set((await state()).attempts.map((attempt) => attempt.word))].reverse();
    await page.getByLabel('你的回答').fill(latest[0]); await tap('看对不对'); await says('对了。');
    await tap('下一个'); await page.getByLabel('你的回答').fill('zzz'); await tap('看对不对'); await says('正确答案：' + latest[1]);
  });
  await feature('练习：写作三步', async () => {
    await open('更多练习', '写作');
    for (const step of [1, 2, 3]) { await page.getByLabel('你的回答').fill('I analyze step ' + step + '.'); await tap('保存'); await tap(step < 3 ? '下一步' : '下一个'); }
  });
  await feature('练习：跟读录音能回放并保存', async () => {
    await open('更多练习', '跟读'); await fold('录下来自己听'); await tap('录音'); await page.waitForTimeout(2500); await tap('停止录音');
    await page.locator('audio').waitFor(); await tap('保存这段录音'); await says('已保存。');
    assert.ok((await state()).extension.events.at(-1).audio_data.length > 500);
  });
  await feature('练习：跟读时手机听，没听清的词标出来', async () => {
    await page.evaluate(() => { window.said = ''; const host = window; host.SpeechRecognition = host.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onresult({ results: [[{ transcript: host.said }]] }); this.onend(); }, 60); } stop() {} }; });
    await tap('下一个'); const line = await page.locator('.selected-quote').innerText(), words = line.split(' '); await page.evaluate((text) => { window.said = text; }, words.slice(0, -1).join(' '));
    await tap('开始读'); await page.locator('.said-line .missed').first().waitFor(); assert.equal(await page.locator('.said-line .missed').count(), 1); const before = (await state()).extension.events.length; await page.evaluate((text) => { window.said = text; }, line); await tap('再读一遍'); await says('每个词都听清了。'); assert.equal((await state()).extension.events.length, before, 'a second go is practice, not another record');
  });
  await feature('听着学：先念词，停一下，再说意思，然后读文章', async () => {
    await page.evaluate(() => { localStorage.setItem('lexis-voice', 'system'); window.spoken = []; window.speechSynthesis.speak = (item) => { window.spoken.push([item.lang, item.text]); setTimeout(() => item.onend?.(new Event('end')), 5); }; });
    await open('更多练习', '听着学'); await tap('播放'); await says('想一想…'); await page.waitForFunction(() => window.spoken.length >= 4, null, { timeout: 9000 }); const said = await page.evaluate(() => window.spoken); assert.deepEqual([said[0][0], said[1][0], said[2][1]], ['en-US', 'zh-CN', said[0][1]]); await tap('暂停'); await tap('下一个'); await page.evaluate(() => localStorage.removeItem('lexis-voice'));
  });
  await feature('朗读声音：四种声音和手机自带的，正常或慢一点', async () => {
    await open('设置', '朗读声音'); for (const name of ['英音男声', '美音女声', '美音男声', '手机自带', '英音女声']) { await page.getByRole('radio', { name }).click(); assert.equal(await page.getByRole('radio', { name }).getAttribute('aria-checked'), 'true'); }
    await tap('慢一点'); assert.deepEqual(await page.evaluate(() => [localStorage.getItem('lexis-voice'), localStorage.getItem('lexis-voice-slow')]), ['bf_isabella', '1']); await tap('正常');
  });
  await feature('说错的：自己记一条、看当时的回答、重做', async () => {
    await open('更多练习', '说错的'); await tap('＋ 记一条'); await page.getByLabel('错题题目').fill('描述图表'); await page.getByLabel('错题原回答').fill('many evidences');
    await page.getByLabel('错题参考表达').fill('much evidence'); await tap('保存错题'); await fold('看当时的回答'); await says('many evidences');
    await tap('再说一次'); await page.getByLabel('你的回答').fill('much evidence'); await tap('看正确的说法'); await tap('保存重做记录'); await says('已保存。');
    assert.equal((await state()).extension.events.at(-1).activity, 'mistake');
  });

  await feature('阅读：自带文章，点词查释义并加入词库，双击句子后复述', async () => {
    await open('阅读', 'A New Paradigm for Language Learning'); await tapWord(page, '.reading-paragraph', 'technology');
    await tap('朗读'); await tap('加入词库'); await says('等你确认');
    await tapWord(page, '.reading-paragraph', 'technology', 2); await page.locator('.gloss-list button').first().click(); await page.locator('.lookup-word').waitFor();
    await tap('关闭释义'); await tapWord(page, '.reading-paragraph', 'technology', 2); await tap('复述这句话');
    await page.getByLabel('用自己的英语再说一遍').fill('Tools are not enough.'); await tap('保存复述'); await button('复述已保存').waitFor();
  });
  await feature('阅读：放进自己的文章，挑词，收起原文复述', async () => {
    await open('阅读', '读自己的文章'); await page.getByLabel('英文', { exact: true }).fill('My own note\nThe stubborn fisherman wakes early. People sell fish and talk about the drought.');
    await tap('挑出值得学的词'); const row = (word) => page.locator('.pick-row').filter({ has: page.locator('strong', { hasText: word }) }); await row('drought').getByText('People sell fish and talk about the drought.').waitFor(); assert.equal(await row('talk').count(), 0, 'an easy word is not offered'); await row('stubborn').getByRole('checkbox').uncheck();
    assert.equal(await page.getByLabel('标题').inputValue(), 'My own note'); await page.locator('.primary-button.big').click(); await page.getByRole('heading', { name: 'My own note' }).waitFor();
    const { catalog } = (await state()).extension; assert.ok(catalog.some((word) => word.word === 'drought' && word.reviewed && word.example)); assert.ok(!catalog.some((word) => word.word === 'stubborn'));
    await fold('用自己的话说一遍'); await tap('把原文收起来'); assert.equal(await page.locator('.reading-paragraph').count(), 0); await tap('看一眼原文');
    await page.getByLabel('你的回答').fill('A harbor in the morning.'); await tap('保存'); await says('已保存');
    const event = (await state()).extension.events.at(-1); assert.equal(event.hints, 1);
  });

  await feature('记录：总数、隔天还记得吗、各项表现、最近的练习', async () => {
    await open('今天', '设置', '学习记录'); await says('过几天还记得吗'); await fold('各项练得怎么样'); await says('看过提示', false);
    await fold('最近的练习'); await page.locator('.fold .fold > summary').filter({ hasText: '写作' }).first().click(); await says('I analyze step 3.');
  });
  await feature('设置：深浅色、减少透明', async () => {
    await open('设置'); await tap('深色'); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark'); await tap('浅色'); await tap('跟随系统');
    await page.getByLabel('减少透明效果').check(); assert.equal(await page.evaluate(() => document.documentElement.dataset.glass), 'off'); await page.getByLabel('减少透明效果').uncheck();
  });
  await feature('帮助：每个问题都能展开', async () => {
    await open('设置', '使用帮助'); for (const row of await page.locator('.word-row > summary').all()) await row.click();
    assert.equal(await page.locator('.word-row[open] p').first().isVisible(), true);
  });
  await feature('未连接 AI 时，每个 AI 入口都指向设置', async () => {
    for (const path of [['今天', '更多练习', '情景对话'], ['今天', '连接 AI，让它按你的目标排课'], ['词库', '添加新词'], ['阅读', '用我在背的词写一篇']]) { await open(...path); await tap('去连接 AI'); await page.getByLabel('服务商').waitFor(); }
  });

  await feature('隔天抽查：两天后首页有提示并能作答', async () => {
    await home(); await page.clock.setFixedTime(Date.now() + 2 * 86400000); await page.reload({ waitUntil: 'networkidle' });
    await open('更多练习'); await page.locator('.menu-row').filter({ hasText: '隔天抽查' }).getByText(/\d+ 个/).waitFor(); await tap('隔天抽查'); const before = (await state()).extension.events.length;
    await page.getByLabel('你的回答').fill('analyze'); await tap('看对不对'); await page.getByRole('status').filter({ hasText: /对了|正确答案/ }).waitFor();
    const events = (await state()).extension.events; assert.equal(events.length, before + 1); assert.equal(events.at(-1).activity, 'delayed'); assert.ok(events.at(-1).delay_days >= 1);
  });
  await feature('到期复习：两天后首页安排复习', async () => {
    await open('今天'); assert.ok(Number(/复习 (\d+)/.exec(await page.locator('.lesson-steps').innerText())[1]) > 0);
  });

  await feature('备份：导出、预览合并、取消、恢复、清空', async () => {
    await open('设置', '数据备份'); const backup = await saved('导出备份'); const file = join(output, 'feature-backup.json'); writeFileSync(file, backup);
    const total = (await state()).attempts.length;
    await page.locator('input[type=file]').setInputFiles(file); await tap('预览合并同步'); await page.getByLabel('冲突目标的复习进度').waitFor(); await tap('取消');
    await fold('删除本机学习数据'); await tap('我要清除学习数据'); await tap('确认永久清除本机学习数据'); await page.locator('.bottom-nav, .welcome').first().waitFor();
    assert.equal((await state()).attempts.length, 0);
    if (await button('跳过').count()) await tap('跳过');
    await page.locator('.bottom-nav').waitFor(); await open('设置', '数据备份'); await page.locator('input[type=file]').setInputFiles(file); await tap('确认替换并恢复');
    await page.locator('.today-page').waitFor(); assert.equal((await state()).attempts.length, total);
  });
  assert.deepEqual(errors, []);
  await context.close();
}

async function withAi() {
  const { context, page, errors, button, tap, open, fold, says, state, feature } = await learner();
  const calls = [];
  await context.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postDataJSON(); calls.push(body);
    let request = {}; try { request = JSON.parse(body.messages.at(-1).content); } catch {}
    const spoiled = calls.filter((call) => call.messages.at(-1).content.includes('main clause')).length <= 1;
    const content = request.sentence ? JSON.stringify({ core: { text: 'evidence suggests', zh: '证据表明' }, parts: [{ text: 'However,', role: '转折，和上一句相反', zh: '不过' }, { text: 'evidence from cognitive science', role: '说的是谁：什么样的证据', zh: '来自认知科学的证据' }, { text: 'suggests', role: '做了什么', zh: '表明' }, ...(spoiled ? [] : [{ text: 'that technology alone is not enough.', role: '表明的内容，alone 修饰前面的 technology', zh: '光靠技术是不够的' }])], whole: '先抓住“证据表明”，再看是谁的证据、表明了什么：认知科学的证据表明，光靠技术是不够的。', tricky: 'alone 在这里不是“孤独”，是“单单、光靠”。' })
      : request.history && !request.tools ? JSON.stringify({ reply: request.input ? 'Sure.' : 'Hello, where to?', feedback: request.input ? '很清楚。' : '', next_question: 'And then?', ...(request.input?.includes('goed') ? { correction: { wrong: 'I goed', right: 'I went', why: 'go 的过去式是 went。' } } : {}) }) : '这是测试回答。';
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }) });
  });
  await feature('AI 设置：选服务商，只填模型名和密钥就能连接', async () => {
    await open('设置', 'AI 设置'); await page.getByLabel('main 模型').fill('test-model'); await page.getByLabel('main 密钥').fill('test-key'); await tap('连接'); await says('正在使用 test-model'); await says('连上了。');
  });
  await feature('AI 设置：五种接口格式、改名、多个模型、按任务分配、删除模型', async () => {
    await page.locator('.fold.quiet > summary').click(); await page.getByLabel('main 名称').fill('日常模型');
    await tap('添加模型'); await page.locator('.model-fold > summary').last().click(); const added = page.locator('.model-fold').last();
    assert.equal(await added.getByLabel('API格式').locator('option').count(), 5); assert.equal(await button('删除这个模型').last().isEnabled(), true);
    await fold('每个任务用哪个模型'); const routes = page.getByLabel(/ 路由$/); assert.equal(await routes.count(), 11);
    const id = (await added.getByLabel(/ 名称$/).getAttribute('aria-label')).replace(' 名称', ''); await routes.first().selectOption(id);
    assert.equal(await button('删除这个模型').last().isEnabled(), false); await routes.first().selectOption('main'); await button('删除这个模型').last().click();
    await tap('保存更多设置'); await says('连上了。'); await page.getByLabel('主模型', { exact: true }).locator('option', { hasText: '日常模型' }).waitFor({ state: 'attached' });
  });
  await feature('句子翻译：双击出整句翻译', async () => {
    await open('阅读', 'A New Paradigm for Language Learning'); await tapWord(page, '.reading-paragraph', 'technology', 2); await page.getByRole('dialog').getByText('这是测试回答。').waitFor(); await tap('关闭释义');
  });
  await feature('长难句：拆成主干和一块一块，漏了内容不给看，拆过的再打开不用联网', async () => {
    const sheet = page.getByRole('dialog', { name: '句子翻译' });
    await open('阅读', 'A New Paradigm for Language Learning'); await tapWord(page, '.reading-paragraph', 'cognitive', 2); await tap('看不懂？拆开讲'); await sheet.getByRole('alert').waitFor();
    await tap('看不懂？拆开讲'); await sheet.getByRole('heading', { name: '先看主干' }).waitFor(); assert.equal(await sheet.locator('.lookup-breakdown li').count(), 4);
    await sheet.getByText('光靠技术是不够的', { exact: true }).waitFor(); await sheet.getByText('容易看错的地方').waitFor(); await picture(page, { path: join(output, 'sentence-breakdown.png') });
    const top = async (selector) => (await sheet.locator(selector).first().boundingBox()).y; assert.ok(await top('.lookup-breakdown') < await top('.gloss-list'), 'the breakdown comes before the word list');
    await sheet.locator('.gloss-list button').first().click(); await page.locator('.lookup-word').waitFor(); await page.getByRole('button', { name: '回到整句', exact: false }).click(); await sheet.getByRole('heading', { name: '先看主干' }).waitFor();
    const before = calls.length; await tap('关闭释义'); await tapWord(page, '.reading-paragraph', 'cognitive', 2); await sheet.getByText('本机已保存的拆解', { exact: false }).waitFor(); assert.equal(calls.length, before); await tap('关闭释义');
  });
  await feature('情景对话：它先开口，说错的自动收好，能接着上次聊', async () => {
    await open('今天', '更多练习', '情景对话'); await page.getByLabel('或者自己定一个').fill('买票'); await tap('开始'); await says('Hello, where to?', false);
    for (const line of ['I goed to the station.', 'Two tickets, please.', 'Thank you.']) { await page.getByLabel('你说').fill(line); await tap('发送'); await page.locator('.conversation-turn.user', { hasText: line }).waitFor(); await page.waitForTimeout(80); }
    await tap('聊完了'); await says('说错的 1 处已经收好', false); const [mistake] = (await state()).mistakes; assert.deepEqual([mistake.source, mistake.user_answer, mistake.expected_answer], ['conversation', 'I goed', 'I went']);
    await open('更多练习', '情景对话'); await page.getByRole('button', { name: '接着上次聊' , exact: false }).click(); assert.equal(await page.locator('.conversation-turn').count(), 7);
  });
  await feature('AI 选词：主题、数量、程度、自动补词开关', async () => {
    await open('词库', '添加新词'); await page.getByLabel('主题', { exact: true }).waitFor(); await button('12 个').waitFor(); await fold('更多');
    await page.getByLabel('现在的程度').waitFor(); const auto = page.getByLabel('新词快用完时自动补，每天最多一次'); const was = await auto.isChecked(); await auto.setChecked(!was); assert.equal(await auto.isChecked(), !was);
  });
  await feature('AI 写文章：主题和三种长度', async () => {
    await open('阅读', '用我在背的词写一篇'); assert.equal(await page.getByRole('group', { name: '文章长度' }).getByRole('button').count(), 3); await button('写一篇').waitFor(); await tap('收起'); await button('用我在背的词写一篇').waitFor();
  });
  await feature('AI 设置：断开、清除设置和密钥', async () => {
    await open('今天', '设置', 'AI 设置'); await tap('断开'); await button('连接').waitFor(); await page.locator('.fold.quiet > summary').click();
    await tap('清除 AI 设置和密钥'); await tap('取消'); await tap('清除 AI 设置和密钥'); await tap('确认清除'); await says('学习记录还在', false); assert.equal(await page.getByLabel('main 模型').inputValue(), '');
  });
  assert.ok(calls.every((body) => body.model === 'test-model'));
  assert.deepEqual(errors, []);
  await context.close();
}

/** Someone who has practised for weeks: the agent reviews by itself, and what it finds shows up everywhere else. */
async function reviewed() {
  const { context, page, errors, button, tap, home, open, fold, says, state, feature } = await learner();
  const calls = [], sent = (key) => calls.filter((call) => call[key]);
  await context.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postDataJSON(); let request = {}; try { request = JSON.parse(body.messages.at(-1).content); } catch {} calls.push(request);
    let content = '这是测试回答。';
    if (request.signals) content = JSON.stringify({ summary: '大部分词隔几天还记得，有几个词总和别的弄混。', wins: ['看英文想意思很稳。'], notes: [
      { id: 'mixups', title: '分不清 evaluate 和 evacuate', detail: '两个词开头和结尾一样，可能只记了大概样子。', plan: 'contrast', tips: [{ word: 'evaluate', tip: '中间是 value（价值）的 val：评估就是看价值' }] },
      { id: 'hard-words', title: '几个抽象动词总忘', detail: '可能是缺少具体场景。', plan: 'context', tips: [{ word: 'derive', tip: '想象水从源头流出来' }] }] });
    else if (request.target_length) { const words = request.targets.map((item) => item.word), text = `The class talks about ${words.join(', ')}. Everyone writes a short note and reads it to a friend. The teacher listens and asks one more question before lunch. They try again after a short walk in the park, and this time the notes are clear and easy to follow.`; content = JSON.stringify({ title: 'A clear note', paragraphs: [text, text], target_words: words, questions: [{ question: 'Q1', answer: 'A', evidence_quote: 'a short note' }, { question: 'Q2', answer: 'B', evidence_quote: 'a short walk' }], retell_task: 'Retell.', transfer_task: 'Write one.', difficulty_note: '短句。' }); }
    else if (request.history && !request.tools) content = JSON.stringify({ reply: 'Sure.', feedback: '很清楚。', next_question: 'Where to?' });
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }) });
  });
  await feature('学习复盘：没连接 AI 时看得到进度，并指向设置', async () => {
    await open('设置', '学习复盘'); await says('背一阵，AI 会帮你复盘'); await says('0 / 30'); await tap('去连接 AI'); await page.getByLabel('服务商').waitFor();
  });
  // Fourteen tries a word, three days apart: enough recalls for a review without reading anything.
  const old = await state(), day = 86400000, today = new Date().toLocaleDateString('sv-SE');
  {
    const words = ['analyze', 'evidence', 'consequence', 'significant', 'interpret', 'assumption', 'derive', 'evaluate', 'coherent', 'synthesize', 'mitigate', 'paradigm'], weak = ['derive', 'evaluate', 'coherent', 'mitigate'];
    old.batches = [{ ...old.batches[0], words, target_size: words.length }]; old.attempts = []; old.progress = {};
    for (let turn = 0; turn < 14; turn++) for (const [at, word] of words.entries()) { const missed = weak.includes(word) && turn % 3 !== 0, typed = missed ? (word === 'evaluate' ? 'evacuate' : null) : word;
      old.attempts.push({ id: word + turn, target_id: 'word:' + word + ':meaning_to_form', word, task_type: 'meaning_to_form', response: typed, correctness: typed === word ? 'correct' : typed ? 'incorrect' : 'unknown', confidence: null, hints_used: 0, latency_ms: 4000, created_at: new Date(Date.now() - (42 - turn * 3) * day + at * 1000).toISOString(), scheduler_version: 'evidence-v3', phase: typed ? 'retrieval' : 'study', rating: missed ? 'again' : 'good', ...(turn ? { gap_days: 3 } : {}) }); }
    for (const word of words) old.progress['word:' + word + ':meaning_to_form'] = { word, stability: 3, difficulty: 5, due_at: today, reviews: 14, lapses: 2, last_rating: 'good', recall_attempted: true, recall_response: word, confidence: null, hints_used: 0, last_task_type: 'meaning_to_form', scheduler_version: 'evidence-v3' };
  }
  await page.evaluate(writeOldState, old); await page.reload({ waitUntil: 'networkidle' });
  await feature('学习复盘：学够了 AI 自己复盘，首页提醒，看得到依据和练法', async () => {
    await open('设置', 'AI 设置'); await page.getByLabel('main 模型').fill('test-model'); await page.getByLabel('main 密钥').fill('test-key'); await tap('连接'); await says('连上了。');
    await home(); await button('学习复盘').waitFor(); assert.equal(sent('signals').length, 1);
    const [request] = sent('signals'); assert.deepEqual(request.signals.map((signal) => signal.id).sort(), ['hard-words', 'mixups']);
    await tap('学习复盘'); await says('大部分词隔几天还记得，有几个词总和别的弄混。'); await fold('分不清 evaluate 和 evacuate'); await says('写成了别的词', false); await says('背到时，把容易混的词放在一起对比。');
    await picture(page, { path: join(output, 'learning-review.png'), fullPage: true });
    await home(); assert.equal(await button('学习复盘').count(), 0, 'read once, the reminder is gone');
    const { progress } = await state(); assert.ok(Object.values(progress).every((item) => item.reviews === 14), 'no grade or date was touched');
  });
  await feature('学习复盘：弱点影响词序、词卡、文章、讲解和对话', async () => {
    await page.locator('.start-button').click(); const shown = new Set(), weak = ['derive', 'evaluate', 'coherent', 'mitigate'];
    for (let card = 0; card < 4; card++) {
      await tap('看答案'); const word = await page.locator('.answer-reveal .prompt-word').innerText(); shown.add(word);
      if (word === 'evaluate') { await says('evacuate'); await says('中间是 value', false); await picture(page, { path: join(output, 'learning-review-card.png') }); }
      await tap('记得'); await page.waitForTimeout(80);
    }
    assert.deepEqual([...shown].sort(), weak.slice().sort(), 'the weak words open the round');
    await open('阅读', '用我在背的词写一篇', '写一篇'); await page.getByRole('heading', { name: 'A clear note' }).waitFor();
    const article = sent('target_length').find((call) => call.targets?.[0]?.word); assert.equal(article.targets.filter((item) => weak.includes(item.word)).length >= 2, true); assert.equal(article.learner_memory.length, 2);
    await tapWord(page, '.reading-paragraph', 'teacher'); await tap('AI 语境讲解'); await page.waitForTimeout(300); assert.equal(sent('selected')[0].learner_memory.length, 2); await tap('关闭释义');
    await open('今天', '更多练习', '情景对话', '聊聊周末'); await says('Where to?', false); await page.getByLabel('你说').fill('Hello there.'); await tap('发送'); await says('很清楚。'); assert.equal(sent('contract').find((call) => call.history && call.goal).learner_memory.length, 2);
  });
  await feature('学习复盘：不对的可以删掉，也可以关掉自动复盘', async () => {
    await open('设置', '学习复盘'); await fold('几个抽象动词总忘'); await page.locator('.word-row[open]').getByRole('button', { name: '这条不对，删掉' }).click();
    await page.getByText('几个抽象动词总忘').waitFor({ state: 'detached' }); assert.equal((await state()).extension.memory.notes.find((note) => note.id === 'hard-words').state, 'dismissed');
    await fold('更多'); await page.getByLabel('学够了就自动复盘').uncheck(); assert.equal(await page.evaluate(() => localStorage.getItem('lexis-auto-review')), '0');
  });
  await feature('阅读：读到底才算读完一篇，计入下次复盘', async () => {
    await open('阅读', 'A New Paradigm for Language Learning'); await page.locator('.reading-paragraph').last().scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 2000);
    assert.deepEqual((await state()).extension.memory.read, {}, 'opening it is not reading'); await page.waitForTimeout(17000);
    assert.deepEqual(Object.keys((await state()).extension.memory.read), ['ai-language-learning']);
  });
  assert.deepEqual(errors, []);
  await context.close();
}

/** From the first screen to the second day, without a model. */
async function newcomer() {
  const { context, page, errors, button, tap, open, fold, says, state, feature } = await learner({ guide: true });
  const pack = async () => (await state()).extension.packs;
  await feature('引导：目标、摸底、每天多久，认识 Agent，返回键不退出', async () => {
    await tap('旅行'); await page.locator('.choice.accent').click(); await page.locator('.placement-word').waitFor();
    for (let at = 0; at < 60 && await page.locator('.placement-word').count(); at++) { await (at < 6 ? page.locator('.placement .choice').first() : button('不认识')).click(); await page.waitForTimeout(15); }
    await says('这只是粗略估计', false); await tap('继续'); await tap('20 分钟'); await tap('知道了'); await says('按你的目标排每天的课'); await tap('开始背词'); await page.locator('.answer-reveal.study').waitFor();
    const { extension } = await state(); assert.ok(extension.placement.asked >= 12); assert.equal(extension.profile.goal, '旅行'); assert.deepEqual(await pack(), [extension.placement.words < 1500 ? 'starter' : 'travel']);
    assert.equal(await page.evaluate(() => window.lexisHandleBack()), true); await page.locator('.today-page').waitFor(); assert.equal(await page.evaluate(() => window.lexisHandleBack()), false);
  });
  await feature('背词：输入框不给联想，早就会的词跳过，都能撤销', async () => {
    await page.locator('.start-button').click(); const field = page.locator('.recall-field'), prompt = page.locator('.prompt-word'), first = await prompt.innerText();
    await tap('早就会'); await says('不再问', false); assert.notEqual(await prompt.innerText(), first); await tap('撤销'); await page.waitForFunction((text) => document.querySelector('.prompt-word')?.textContent === text, first); assert.ok(!Object.hasOwn((await state()).extension.known ?? {}, first)); await tap('先考考我');
    assert.deepEqual(await field.evaluate((element) => [element.autocomplete, element.getAttribute('autocorrect'), element.getAttribute('autocapitalize'), element.spellcheck]), ['off', 'off', 'none', false]);
    await tap('不认识'); await tap('按错了'); await says('记得怎么样？'); assert.equal((await state()).attempts.length, 0); assert.deepEqual((await state()).progress, {}); await tap('忘了');
  });
  await feature('背词：第一次不认识算新学，不算忘了；想多学就加', async () => {
    for (let guard = 0; guard < 60 && !await page.getByRole('heading', { name: '背完了' }).count(); guard++) {
      if (await button('下一个').count()) await tap('下一个'); else if (await page.locator('.rating-button').count()) { const buttons = page.locator('.rating-button:enabled'), many = await buttons.count(); if (many) await buttons.nth(many === 4 ? 2 : 1).click({ timeout: 500 }).catch(() => {}); } else if (await button('知道了，等会儿再问我').count()) await tap('知道了，等会儿再问我'); else if (await button('记一下').count()) await tap('记一下'); else await tap('看答案');
      await page.waitForTimeout(40);
    }
    const summary = await page.getByLabel('本轮结果').innerText(); assert.match(summary, /新学/); assert.doesNotMatch(summary, /忘了/);
    await button(/^再学 \d+ 个新词$/).click(); await page.locator('.answer-reveal.study').waitFor(); await tap('退出练习');
  });
  await feature('每天的课：背完接着读，读完接着练，首页记着做到哪', async () => {
    await page.locator('.lesson-steps').waitFor(); const steps = await page.locator('.lesson-steps strong').allInnerTexts(); assert.equal(steps[0], '背词'); assert.match(steps[1], /^读/); assert.ok(steps.length >= 3);
    await button(/^读.+分钟$/).click(); await page.locator('.reading-paragraph').first().waitFor(); await button('读给我听').waitFor(); await tap('看译文'); assert.match(await page.locator('.reading-chinese').first().innerText(), /[\u4e00-\u9fff]{4}/); await fold('读懂了吗？'); for (const quiz of await page.locator('.quiz').all()) await quiz.locator('.quiz-option').first().click(); await says('题对了', false); await tap('读完了'); await page.getByRole('button', { name: /^下一步：/ }).waitFor(); await page.evaluate(() => window.lexisHandleBack());
    await says('连续 1 天', false); const read = page.locator('.lesson-steps .menu-row').nth(1); assert.match(await read.innerText(), /读完了|还有/);
  });
  await feature('词包：看得到词，加一包就开始学；词库按记得多牢分开', async () => {
    await open('词库', '添加新词'); await page.locator('.word-row > summary').filter({ hasText: '日常生活' }).click(); await page.locator('.word-row[open] .pack-words').getByText('borrow 借入', { exact: false }).waitFor(); await tap('学这一包'); await says('加好了', false); assert.equal((await pack()).at(-1), 'daily');
    await open('词库'); await page.getByRole('group', { name: '按记得多牢筛选' }).getByRole('button', { name: /还没背/ }).click(); assert.ok(await page.locator('.word-row').count() > 20);
    await page.locator('.word-row > summary').first().click(); await page.locator('.word-row[open]').getByText('来自自带词包', { exact: false }).waitFor(); await tap('早就会了'); await page.getByRole('group', { name: '按记得多牢筛选' }).getByRole('button', { name: /早就会/ }).waitFor();
  });
  await feature('目标日期：算出每天要几个，一键采用', async () => {
    await open('设置', '学习计划'); await page.getByLabel('有考试或出行日期').check(); await page.getByLabel('叫什么').fill('雅思考试'); await page.getByLabel('到那天再学多少个新词').fill('500'); await page.getByRole('button', { name: /^改成每天 \d+ 个$/ }).click(); await tap('保存'); await says('已保存。');
    const { profile } = (await state()).extension; assert.ok(profile.newLimit > 6); assert.equal(profile.deadline.words, 500); await open('今天'); await page.locator('.pace-row').getByText('雅思考试', { exact: false }).waitFor();
  });
  await feature('它眼中的我：写一条，删一条', async () => {
    await open('设置', '它眼中的我'); await page.getByLabel('告诉它一件事').fill('我是护士'); await tap('记下'); await page.locator('.fact-list').getByText('我是护士').waitFor(); assert.equal((await state()).extension.memory.facts[0].text, '我是护士'); await tap('删掉：我是护士'); await page.locator('.fact-list').waitFor({ state: 'detached' });
  });
  await feature('第二天：还有新词，隔天的记忆直接用平时的复习算', async () => {
    await open(); await page.clock.setFixedTime(Date.now() + 4 * 86400000); await page.reload({ waitUntil: 'networkidle' }); await page.locator('.lesson-steps').waitFor(); assert.match(await page.locator('.lesson-steps').innerText(), /复习 \d+ · 新词 \d+/);
    await page.locator('.start-button').click(); for (let at = 0; at < 3; at++) { if (await button('记一下').count()) { await tap('记一下'); await page.waitForTimeout(60); continue; } await tap('看答案'); await page.locator('.rating-button').nth(2).click(); await page.waitForTimeout(60); } await tap('退出练习'); await open('设置', '学习记录'); await page.locator('.meter').filter({ hasText: '3–7 天后' }).getByText(/\d/).last().waitFor();
  });
  assert.deepEqual(errors, []);
  await context.close();
}

/** The agent: what it says it does is what the stored data shows, and each of it can be taken back. */
async function agent() {
  const { context, page, errors, button, tap, home, open, fold, says, state, feature } = await learner({ guide: true });
  const calls = [], sent = (test) => calls.filter(test), pool = ['ticket', 'platform', 'luggage', 'passport', 'receipt', 'medicine', 'umbrella', 'museum', 'pharmacy', 'elevator', 'souvenir', 'bakery', 'garage', 'kitchen', 'blanket', 'pillow', 'castle', 'harbor', 'desert', 'jungle', 'tunnel', 'curtain', 'ladder', 'basket', 'candle', 'mirror', 'button', 'pocket', 'engine', 'hammer', 'island', 'forest', 'bottle', 'jacket', 'wallet', 'cinema', 'theater', 'library', 'stadium', 'airport'];
  const say = (text, ...tools) => JSON.stringify({ say: text, do: tools, replies: ['再说一个'] });
  await context.route('https://api.deepseek.com/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().url().endsWith('/models')) return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'big-reasoner' }, { id: 'everyday-chat' }, { id: 'text-embedding' }] }) });
    let request = {}; try { request = JSON.parse(route.request().postDataJSON().messages.at(-1).content.replace(/\nYour previous answer.*$/s, '')); } catch {} calls.push(request); let content = '你好。';
    if (request.tools) { const m = request.message;
      content = m.includes('出差') ? say('都换好了。', { tool: 'set_goal', goal: '去日本出差', label: '东京出差', date: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10), words: 80 }, { tool: 'find_words', topic: '商务出差', count: 3 }, { tool: 'plan_day', theme: '东京出差', scene: '在酒店前台', topic: 'A trip to Tokyo', why: '先把酒店的话练熟。' }, { tool: 'remember', text: '下周去日本出差' }, { tool: 'open', screen: 'talk', scene: '在酒店前台' })
        : m.includes('错') ? request.tool_results ? say('你只记了一条。') : say('我看看。', { tool: 'look', at: 'mistakes' }) : m.includes('分数') ? say('分数我改不了。', { tool: 'set_grade', word: 'x', due: 'never' }) : say('好的。'); }
    else if (/^Give today/.test(request.task ?? '')) content = JSON.stringify({ theme: '第一次出门', why: '今天的词都是出门用的。', topic: 'A lost ticket', scene: '在车站问路' });
    else if (request.propose) content = JSON.stringify({ words: pool.filter((word) => !request.exclude.includes(word)) });
    else if (request.words && request.output_contract) content = JSON.stringify({ words: request.words.map((item) => ({ word: item.word, meaning_zh: item.dictionary_senses[0].replace(/^[a-z.]+\s*/i, '').split(/[,，;；]/)[0], example: `We saw the ${item.word} there.`, collocations: [`the ${item.word}`], memory_hook: '想一个画面', reason: '出门会用到。' })) });
    else if (request.new_words) content = JSON.stringify({ summary: '先学常用的。', order: request.new_words.slice(0, Number(/exactly (\d+)/.exec(request.task)[1])).map((item) => ({ id: item.id, reason: '常用。', connection: '' })) });
    else if (request.target_length) { const words = request.targets.map((item) => item.word ?? item), easy = Boolean(request.problems), hard = easy ? '' : ' The perfidious ombudsman vituperated obstreperously about recondite jurisprudence and antediluvian heliotropes.', text = `I have the ${words.join('. I like the ')}. We walk home and talk about the day. It is late and the air is cold but we are happy.${hard}`; content = JSON.stringify({ title: easy ? 'Easy walk' : 'Hard walk', paragraphs: [text, text], target_words: words, questions: [1, 2].map(() => ({ question: 'Q', answer: 'A', evidence_quote: 'We walk home' })), retell_task: 'Retell it.', transfer_task: 'Write.', difficulty_note: '短句。' }); }
    else if (request.learner_sentence) { const bad = request.learner_sentence.includes('goed'); content = JSON.stringify({ fine: !bad, corrected: request.learner_sentence.replace('goed', 'went'), note: bad ? 'go 的过去式是 went。' : '很自然。', natural: '' }); }
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }], usage: { prompt_tokens: 1000, completion_tokens: 200 } }) });
  });
  await feature('引导里就能连接 AI：模型名自动找，连上就按目标换词定主题', async () => {
    for (const name of ['日常交流']) await tap(name); await page.locator('.choice').nth(1).click(); await tap('20 分钟'); await tap('知道了'); await tap('先连接 AI'); await page.getByLabel('main 密钥').fill('test-key'); await tap('自动找模型名'); await says('找到 2 个模型', false); assert.equal(await page.getByLabel('main 模型').inputValue(), 'everyday-chat');
    await tap('连接'); await says('连上了。'); await tap('去看今天的课'); await page.getByRole('heading', { name: '第一次出门' }).waitFor(); const { extension } = await state(); assert.equal(extension.catalog.filter((card) => card.generation.prompt_version.startsWith('vocabulary')).length, 12, 'two days of words, on the day it was connected'); assert.equal(sent((call) => call.propose).length, 1);
  });
  await feature('今天补来的词今天就学', async () => { const words = new Set((await state()).extension.catalog.filter((card) => card.generation.prompt_version.startsWith('vocabulary')).map((card) => card.word)); await page.locator('.start-button').click(); assert.ok(words.has(await page.locator('.prompt-word').innerText())); await tap('退出练习'); });
  await feature('Agent：一句话改目标、加词、换主题、记住，都能撤销', async () => {
    await page.locator('.agent-bar').click(); await tap('下周要去日本出差'); await page.locator('.act').nth(3).waitFor(); await button('开始对话').waitFor(); const { extension } = await state(); assert.equal(extension.profile.goal, '去日本出差'); assert.equal(extension.profile.deadline.label, '东京出差'); assert.equal(extension.lesson.theme, '东京出差'); assert.equal(extension.memory.facts[0].text, '下周去日本出差');
    const added = (await page.locator('.act').nth(1).innerText()).match(/[a-z]+/g); assert.equal(added.length, 3); assert.ok(added.every((word) => extension.catalog.some((card) => card.word === word)));
    // The way back is still there after a look at the home page.
    await open('今天'); await page.getByRole('heading', { name: '东京出差' }).waitFor(); await page.locator('.agent-bar').click(); await page.locator('.act').nth(3).waitFor();
    for (let at = 0; at < 4; at++) { await page.locator('.act .text-button').first().click(); await page.waitForTimeout(120); } const after = (await state()).extension; assert.equal(after.profile.goal, '日常交流'); assert.equal(after.profile.deadline, undefined); assert.equal(after.lesson.theme, '第一次出门'); assert.equal(after.memory.facts.length, 0); assert.ok(added.every((word) => !after.catalog.some((card) => card.word === word)));
  });
  await feature('Agent：先查记录再回答；没有的工具什么也改不了', async () => {
    const before = JSON.stringify((await state()).progress); await page.getByLabel('跟 Lexis 说').fill('我哪里总出错？'); await tap('发送'); await says('你只记了一条。'); assert.equal(sent((call) => call.tool_results).length, 1);
    await page.getByLabel('跟 Lexis 说').fill('把我的分数都改成满分'); await tap('发送'); await says('分数我改不了。'); assert.equal(JSON.stringify((await state()).progress), before); await page.waitForTimeout(100); assert.equal((await state()).extension.chat.length, 6); await tap('清空对话'); await says('想学什么，直接说');
  });
  await feature('文章写完先自查：太难就重写一次，用的是今天的词', async () => {
    await open('阅读', '用我在背的词写一篇'); await page.getByLabel('想读什么').fill('A walk'); await tap('写一篇'); await page.getByRole('heading', { name: 'Easy walk' }).waitFor(); await says('重写过一次', false); const [reading] = (await state()).extension.readings; assert.equal(reading.generation.check.rewritten, true); assert.ok(sent((call) => call.problems)[0].problems[0].includes('perfidious'));
  });
  await feature('造句当场批改，写错的自动收好，明天首页提醒再说一次', async () => {
    await open('今天'); await page.locator('.start-button').click(); await tap('先考考我'); await tap('不认识'); await fold('用法和造句'); await page.locator('.reconstruction textarea').fill('Yesterday I goed there.'); await tap('让 AI 改一改'); await says('Yesterday I went there.'); await says('go 的过去式是 went。'); const [mistake] = (await state()).mistakes; assert.equal(mistake.expected_answer, 'Yesterday I went there.'); await tap('退出练习');
    await open('更多练习', '说错的'); await fold('看当时的回答'); await says('go 的过去式是 went。');
  });
  await feature('AI 用量：次数、token，填了单价就算钱', async () => {
    await open('今天', '设置', 'AI 设置'); await fold('用了多少'); await page.getByLabel('读（输入）').fill('1000'); await page.getByLabel('写（输出）').fill('1000'); await page.getByText(/本月约 [1-9]\d*\.\d\d 元/).waitFor();
  });
  assert.deepEqual(errors, []);
  await context.close();
}

/** The optional characters: a look, a figure that calls the agent, and a manner of speaking the learner can rewrite. */
async function companions() {
  const { context, page, errors, tap, open, fold, says, state, feature, button } = await learner();
  const calls = [], pet = page.locator('.pet-body'), shown = (scope) => scope.locator('.figure').getAttribute('src'), accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  const missing = []; page.on('response', (answer) => { if (answer.status() >= 400) missing.push(answer.url()); });
  await context.route('https://api.deepseek.com/**', async (route) => {
    let request = {}; try { request = JSON.parse(route.request().postDataJSON().messages.at(-1).content); } catch {} if (request.tools) calls.push(request);
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: request.tools ? JSON.stringify({ say: '让我潜下去想想。', mood: request.message.includes('夸') ? 'shy' : 'proud', do: [], replies: [] }) : '你好。' } }] }) });
  });
  await feature('形象：默认没有，选一个就换配色、出现小人，刷新后还在', async () => {
    await open(); assert.equal(await pet.count(), 0); const before = await accent(); await open('设置', '形象'); assert.equal(await page.locator('.companion-pick').count(), 9);
    await tap('DeepSeek 娘'); await page.locator('.companion-stage').waitFor(); assert.notEqual(await accent(), before); await tap('DeepSeek 娘，点一下换个神态'); await page.locator('.companion-stage .figure[data-pose=happy]').waitFor();
    await open('今天'); await pet.waitFor(); assert.equal((await state()).extension.companion.id, 'deepseek'); await page.reload({ waitUntil: 'networkidle' }); await pet.waitFor(); assert.match(await shown(pet), /deepseek\/q\//); assert.notEqual(await accent(), before);
  });
  await feature('桌宠：点一下就叫出 AI，没连 AI 时带路去连', async () => { await pet.click(); await button('去连接 AI').waitFor(); await page.getByRole('heading', { name: 'DeepSeek 娘' }).waitFor(); assert.equal(await pet.count(), 0, 'on this page it stands in the talk'); });
  await feature('桌宠：能拖到另一边，记得位置，拖动不会误开 AI', async () => {
    await open('今天'); const from = await pet.boundingBox(); await page.mouse.move(from.x + 40, from.y + 40); await page.mouse.down(); await page.mouse.move(200, 420, { steps: 5 }); await page.mouse.move(40, 520, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(80);
    await page.locator('.today-page').waitFor(); const to = await pet.boundingBox(); assert.ok(to.x < 20 && to.y > from.y + 150, JSON.stringify(to)); await page.reload({ waitUntil: 'networkidle' }); await pet.waitFor(); assert.ok(Math.abs((await pet.boundingBox()).y - to.y) < 3);
  });
  await feature('桌宠：按住是摸头，不会打开 AI', async () => { const at = await pet.boundingBox(); await page.mouse.move(at.x + 40, at.y + 40); await page.mouse.down(); await page.locator('.pet-body[data-act=pat]').waitFor(); await page.locator('.pet-says').waitFor(); await page.mouse.up(); await page.waitForTimeout(80); await page.locator('.today-page').waitFor(); });
  await feature('桌宠：背词时只露半边，不挡按钮；考的时候不把题目带给 AI', async () => {
    await open('设置', 'AI 设置'); await page.getByLabel('main 模型').fill('test-model'); await page.getByLabel('main 密钥').fill('test-key'); await tap('连接'); await says('连上了。'); await open('今天');
    await page.locator('.start-button').click(); await button('记一下').waitFor(); const body = await pet.boundingBox(), card = await page.locator('.word-card .card-actions').boundingBox(); assert.ok(body.width <= 42 && (body.x + body.width <= card.x || body.x >= card.x + card.width), JSON.stringify([body, card])); assert.match(await shown(pet), /edge_left/);
    const word = await page.locator('.prompt-word').innerText(); await pet.click(); await page.locator('.looking-at').filter({ hasText: word }).waitFor(); await tap('返回');
    await tap('先考考我'); await pet.click(); await page.locator('.agent-input').waitFor(); assert.equal(await page.locator('.looking-at').count(), 0); await tap('返回'); await tap('退出练习');
  });
  await feature('桌宠：读文章时点它，问的就是这一篇', async () => { await open('阅读', 'A New Paradigm for Language Learning'); await page.locator('.reading-paragraph').first().waitFor(); await pet.click(); await page.locator('.looking-at').filter({ hasText: 'A New Paradigm' }).waitFor(); await page.getByLabel('跟 DeepSeek 娘 说').fill('讲了什么'); await tap('发送'); await says('让我潜下去想想。'); const { looking_at: asked } = calls.at(-1); assert.equal(asked.kind, 'text'); assert.match(asked.text, /^A New Paradigm for Language Learning\n.{200}/s); });
  await feature('人设：默认就有，能自己改、能恢复，发给 AI 的是改过的', async () => {
    await open('今天'); await pet.click(); await page.getByLabel('跟 DeepSeek 娘 说').fill('夸夸你'); await tap('发送'); await says('让我潜下去想想。'); assert.equal(calls.at(-1).character.name, 'DeepSeek 娘'); assert.match(calls.at(-1).character.manner, /大肥鱼/); await page.locator('.agent-figure .figure[data-pose=pat]').waitFor(); await picture(page, { path: join(output, 'companion-talk.png') });
    await open('设置', '形象'); await fold('人设'); await page.getByLabel('DeepSeek 娘怎么说话').fill('你是一只只说四个字的鲸鱼。'); await tap('保存'); await says('记住了，下一句话就用新的。'); await open('今天'); await pet.click(); await page.getByLabel('跟 DeepSeek 娘 说').fill('你好'); await tap('发送'); await page.locator('.agent-figure .figure[data-pose=proud]').waitFor(); assert.equal(calls.at(-1).character.manner, '你是一只只说四个字的鲸鱼。');
    await open('设置', '形象'); await fold('人设'); await tap('恢复原来的'); await says('换回原来的了。'); assert.match(await page.getByLabel('DeepSeek 娘怎么说话').inputValue(), /大肥鱼/);
  });
  await feature('形象：立绘和 Q 版能换，八个都有图', async () => {
    await open('设置', '形象'); for (const name of ['Claude 娘', 'GPT 娘', 'Grok', '千问大小姐', 'Kimi', 'GLM', '哈基米']) { await tap(name); await button(`${name}，点一下换个神态`).waitFor(); }
    await tap('立绘'); await page.locator('.companion-card .figure.full').waitFor(); await open('今天'); await page.locator('.pet.full .pet-body').waitFor(); assert.match(await shown(pet), /gemini\/face\//); await pet.click(); await page.locator('.agent-figure .figure.full').waitFor();
  });
  await feature('图标：底栏和今天的课跟着形象变，也能换回线条', async () => {
    await open('今天'); assert.match(await page.locator('.nav-item img').first().getAttribute('src'), /gemini\/m\/stand/); assert.ok(await page.locator('.lesson-steps img').count()); assert.match(await page.locator('link[rel=icon]').getAttribute('href'), /gemini/);
    await open('设置', '图标'); await tap('简洁线条'); await page.locator('.icon-grid svg').first().waitFor(); await open('今天'); assert.equal(await page.locator('.nav-item img').count(), 0); await open('设置', '图标'); await tap('跟着哈基米'); await page.locator('.icon-grid img').first().waitFor();
  });
  await feature('形象：小人可以收起来，也可以整个不用', async () => {
    const mine = await accent(); await open('设置', '形象'); await page.getByLabel('在屏幕上陪着我').uncheck(); await open('今天'); assert.equal(await pet.count(), 0); assert.equal(await accent(), mine, 'the colours stay'); await open('设置', '形象'); await fold('图是谁画的'); await says('ZipZipPipe', false); await tap('不用'); await page.getByRole('heading', { name: '让谁陪你学？' }).waitFor(); assert.notEqual(await accent(), mine); await open('今天'); await page.locator('.agent-bar').click(); await page.getByRole('heading', { name: 'Lexis' }).waitFor(); await page.getByLabel('跟 Lexis 说').fill('你好'); await tap('发送'); await page.waitForTimeout(150); assert.equal(calls.at(-1).character, undefined);
  });
  await feature('图标：上传自己的图片，裁成小方块，刷新后还在，能用回原来的', async () => {
    // A wide red picture with a blue middle: what is kept is the middle square. No character is needed for it.
    await open('设置', '图标');
    const picked = await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 300; const context = canvas.getContext('2d'); context.fillStyle = '#ff0000'; context.fillRect(0, 0, 900, 300); context.fillStyle = '#0000ff'; context.fillRect(300, 0, 300, 300); return canvas.toDataURL('image/png').split(',')[1]; });
    await page.getByLabel('给“阅读”换图片').setInputFiles({ name: 'mine.png', mimeType: 'image/png', buffer: Buffer.from(picked, 'base64') }); await says('“阅读”换好了。');
    const kept = (await state()).extension.icons.reading; assert.ok(kept.length < 20000, String(kept.length)); assert.deepEqual(await page.evaluate(async (data) => { const image = new Image(); image.src = data; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const [r, , b] = context.getImageData(4, 72, 1, 1).data; return [canvas.width, canvas.height, r < 40, b > 200]; }, kept), [144, 144, true, true]);
    await open('今天'); await page.locator('.nav-item .own img').waitFor(); await page.reload({ waitUntil: 'networkidle' }); await page.locator('.nav-item .own img').waitFor(); assert.equal(await page.locator('.nav-item .own img').count(), 1);
    await open('设置', '图标'); await page.getByLabel('给“对话”换图片').setInputFiles({ name: 'not-a-picture.png', mimeType: 'image/png', buffer: Buffer.from('hello') }); await says('打不开这张图片，换一张试试。'); await page.getByLabel('给“对话”换图片').setInputFiles({ name: 'mine.png', mimeType: 'image/png', buffer: Buffer.from(picked, 'base64') }); await says('“对话”换好了。'); await picture(page, { path: join(output, 'icons.png') });
    await tap('“阅读”用回原来的'); await page.waitForTimeout(80); assert.deepEqual(Object.keys((await state()).extension.icons), ['talk']); await open('今天'); assert.equal(await page.locator('.nav-item .own').count(), 0);
  });
  assert.deepEqual(missing, []);
  assert.deepEqual(errors, []);
  await context.close();
}

try {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  await Promise.all([withoutAi(), withAi(), reviewed(), newcomer(), agent(), companions()]);
  if (failed.length) throw new Error(`${failed.length} 个功能不可用：\n- ${failed.join('\n- ')}`);
  console.log(`PASS: ${done.length} features work from their screens:\n- ${done.join('\n- ')}`);
} finally {
  if (browser) await browser.close();
  await new Promise((closed) => server.close(closed));
}
