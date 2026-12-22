/** The built app with two made-up learners in it, for the scripts that photograph and film its screens. usage: node <script> <out> [light|dark] [jobs] */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const out = resolve(process.argv[2]);
const require = createRequire(join(root, 'web/package.json')), { chromium } = require('playwright-core');
export const { tapWord } = await import(new URL('../web/tests/lookup-gestures.mjs', import.meta.url));
mkdirSync(out, { recursive: true });
const build = join(root, 'web/build'), mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
export const server = http.createServer((q, r) => { const n = decodeURIComponent(new URL(q.url, 'http://x').pathname), p = join(build, n === '/' ? 'index.html' : n); if (!existsSync(p)) { r.writeHead(404); r.end(); return; } r.setHeader('Content-Type', mime[extname(p)] ?? 'application/octet-stream'); r.end(readFileSync(p)); });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
export const browser = await chromium.launch({ executablePath: process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });

const now = Date.now(), DAY = 86400000, at = (days) => new Date(now - days * DAY).toISOString(), date = (days) => new Date(now - days * DAY).toLocaleDateString('sv-SE');
const WORDS = ['analyze', 'evidence', 'consequence', 'significant', 'interpret', 'assumption', 'derive', 'evaluate', 'coherent', 'synthesize', 'mitigate', 'paradigm'];
export const ARTICLE = 'Every spring the river town prepares for high water. Engineers evaluate each bridge before the rain begins, because a small crack can grow in a single night. They derive the safe load from old records and from new measurements taken at dawn.\n\nNobody can stop the river, but people can mitigate the damage. They move the market to the hill, they clean the drains, and they teach children which road to take. When the water finally comes, the town is ready.';
const note = (id, title, detail, plan, words, tips, before, extra = {}) => ({ id, title, detail, plan, words, tips, before, state: 'active', created_at: at(20), updated_at: at(0.01), model: 'demo', ...extra });
const review = (summary, wins, words, articles, recalls, checks = []) => ({ id: 'r1', created_at: at(0.01), model: 'demo', summary, wins, words, articles, recalls, noted: [], checks });
const better = note('spelling:double', '双写字母容易漏', '', 'spell', ['accommodate'], {}, { tries: 40, missed: 6 }, { state: 'better' });
const check = { id: 'spelling:double', title: '双写字母容易漏', plan: 'spell', before: { tries: 40, missed: 6 }, since: { tries: 38, missed: 1 }, outcome: 'better' };
export const MEMORY = {
  a: { read: {}, notes: [
    note('mixups', '分不清 evaluate 和 evacuate', '两个词开头和结尾一样，可能只记了大概样子。', 'contrast', ['evaluate'], { evaluate: '中间是 value 的 val：评估就是看价值' }, { tries: 14, missed: 9 }, { pairs: [{ word: 'evaluate', other: 'evacuate', meaning_zh: '疏散；撤离', kind: 'spelling' }] }),
    note('hard-words', '几个抽象动词总忘', '可能是缺少具体场景，光记中文抓不住。', 'context', ['derive', 'mitigate'], { derive: '想象水从源头流出来' }, { tries: 24, missed: 15 }), better],
    reviews: [review('大部分词隔几天还记得。有几个词总和别的弄混，接下来重点分清它们。', ['漏写双字母的毛病好多了。'], 32, 2, { tries: 96, missed: 18 }, [check])] },
  b: { read: {}, notes: [
    note('kind:abstract', '-tion 结尾的名词总想不起来', '看得懂，写的时候想不起结尾。', 'context', ['assumption'], { assumption: '先想动词 assume，再加结尾' }, { tries: 30, missed: 17 }),
    note('listening', '听得出来，写不对', '元音听起来接近时容易写错。', 'listen', ['coherent', 'paradigm'], {}, { tries: 12, missed: 7 })],
    reviews: [review('看中文写英文很稳。听写和抽象名词是接下来的重点。', ['易混词基本分清了。'], 41, 3, { tries: 120, missed: 26 })] },
};
const BREAKDOWN = { core: { text: 'system should analyze performance, interpret mistakes, and synthesize tasks', zh: '系统应该分析表现、弄清错误，并编出练习' }, parts: [
  { text: 'A coherent learning system', role: '说的是谁', zh: '一个连贯的学习系统' }, { text: 'should analyze learner performance,', role: '要做的第一件事', zh: '应该分析学习者的表现' }, { text: 'interpret mistakes,', role: '第二件事，和 analyze 并列', zh: '弄清错误的原因' },
  { text: 'and synthesize new tasks', role: '第三件事', zh: '并编出新的练习' }, { text: 'that help learners transfer vocabulary', role: '补充说明前面的 tasks', zh: '这些练习能帮学习者把词汇用出去' }, { text: 'into reading, writing, speaking, and listening.', role: '用到哪里去', zh: '用到读、写、说、听中' }],
  whole: '主干是“系统应该做三件事”。第三件事里的练习，后面又补了一句：能帮人把词汇用出去。', tricky: 'that 指的是 tasks，不是 mistakes。' };

export async function open({ memory, theme = process.argv[3] ?? 'dark', height = 844, first = 'evaluate', words = WORDS, motion = 'reduce', reply, readings = true, dueIn = 0 } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height }, deviceScaleFactor: 3, colorScheme: theme, reducedMotion: motion });
  const page = await context.newPage(); page.setDefaultTimeout(9000);
  // A phone shows Noto for Chinese; this computer would fall back to another family.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const style = document.createElement('style'); style.textContent = 'html,body,button,input,textarea,select{font-family:"Noto Sans SC",sans-serif!important}:root{--serif:"Noto Serif SC",serif!important}*{caret-color:transparent!important}::-webkit-scrollbar{display:none}'; document.head.append(style); }));
  await context.route('https://api.deepseek.com/**', async (route) => { let q = {}; try { q = JSON.parse(route.request().postDataJSON().messages.at(-1).content); } catch {} const own = await reply?.(q); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: own ? JSON.stringify(own) : q.sentence ? JSON.stringify(BREAKDOWN) : '一个连贯的学习系统应当分析学习者的表现，弄清错误，并编出新的练习，帮助他们把词汇用到读、写、说、听中。' } }] }) }); });
  await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '跳过', exact: true }).click(); await page.locator('.bottom-nav').waitFor();
  await page.evaluate(({ words, memory: memo, article, today, late, day, first, readings }) => new Promise((done, fail) => { const request = indexedDB.open('lexis-offline-v1', 2); request.onerror = () => fail(request.error); request.onsuccess = () => { const db = request.result, tx = db.transaction('learning', 'readwrite'), records = tx.objectStore('learning'), get = records.get('state');
    get.onsuccess = () => { const v = get.result; v.batches = [{ ...v.batches[0], words, target_size: words.length }]; v.attempts = words.map((word, i) => ({ id: 'a' + i, target_id: 'word:' + word + ':meaning_to_form', word, task_type: 'meaning_to_form', response: word, correctness: 'correct', confidence: null, hints_used: 0, latency_ms: 4000, created_at: new Date(Date.now() - (word === first ? 9 : 4) * day).toISOString(), scheduler_version: 'evidence-v3', phase: 'retrieval', rating: 'good' })); v.progress = {};
      for (const word of words) v.progress['word:' + word + ':meaning_to_form'] = { word, stability: 3, difficulty: 5, due_at: word === first ? late : today, reviews: 3, lapses: 1, last_rating: 'good', recall_attempted: true, recall_response: word, confidence: null, hints_used: 0, last_task_type: 'meaning_to_form', scheduler_version: 'evidence-v3' };
      v.extension = { version: 1, profile: { goal: '看懂英文论文', level: '能读短文', interests: '科技', dailyMinutes: 20, newLimit: 6, researchConsent: false }, catalog: [], events: [], hooks: {}, ...(memo ? { memory: memo } : {}),
        readings: !readings ? [] : [{ id: 'demo', title: 'The Town Before the Flood', text: article, source_url: 'urn:lexis:reading:demo', license: 'demo', version: 'reading-json-v1', created_at: new Date().toISOString(), generation: { model_id: 'main', model: 'demo', prompt_version: 'reading-json-v1', topic: '科技', targets: ['evaluate', 'derive', 'mitigate'], questions: [{ question: 'Q', answer: 'A', evidence_quote: 'clean the drains' }, { question: 'Q', answer: 'A', evidence_quote: 'high water' }], retell_task: 'r', transfer_task: 't', difficulty_note: 'd' } }] };
      records.put(v, 'state'); }; tx.oncomplete = () => { db.close(); done(); }; tx.onabort = () => fail(tx.error); }; }), { words, memory, article: ARTICLE, today: date(-dueIn), late: date(6 - dueIn * 2), day: DAY, first, readings });
  const tap = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const shot = async (name, target) => { await page.waitForTimeout(260); await (target ? page.locator(target).first() : page).screenshot({ path: join(out, name + '.png'), omitBackground: true }); };
  const clear = () => page.addStyleTag({ content: 'html,body,.app-shell,.app-shell::before,.app-shell::after{background:transparent!important}body::before,body::after{display:none!important}.word-card,.panel,.menu-group,.fold,.reader-card{box-shadow:none!important}' });
  /** Saving the plan rebuilds the waiting round, so the home page shows the demo records without a reload. */
  const refresh = async () => { await tap('设置'); await tap('学习计划'); await tap('保存'); await page.getByText('已保存。').waitFor(); await tap('返回'); await tap('返回'); await page.locator('.start-button').waitFor(); };
  const connect = async (model = 'demo') => { await tap('设置'); await tap('AI 设置'); await page.getByLabel('main 模型').fill(model); await page.getByLabel('main 密钥').fill('demo'); await tap('连接'); await page.getByText('连上了，可以用了。').waitFor(); await tap('返回'); await tap('返回'); };
  return { page, tap, shot, clear, refresh, connect, context };
}
