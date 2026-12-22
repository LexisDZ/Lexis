/** Films the app being used: every frame is the built app, 30 to the second, with its own animations moved on by hand so that none is lost.
 * usage: node promo/record.mjs <out> light [words,pick,read,review,why,api]
 * Writes <out>/<name>/00000.jpg ... and <out>/<name>.json with every touch: frame, place on the app's screen, kind. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARTICLE, MEMORY, browser, open, out, server } from './demo.mjs';

const HEIGHT = 774, MS = 1000 / 30;
async function recorder(name, options) {
  const app = await open({ height: HEIGHT, motion: 'no-preference', ...options }), { page } = app, dir = join(out, name), touches = []; let count = 0;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const begin = () => page.evaluate(() => {
    const seen = new Map(), film = window.film = { slide: null };
    const hold = () => { for (const a of document.getAnimations()) if (a.timeline === document.timeline && !seen.has(a) && a.playState === 'running') { a.pause(); a.currentTime = 0; seen.set(a, 0); } };
    const watch = () => { hold(); requestAnimationFrame(watch); }; watch();
    window.scrollBy = (o) => { const top = typeof o === 'object' ? o.top : arguments[1]; film.slide = { from: scrollY, by: top, t: 0, long: 380 }; };
    film.scroll = (by, long = 700) => { film.slide = { from: scrollY, by, t: 0, long }; };
    film.step = (ms) => {
      hold();
      // The film shows the Android app; only there is the key kept, and it says so in these words.
      for (const node of document.querySelectorAll('.model-settings small')) for (const text of node.childNodes) if (text.data?.includes('浏览器只在当前页面记住密钥')) text.data = '密钥加密存在手机里，备份不会带上它。';
      for (const [a, t] of seen) { if (a.playState === 'idle') { seen.delete(a); continue; } const end = Number(a.effect?.getComputedTiming().endTime ?? 0), next = t + ms; if (next >= end) { seen.delete(a); try { a.finish(); } catch { a.cancel(); } } else { a.currentTime = next; seen.set(a, next); } }
      const s = film.slide; if (s) { s.t += ms; const x = Math.min(1, s.t / s.long), e = x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; window.scrollTo(0, s.from + s.by * e); if (x >= 1) film.slide = null; }
    };
  });
  const frames = async (n) => { for (let i = 0; i < n; i++) { await page.evaluate((ms) => new Promise((done) => { window.film.step(ms); requestAnimationFrame(() => requestAnimationFrame(done)); }), MS); await page.screenshot({ path: join(dir, `${String(count++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95, animations: 'allow', caret: 'initial' }); } };
  const settle = (ms = 140) => page.waitForTimeout(ms);
  /** Presses at a point: down, two frames held, up. */
  const press = async (x, y, kind = 'tap') => { touches.push({ frame: count, x: x / 390, y: y / HEIGHT, kind }); await page.mouse.move(x, y); await page.mouse.down(); await frames(2); await page.mouse.up(); await settle(); };
  const tap = async (target, dx = .5) => { const box = await (typeof target === 'string' ? page.getByRole('button', { name: target, exact: true }).first() : target).boundingBox(); await press(box.x + box.width * dx, box.y + box.height / 2); };
  const word = async (text) => { const p = await page.evaluate((text) => { for (const e of document.querySelectorAll('.reading-paragraph')) { const at = e.firstChild.data.indexOf(text); if (at < 0) continue; const r = document.createRange(); r.setStart(e.firstChild, at); r.setEnd(e.firstChild, at + text.length); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } }, text); await press(...p, 'word'); await settle(420); };
  const type = async (field, text, each = 2) => { for (let i = 1; i <= text.length; i++) { await field.fill(text.slice(0, i)); touches.push({ frame: count, kind: 'key' }); await frames(each); } };
  /** Lets the stand-in AI answer after so many frames. */
  const done = async () => { writeFileSync(join(out, `${name}.json`), JSON.stringify({ frames: count, touches })); await app.context.close(); console.log(name, count, 'frames', touches.filter((t) => t.kind !== 'key').map((t) => t.frame).join(' ')); };
  return { ...app, begin, frames, settle, tap, press, word, type, done, mark: (kind) => touches.push({ frame: count, kind }) };
}
const gate = () => { let open_; const wait = new Promise((d) => { open_ = d; }); return { wait, open: () => open_() }; };

const jobs = {
  /** One word, from the home page to the date it will be asked again. */
  async words() {
    const r = await recorder('words', {}), { page } = r;
    await r.connect(); await r.refresh(); await r.begin(); await r.frames(16);
    await r.tap(page.locator('.start-button')); await page.locator('.word-card textarea').waitFor(); await r.frames(26);
    const field = page.locator('.word-card textarea'); await r.tap(field, .3); await r.frames(6); await r.type(field, 'evaluate', 3); await r.frames(8);
    await r.tap('看答案'); await page.locator('.rating-grid').waitFor(); await r.frames(40);
    await r.tap(page.locator('.rating-button').nth(2)); await r.settle(300); await r.mark('saved'); await r.frames(60); await r.done();
  },
  /** Say what for, and six words are in the next round. */
  async pick() {
    const first = gate(), second = gate(), wanted = ['neural', 'gradient', 'dataset', 'baseline', 'sparse', 'inference', 'kernel', 'variance', 'optimize', 'robust', 'metric', 'layer', 'convergence', 'entropy', 'hypothesis', 'threshold', 'correlation', 'empirical', 'parameter', 'accuracy'];
    const r = await recorder('pick', { reply: async (q) => {
      if (q.propose) { await first.wait; return { words: wanted }; }
      if (q.words && q.output_contract) { await second.wait; return { words: q.words.map(({ word, dictionary_senses: senses }) => ({ word, meaning_zh: senses[0], example: `The paper reports ${word} in every experiment.`, collocations: [`the ${word}`], memory_hook: '想象论文里的一张图。', reason: '读论文常见。' })) }; }
    } }), { page } = r;
    await r.connect(); await page.getByRole('button', { name: '词库', exact: true }).click(); await r.settle(500); await r.begin(); await r.frames(14);
    await r.tap(page.getByRole('button', { name: '添加新词' }).first()); await page.locator('.ai-vocabulary').waitFor(); await r.frames(22);
    const topic = page.getByLabel('主题', { exact: true }); await r.tap(topic, .6); await topic.fill(''); await r.frames(4); await r.type(topic, '机器学习论文', 4); await page.evaluate(() => document.activeElement.blur()); await r.frames(8);
    await r.tap('选词'); await r.frames(22); first.open(); await r.settle(700); await r.mark('writing'); await r.frames(18); second.open(); await page.getByText('已加入', { exact: false }).first().waitFor(); await r.settle(300); await r.mark('added'); await r.frames(66); await r.done();
  },
  /** An article written now, and one touch on a word that is not known. */
  async read() {
    const ready = gate(), paragraphs = ARTICLE.split('\n\n');
    const r = await recorder('read', { readings: false, words: ['analyze', 'evidence', 'consequence', 'significant', 'interpret', 'assumption', 'coherent', 'synthesize', 'paradigm', 'evaluate', 'derive', 'mitigate'], reply: async (q) => { if (q.target_length) { await ready.wait; return { title: 'The Town Before the Flood', paragraphs, target_words: q.targets.map((t) => t.word), questions: [{ question: 'What do they do to the drains?', answer: 'They clean them.', evidence_quote: 'they clean the drains' }, { question: 'What does the town prepare for?', answer: 'High water.', evidence_quote: 'prepares for high water' }], retell_task: 'Retell the story.', transfer_task: 'Write about your town.', difficulty_note: '短句为主。' }; } } }), { page } = r;
    await r.connect(); await page.getByRole('button', { name: '阅读', exact: true }).click(); await r.settle(500); await r.begin(); await r.frames(14);
    await r.tap('用我在背的词写一篇'); await r.frames(14);
    const topic = page.getByLabel('想读什么'); await r.tap(topic, .6); await topic.fill(''); await r.frames(4); await r.type(topic, '河边的小镇', 4); await page.evaluate(() => document.activeElement.blur()); await r.frames(6);
    await r.tap('写一篇'); await r.frames(30); ready.open(); await page.locator('.reading-paragraph').first().waitFor(); await r.settle(300); await r.mark('article'); await r.frames(34);
    await r.word('mitigate'); await page.locator('.lookup-word').waitFor(); await r.mark('gloss'); await r.frames(64); await r.done();
  },
  /** The round behind the card: who put this word here, and why. */
  async why() {
    const order = { gradient: ['读机器学习论文绕不开它，先学。', ''], baseline: ['比其他几个更常用，而且每篇论文都会拿它作比较。', '和上一个词常在同一段里出现。'], variance: ['讲实验结果时常用。', '和 baseline 隔开一个词，免得挤在一起。'], inference: ['讲怎么使用模型时常用。', ''], sparse: ['形容数据和结构都用得上。', ''], neural: ['和主题直接相关。', ''] };
    const wanted = ['neural', 'gradient', 'dataset', 'baseline', 'sparse', 'inference', 'kernel', 'variance', 'optimize', 'robust', 'metric', 'layer', 'convergence', 'entropy', 'hypothesis', 'threshold', 'correlation', 'empirical', 'parameter', 'accuracy', 'vector', 'random', 'matrix', 'signal'];
    const example = { baseline: 'Our model beats the baseline on every task.', gradient: 'The gradient points to the steepest slope.' };
    const r = await recorder('why', { dueIn: 9, reply: async (q) => {
      if (q.propose) return { words: wanted };
      if (q.new_words) { const ids = new Map(q.new_words.map((w) => [w.word, w.id])), places = Number(/exactly (\d+) items/.exec(q.task)[1]); const names = [...Object.keys(order).filter((w) => ids.has(w)), ...[...ids.keys()].filter((w) => !order[w])].slice(0, places); return { summary: '先学论文里最常见的，再学讲结果的；容易混的隔开放。', order: names.map((w) => ({ id: ids.get(w), reason: order[w]?.[0] ?? '和主题相关。', connection: order[w]?.[1] ?? '' })) }; }
      if (q.words && q.output_contract) return { words: q.words.map(({ word, dictionary_senses: senses }) => ({ word, meaning_zh: { gradient: '梯度', baseline: '基线' }[word] ?? senses[0], example: example[word] ?? `The paper reports ${word} in every experiment.`, collocations: [`the ${word}`], memory_hook: '想象论文里的一张图。', reason: '读论文常见。' })) };
    } }), { page } = r;
    await r.connect('deepseek-chat'); await page.getByRole('button', { name: '词库', exact: true }).click(); await page.getByRole('button', { name: '添加新词' }).first().click(); await page.getByLabel('主题', { exact: true }).fill('机器学习论文'); await page.getByRole('button', { name: '12 个', exact: true }).click(); await page.getByRole('button', { name: '选词', exact: true }).click(); await page.getByText('已加入', { exact: false }).first().waitFor();
    await page.getByRole('button', { name: '返回', exact: true }).first().click(); await page.getByRole('button', { name: '背词', exact: true }).click(); await page.locator('.start-button').click(); await page.locator('.word-card textarea').waitFor(); await page.waitForTimeout(1200);
    await page.getByRole('button', { name: '不认识', exact: true }).click(); await page.waitForTimeout(300); const next = page.getByRole('button', { name: /知道了|下一个/ }); await next.first().click(); await page.waitForTimeout(300); if (await page.getByRole('button', { name: '下一个', exact: true }).count()) await page.getByRole('button', { name: '下一个', exact: true }).click();
    await page.locator('.word-card textarea').waitFor(); await page.waitForTimeout(400); await r.begin(); await r.frames(14);
    await r.tap('不认识'); await r.frames(24);
    const more = page.locator('.fold.quiet > summary'); await more.evaluate((node) => { const top = node.getBoundingClientRect().top; if (top > 520) window.film.scroll(top - 420, 500); }); await r.frames(17); await r.tap(more); await r.frames(8); await more.evaluate((node) => window.film.scroll(node.getBoundingClientRect().top - 90, 700)); await r.frames(76); await r.done();
  },
  /** Somebody's own model: a name, a key, one touch. */
  async api() {
    const answer = gate(); let calls = 0;
    const r = await recorder('api', { reply: async () => { calls++; await answer.wait; } }), { page } = r;
    await r.begin(); await r.frames(12);
    await r.tap('设置'); await r.settle(200); await r.frames(16); await r.tap(page.getByRole('button', { name: 'AI 设置' }).first()); await page.getByLabel('main 模型').waitFor(); await r.frames(20);
    const model = page.getByLabel('main 模型'), key = page.getByLabel('main 密钥'); await r.tap(model, .5); await r.frames(3); await r.type(model, 'deepseek-chat', 2); await r.frames(4);
    await r.tap(key, .5); await r.frames(3); await r.type(key, 'demo-key-not-a-real-one', 1); await page.evaluate(() => document.activeElement.blur()); await r.frames(6);
    await r.tap('连接'); await r.frames(16); answer.open(); await page.getByText('连上了，可以用了。').waitFor(); await r.settle(200); await r.mark('connected'); await r.frames(60); await r.done(); if (!calls) throw Error('no request was made');
  },
  /** What the review found, what it is based on, and the way out if it is wrong. */
  async review() {
    const r = await recorder('review', { memory: MEMORY.a }), { page } = r;
    await r.connect(); await r.refresh(); await r.begin(); await r.frames(14);
    await r.tap(page.getByRole('button', { name: '学习复盘' }).first()); await page.locator('.word-row').first().waitFor(); await r.frames(30);
    await r.tap(page.locator('.word-row > summary').first()); await r.frames(10); await page.evaluate(() => window.film.scroll(330, 900)); await r.frames(66);
    const drop = await page.getByRole('button', { name: '这条不对，删掉' }).first().boundingBox(); r.mark('drop'); console.log('drop at', JSON.stringify(drop)); await r.frames(50); await r.done();
  },
};
const wanted = process.argv[4]?.split(',');
await Promise.all(Object.entries(jobs).filter(([name]) => !wanted || wanted.includes(name)).map(([name, job]) => job().catch((error) => { console.error(name, error.message.split('\n').slice(0, 6).join('\n')); process.exitCode = 1; })));
await browser.close(); server.close();
