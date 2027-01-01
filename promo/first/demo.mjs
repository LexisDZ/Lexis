/** The built app (0.8.0) with a made-up learner in it and a stand-in for the language model, for the pictures of the first film. */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), web = (path) => import(new URL('../../web/tests/' + path, import.meta.url));
export const out = resolve(process.argv[2]);
const { chromium } = createRequire(join(root, 'web/package.json'))('playwright-core');
export const { tapWord } = await web('lookup-gestures.mjs');
const { readState, writeOldState } = await web('page-state.mjs');
mkdirSync(out, { recursive: true });
const build = join(root, 'web/build'), mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
export const server = http.createServer((q, r) => { const n = decodeURIComponent(new URL(q.url, 'http://x').pathname), p = join(build, n === '/' ? 'index.html' : n); if (!existsSync(p)) { r.writeHead(404); r.end(); return; } r.setHeader('Content-Type', mime[extname(p)] ?? 'application/octet-stream'); r.end(readFileSync(p)); });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
export const browser = await chromium.launch({ executablePath: process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });

export const NOW = Date.parse('2026-12-25T19:00:00+08:00');
const DAY = 86400000, at = (days) => new Date(NOW - days * DAY).toISOString(), date = (days) => new Date(NOW - days * DAY).toLocaleDateString('sv-SE');
export const WORDS = ['analyze', 'evidence', 'consequence', 'significant', 'interpret', 'assumption', 'derive', 'evaluate', 'coherent', 'synthesize', 'mitigate', 'paradigm'];
export const ARTICLE = 'Every spring the river town prepares for high water. Engineers evaluate each bridge before the rain begins, because a small crack can grow in a single night. They derive the safe load from old records and from new measurements taken at dawn.\n\nNobody can stop the river, but people can mitigate the damage. They move the market to the hill, they clean the drains, and they teach children which road to take. When the water finally comes, the town is ready.';
const note = (id, title, detail, plan, words, tips, before, extra = {}) => ({ id, title, detail, plan, words, tips, before, state: 'active', created_at: at(20), updated_at: at(.01), model: 'demo', ...extra });
const review = (summary, wins, words, articles, recalls, checks = []) => ({ id: 'r1', created_at: at(.01), model: 'demo', summary, wins, words, articles, recalls, noted: [], checks });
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
const NEW = { reception: ['接待', 'Leave your key at the reception desk.'], corridor: ['走廊', 'Your room is at the end of the corridor.'], luggage: ['行李', 'My luggage did not arrive with the plane.'], passport: ['护照', 'Keep your passport in a safe place.'], receipt: ['收据', 'Could I have a receipt, please?'], departure: ['离开', 'The departure was delayed by an hour.'], elevator: ['电梯', 'Take the elevator to the ninth floor.'], currency: ['货币', 'You can change currency at the airport.'], vacancy: ['空缺', 'The hotel has no vacancy tonight.'], customs: ['海关', 'It took an hour to get through customs.'] };

/** The same question, answered by three of them, and by one of them with other words about her. */
const SAYS = {
  'DeepSeek 娘': { say: '已深度思考 3 秒。\naffect 是动词，“影响”；effect 是名词，“效果”。\n吃得多会 affect 我的肚子；肚子变圆，就是 effect。\n咕噜。', mood: 'proud' },
  'GPT 娘': { say: 'affect，动词，影响。\neffect，名词，效果。\n不代表总是这样：effect 偶尔也当动词，意思是“促成”。\n以上，不代表我在操心你。', mood: 'calm' },
  Grok: { say: '又搞混？我查过了，属实：\naffect 是动词，“影响”；effect 是名词，“效果”。\nThe meme affected me. The effect: no sleep.\n不许截图。', mood: 'teasing' },
  cat: { say: '……喵。\n这不代表，我是猫。', mood: 'shy' },
  changed: { say: '哼，才不是特意教你的。\naffect 是动词，effect 是名词。\n……记得还挺快嘛。\n哼，这可不是在夸你。', mood: 'teasing' },
};

/** What a sensible model would say to what the film asks of it. */
export function model(q) {
  if (q.sentence) return BREAKDOWN;
  // One of the characters answers: a trait at most, and the English is right. What the learner wrote about her goes before her name.
  if (q.tools && q.character && !/出差/.test(q.message ?? '')) return { do: [], replies: ['考我一下', '再来两个例句'], ...(/傲娇/.test(q.character.manner) ? SAYS.changed : /一只猫。$/.test(q.character.manner) ? SAYS.cat : SAYS[q.character.name] ?? SAYS['DeepSeek 娘']) };
  if (q.tools) return { ...(q.character ? { mood: 'happy' } : {}), say: { 千问大小姐: '无妨，本小姐这就去办。今天起，按出差来排。', 哈基米: '遵旨喵！出差要用的词，臣这就去备。' }[q.character?.name] ?? '好，今天开始就按去日本出差来排。', do: [{ tool: 'set_goal', goal: '去日本出差', label: '东京出差', date: '2026-12-31', words: 30 }, { tool: 'find_words', topic: '出差住宿', count: 5 }, { tool: 'plan_day', theme: '到东京的第一晚', scene: '在酒店前台办入住', topic: 'A late hotel check-in', why: '你快要出差了，今天先练从机场到酒店会用到的词。' }, { tool: 'remember', text: '下周去日本出差' }], replies: ['先背新词', '每天只有 15 分钟'] };
  if (/^Give today/.test(q.task ?? '')) return { theme: '看懂一篇论文的开头', why: '今天的词，论文第一页都会见到。', topic: 'how a paper begins', scene: '跟同学讲你读到的论文' };
  if (/^Open a spoken/.test(q.task ?? '')) return { reply: 'Good evening, and welcome to the Sakura Hotel.', feedback: '', next_question: 'Do you have a reservation?' };
  if (/^Continue a goal/.test(q.task ?? '')) return { reply: 'Thank you. I have found your booking.', feedback: 'book 的过去式是 booked。', next_question: 'May I see your passport?', correction: { wrong: 'I have book a room', right: 'I have booked a room', why: 'have 后面用 booked。' } };
  if (q.learner_sentence) return { fine: false, corrected: q.learner_sentence.replace('evaluate the damage of', 'evaluate the damage from').replace('They needs', 'They need'), note: 'they 后面用 need，不加 s。', natural: '' };
  if (q.propose) return { words: [...Object.keys(NEW), 'umbrella', 'souvenir', 'blanket', 'towel', 'pillow', 'shuttle', 'platform', 'reservation'].filter((w) => !q.exclude.includes(w)).slice(0, q.propose) };
  if (q.words && q.output_contract) return { words: q.words.map(({ word, dictionary_senses: s }) => ({ word, meaning_zh: NEW[word]?.[0] ?? s[0].replace(/^[a-z.]+\s*/i, '').split(/[,，;；]/)[0], example: NEW[word]?.[1] ?? `Where is the ${word}?`, collocations: [`the ${word}`], memory_hook: '想象到酒店的第一分钟。', reason: '出差住宿常用。' })) };
  if (q.new_words) { const n = Number(/exactly (\d+)/.exec(q.task)[1]); return { summary: '先学论文里马上会见到的。', order: q.new_words.slice(0, n).map((w) => ({ id: w.id, reason: '论文开头常见。', connection: '' })) }; }
  if (q.target_length || q.problems) return { title: 'The Wrong Key', paragraphs: ['Mei reached the hotel at eleven, tired and hungry. The man at the reception desk smiled and gave her a key. Her room was at the end of a long corridor.', 'The key did not turn. She tried again, and somebody inside laughed. "Wrong floor!" a voice called. Mei looked at the number once more. It said 206, not 209.', 'She walked back to the elevator with her luggage. The man was already waiting there with the right key and a cup of tea. "It happens every night," he said. "I should write more clearly."'], target_words: q.targets.map((t) => t.word ?? t), questions: [{ question: 'Why did the key not turn?', answer: 'It was the wrong floor.', wrong: ['It was broken.', 'She was too tired.'], evidence_quote: 'Wrong floor!' }, { question: 'What did the man bring?', answer: 'The right key and tea.', wrong: ['A new suitcase.', 'Her breakfast.'], evidence_quote: 'the right key and a cup of tea' }], retell_task: 'Retell it.', transfer_task: 'Write about a hotel.', difficulty_note: '短句。' };
  if (q.signals) return { summary: '大部分词隔几天还记得。', wins: [], notes: [] };
  return '一个连贯的学习系统应当分析学习者的表现，弄清错误，并编出新的练习，帮助他们把词汇用到读、写、说、听中。';
}

/** A page with the learner's records in it. `missed` lets one word be forgotten three times lately, for the agent to speak of. */
export async function open({ memory, height = 844, first = 'evaluate', words = WORDS, readings = true, dueIn = 0, missed = false, ai = true, reply = model, scheme = 'dark', later = 0, minutes = 20 } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height }, deviceScaleFactor: 3, colorScheme: scheme, reducedMotion: 'reduce', hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  const page = await context.newPage(); page.setDefaultTimeout(9000); const nap = (ms) => page.waitForTimeout(ms); page.on('pageerror', (e) => console.error('page:', e.message));
  await page.clock.install({ time: new Date(NOW + later * DAY) });
  // A phone shows Noto for Chinese; this computer would fall back to another family.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const style = document.createElement('style'); style.textContent = 'html,body,button,input,textarea,select{font-family:"Noto Sans SC",sans-serif!important}:root{--serif:"Noto Serif SC",serif!important}*{caret-color:transparent!important}::-webkit-scrollbar{display:none}'; document.head.append(style); }));
  await context.route('https://api.deepseek.com/**', async (route) => { let q = {}; try { q = JSON.parse(route.request().postDataJSON().messages.at(-1).content); } catch {} const answer = await reply(q); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: typeof answer === 'string' ? answer : JSON.stringify(answer) } }] }) }); });
  const tap = async (name, exact = true) => { await page.getByRole('button', { name, exact }).first().tap(); await nap(120); };
  await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' }); await tap('跳过'); await page.locator('.bottom-nav').waitFor(); await nap(300);
  const state = await page.evaluate(readState), late = date(6 - dueIn * 2), today = date(-dueIn);
  state.batches = [{ ...state.batches[0], words, target_size: words.length }];
  state.attempts = words.map((word, i) => ({ id: 'a' + i, target_id: `word:${word}:meaning_to_form`, word, task_type: 'meaning_to_form', response: word, correctness: 'correct', confidence: null, hints_used: 0, latency_ms: 4000, created_at: at(word === first ? 9 : 4), scheduler_version: 'evidence-v3', phase: 'retrieval', rating: 'good' }));
  if (missed) for (const [i, days] of [7, 4, 1].entries()) state.attempts.push({ id: 'm' + i, target_id: 'word:evaluate:meaning_to_form', word: 'evaluate', task_type: 'meaning_to_form', response: 'evacuate', correctness: 'incorrect', confidence: null, hints_used: 0, latency_ms: 9000, created_at: at(days), scheduler_version: 'evidence-v3', phase: 'retrieval', rating: 'again', gap_days: 3 });
  state.progress = Object.fromEntries(words.map((word) => [`word:${word}:meaning_to_form`, { word, stability: 3, difficulty: 5, due_at: word === first ? late : today, reviews: 3, lapses: 1, last_rating: 'good', recall_attempted: true, recall_response: word, confidence: null, hints_used: 0, last_task_type: 'meaning_to_form', scheduler_version: 'evidence-v3' }]));
  state.extension = { version: 1, profile: { goal: '看懂英文论文', level: '能读短文', interests: '科技', dailyMinutes: minutes, newLimit: 6, researchConsent: false }, catalog: [], events: [], hooks: {}, ...(memory ? { memory } : {}),
    readings: !readings ? [] : [{ id: 'demo', title: 'The Town Before the Flood', text: ARTICLE, source_url: 'urn:lexis:reading:demo', license: 'demo', version: 'reading-json-v1', created_at: at(.02), generation: { model_id: 'main', model: 'demo', prompt_version: 'reading-json-v1', topic: '科技', targets: ['evaluate', 'derive', 'mitigate'], questions: [{ question: 'Q', answer: 'A', evidence_quote: 'clean the drains' }, { question: 'Q', answer: 'A', evidence_quote: 'high water' }], retell_task: 'r', transfer_task: 't', difficulty_note: 'd' } }] };
  await page.evaluate(writeOldState, state); await page.reload({ waitUntil: 'networkidle' }); await page.locator('.start-button').waitFor(); await nap(400);
  const back = async () => { await page.evaluate(() => window.lexisHandleBack()); await nap(220); };
  const connect = async () => { await tap('设置'); await tap('AI 设置'); await page.getByLabel('main 模型').fill('deepseek-chat'); await page.getByLabel('main 密钥').fill('demo'); await tap('连接'); await page.getByText('连上了').first().waitFor(); await back(); await back(); await page.locator('.start-button').waitFor(); await nap(1200); };
  if (ai) await connect();
  const shot = async (name, target) => { await nap(260); await (target ? (typeof target === 'string' ? page.locator(target).first() : target) : page).screenshot({ path: join(out, name + '.png'), omitBackground: true }); };
  /** Everything but the wanted piece gets out of the way, so that it can be laid over the film. */
  const clear = () => page.addStyleTag({ content: 'html,body,.app-shell,.app-shell::before,.app-shell::after{background:transparent!important}body::before,body::after{display:none!important}.word-card,.panel,.menu-group,.fold,.reader-card,.conversation-turn{box-shadow:none!important}' });
  return { page, tap, shot, clear, back, nap, connect, context };
}
