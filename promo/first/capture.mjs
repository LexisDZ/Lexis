/** Takes the app screens of the first film. usage: node promo/first/capture.mjs <out> [jobs] */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEMORY, browser, model, open, out, server, tapWord } from './demo.mjs';

/** Written around the words this learner has met. */
const STORY = { title: 'Rain on the Old Bridge', paragraphs: ['Lin walked home over the old bridge every evening. One night the rain did not stop, and the river began to climb. A man in a yellow coat was standing by the wall with a map in his hands.', '"We cannot stop the water," he said, "but we can mitigate the damage." He asked Lin to call the houses near the river. She had to synthesize ten short messages into one clear warning, and she had only five minutes.', 'By morning the streets were wet, but everyone was safe. The town had found a new paradigm: do not wait for the water, talk to your neighbours first.'], target_words: ['paradigm', 'mitigate', 'synthesize'], questions: [{ question: 'Why did Lin call the houses?', answer: 'The river was rising.', wrong: ['The bridge was closed.', 'She was lost.'], evidence_quote: 'the river began to climb' }, { question: 'How was the town in the morning?', answer: 'Wet but safe.', wrong: ['Empty and dark.', 'Dry and quiet.'], evidence_quote: 'the streets were wet, but everyone was safe' }], retell_task: 'Retell it.', transfer_task: 'Write about rain.', difficulty_note: '短句。' };
const PHONE = 774;        // the phone adds its own status bar
const CAST = [['claude', 'Claude 娘'], ['gpt', 'GPT 娘'], ['grok', 'Grok'], ['qwen', '千问大小姐'], ['kimi', 'Kimi'], ['glm', 'GLM'], ['gemini', '哈基米'], ['deepseek', 'DeepSeek 娘']];
/** By day, on the 26th (the 25th would dress them for Christmas), and ready to change character. */
async function dressed(options) {
  const made = await open({ height: PHONE, scheme: 'light', later: 1, ...options }), { page, tap, nap, back } = made; await page.evaluate(() => { Math.random = () => .9; });
  return { ...made, wear: async (name) => { await tap('设置'); await tap('形象'); await tap(name); await nap(300); await back(); await back(); await page.locator('.pet-says').waitFor(); await nap(500); }, quiet: () => page.clock.runFor(6000) };
}
const jobs = {
  /** The word that was mixed up, ten cards, and the same word again. */
  async cards() {
    const { page, tap, shot, clear, nap } = await open({ height: 1100, ai: false }); await page.locator('.start-button').tap(); await page.locator('.word-card textarea').waitFor(); await clear();
    const card = async (name) => { await nap(60); await page.locator('.word-card').screenshot({ path: join(out, name + '.png'), omitBackground: true }); }, field = page.locator('.word-card textarea');
    for (let i = 0; i <= 8; i++) { await field.fill('evacuate'.slice(0, i)); await card('type-' + i); }
    await tap('看答案'); await page.getByRole('button', { name: '知道了，等会儿再问我' }).waitFor(); await card('wrong'); await tap('知道了，等会儿再问我');
    let n = 0; for (let i = 0; i < 26 && !await page.getByText('再想一次', { exact: true }).count(); i++) {
      const next = []; for (const name of ['记一下', '下一个', '看答案']) if (await page.getByRole('button', { name, exact: true }).count()) next.push(name);
      if (next[0] !== '看答案') { if (!next.length) { console.log('stuck at', (await page.locator('body').innerText()).slice(0, 200)); break; } if (n < 10 && next[0] === '记一下') await card('deck-' + n++); await tap(next[0]); continue; }
      if (n < 10) await card('deck-' + n++); await tap('看答案'); if (await page.locator('.rating-button').count()) await page.locator('.rating-button').last().tap(); await nap(120); }
    console.log('cards in between', n); for (let i = 0; i <= 8; i++) { await field.fill('evaluate'.slice(0, i)); await card('again-' + i); }
    await tap('看答案'); await page.locator('.rating-grid').waitFor(); await card('right');
  },
  /** Say it, and it acts: every line of what it did by itself. */
  async talk() {
    const { page, tap, shot, clear, nap, back } = await open({ height: PHONE, readings: false }); await page.locator('.agent-bar').tap(); await nap(400); const field = page.getByLabel('跟 Lexis 说'), text = '下周要去日本出差';
    for (let i = 0; i <= text.length; i++) { await field.fill(text.slice(0, i)); await shot('phone-chat-' + i); }
    await tap('发送'); await page.locator('.act-list').first().waitFor(); await nap(900); await shot('phone-chat-done');
    const rows = await page.locator('.act').evaluateAll((all) => all.map((node) => { const b = node.getBoundingClientRect(); return [b.x, b.y, b.width, b.height, node.innerText.replace(/\n/g, ' ')]; })), turns = await page.locator('.conversation-turn').evaluateAll((all) => all.map((node) => { const b = node.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })); writeFileSync(join(out, 'talk.json'), JSON.stringify({ rows, turns }));
    await back(); await nap(1200); await shot('phone-trip');
  },
  /** It speaks first. */
  async nudge() { const { shot, page, tap, nap, back } = await open({ height: PHONE, missed: true, memory: MEMORY.a }); await page.locator('.agent-bar').tap(); await page.getByLabel('跟 Lexis 说').fill('下周要去日本出差'); await tap('发送'); await page.locator('.act-list').first().waitFor(); await nap(900); await back(); await nap(1200); await shot('phone-nudge'); await shot('nudge', '.agent-says'); },
  async home() { const { shot } = await open({ height: PHONE }); await shot('phone-home'); },
  /** A lesson from beginning to end, for the row of phones. */
  async lesson() {
    const { page, tap, shot, nap, back } = await open({ height: PHONE, words: ['analyze', 'evidence'], first: 'analyze', dueIn: 0 }); await page.locator('.start-button').tap(); await nap(300);
    for (let i = 0; i < 6 && !await page.getByRole('button', { name: '记一下', exact: true }).count(); i++) { await tap('看答案'); await page.locator('.rating-button').last().tap(); await nap(120); }
    await shot('phone-study'); await tap('记一下'); await tap('先考考我'); await nap(100); await page.locator('.word-card textarea').fill('departure'); await shot('phone-try');
  },
  async read() {
    const { page, tap, shot, nap, back } = await open({ height: PHONE, readings: false, reply: (q) => q.target_length || q.problems ? STORY : model(q) }); await tap('阅读'); await nap(300); await shot('phone-reading'); await tap('用我在背的词写一篇'); await nap(200); await shot('phone-write'); await tap('写一篇'); await page.locator('.reading-paragraph').first().waitFor(); await nap(500); await shot('phone-article');
    await page.getByText('读懂了吗？').tap(); await nap(200); await page.getByText('读懂了吗？').scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 420); await nap(200); await shot('phone-quiz'); await page.getByRole('button', { name: 'The river was rising.' }).tap(); await nap(200); await shot('phone-quiz-right');
  },
  async speak() {
    const { page, tap, shot, nap, back } = await open({ height: PHONE }); await tap('更多练习'); await nap(300); await shot('phone-practice'); await tap('听着学'); await nap(300); await shot('phone-listen'); await back(); await tap('写作'); await nap(400); await page.getByLabel('你的回答').fill('They needs to evaluate the bridge before the flood.'); await tap('保存'); await nap(300); await tap('让 AI 改一改'); await nap(900); await shot('phone-fix'); await back();
    await tap('情景对话'); await nap(400); await shot('phone-scenes'); await tap('入住酒店'); await nap(900); const say = page.getByLabel('你说'); await say.fill('Yes, I have book a room for two nights.'); await tap('发送'); await nap(1100); await shot('phone-talk');
  },
  /** The long sentence on the phone: two taps, then in pieces. */
  async sentence() {
    const { page, tap, shot, nap } = await open({ height: PHONE }); await tap('阅读'); await tap('A New Paradigm for Language Learning'); await nap(300); await page.locator('.reading-paragraph').last().scrollIntoViewIfNeeded(); await nap(400); await shot('phone-read'); await tapWord(page, '.reading-paragraph', 'coherent', 2); await nap(800); await shot('phone-sentence'); await shot('sheet-sentence', '.lookup-sheet');
    await tap('看不懂？拆开讲'); await page.locator('.lookup-breakdown').waitFor(); await nap(500); await shot('phone-breakdown');
  },
  async article() {
    const { page, tap, shot, nap } = await open({ height: 1300 }); await tap('阅读'); await tap('The Town Before the Flood'); await nap(400);
    await tapWord(page, '.reading-paragraph', 'mitigate'); await page.locator('.lookup-word').waitFor(); await nap(600); await shot('gloss', '.lookup-sheet'); await tap('关闭释义');
    await page.addStyleTag({ content: 'html,body,.app-shell,.app-shell::before,.app-shell::after{background:transparent!important}body::before,body::after{display:none!important}.top-bar{display:none!important}.reader-card{box-shadow:none!important}' }); await shot('article-card', '.reader-card');
    const card = await page.locator('.reader-card').first().boundingBox(), marks = await page.locator('.reading-paragraph mark').evaluateAll((all) => all.map((m) => { const b = m.getBoundingClientRect(); return [m.innerText, b.x, b.y, b.width, b.height]; })); writeFileSync(join(out, 'article.json'), JSON.stringify({ size: [card.width, card.height], marks: marks.map(([w, x, y, ...s]) => [w, x - card.x, y - card.y, ...s]) }));
  },
  async words() { const { page, tap, shot, clear, nap } = await open({ height: 1100 }); await tap('词库'); await tap('添加新词'); await nap(300); await page.getByLabel('主题', { exact: true }).fill('机器学习论文'); await page.evaluate(() => document.activeElement.blur()); await clear(); await shot('add-card', '.ai-vocabulary'); },
  /** What the review found, and what a card says because of it. */
  async you() {
    const { page, tap, shot, clear, nap, back } = await open({ memory: MEMORY.a, height: 1300 }); await tap('学习复盘'); await nap(400); await page.locator('.word-row > summary').first().tap(); await clear(); await shot('review-notes', '.menu-group'); await back();
    await page.reload({ waitUntil: 'networkidle' }); await page.locator('.start-button').waitFor(); await nap(300); await page.locator('.start-button').tap(); await page.locator('.word-card textarea').fill('evaluate'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await clear(); await shot('card-you', '.word-card'); await shot('tip-you', '.focus-tip');
  },
  async friend() { const { page, tap, shot, clear } = await open({ memory: MEMORY.b, first: 'assumption', height: 1300, ai: false }); await page.locator('.start-button').tap(); await page.locator('.word-card textarea').fill('assumption'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await clear(); await shot('card-friend', '.word-card'); await shot('tip-friend', '.focus-tip'); },
  async reviews() { for (const [name, memory] of [['a', MEMORY.a], ['b', MEMORY.b]]) { const { tap, shot, page, context } = await open({ memory, height: PHONE }); await tap('学习复盘'); await page.locator('.word-row').first().waitFor(); await shot('phone-review-' + name); await context.close(); } },
  /** The characters: the same home page in the colours of each, one question to three of them, and other words for one. The 25th would dress them for Christmas. */
  async cast() {
    const { page, tap, shot, nap, back } = await open({ height: PHONE, scheme: 'light', later: 1 }); await page.evaluate(() => { Math.random = () => .9; });
    const wear = async (name) => { await tap('设置'); await tap('形象'); await tap(name); await nap(300); await back(); await back(); }, ask = 'affect 和 effect 怎么分？';
    for (const [id, name] of CAST) { await wear(name); await page.locator('.pet-says').waitFor(); await nap(500); await shot('phone-cast-' + id); }
    await tap('设置'); await tap('形象'); await nap(300); await shot('phone-cast-pick'); await back(); await back();
    const talk = async (id, name) => {
      await page.locator('.pet-body').tap(); await nap(500); if (await page.getByRole('button', { name: '清空对话' }).count()) { await tap('清空对话'); await nap(300); } await shot(`phone-cast-${id}-hello`); const field = page.getByLabel(`跟 ${name} 说`);
      for (const i of [6, 12, ask.length]) { await field.fill(ask.slice(0, i)); await shot(`phone-cast-${id}-ask-${i}`); }
      await tap('发送'); await page.locator('.conversation-turn.assistant').waitFor(); await nap(600); await page.evaluate(() => document.activeElement.blur()); await shot(`phone-cast-${id}-answer`); await back();
    };
    for (const [id, name] of [['gpt', 'GPT 娘'], ['grok', 'Grok'], ['deepseek', 'DeepSeek 娘']]) { await wear(name); await talk(id, name); }
    await tap('设置'); await tap('形象'); await page.locator('summary').filter({ hasText: '人设' }).tap(); await nap(200); const note = page.getByLabel('DeepSeek 娘怎么说话'), words = '你是一只傲娇的猫。夸人之前，先哼一声。'; await note.scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 260); await nap(200); await shot('phone-cast-note-old');
    for (let i = 0; i <= words.length; i += 2) { await note.fill(words.slice(0, i)); await shot('phone-cast-note-' + i / 2); } await note.fill(words); await page.evaluate(() => document.activeElement.blur()); await tap('保存'); await nap(300); await shot('phone-cast-note-end'); await back(); await back(); await talk('changed', 'DeepSeek 娘');
  },
  /** What the small figure does by itself and under a finger, each time another one. */
  async pets() {
    const { page, tap, shot, nap, back } = await open({ height: PHONE, scheme: 'light', later: 1 }); await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }); await page.evaluate(() => { Math.random = () => .9; });
    const wear = async (name) => { await tap('设置'); await tap('形象'); await tap(name); await nap(300); await back(); await back(); await page.locator('.pet-says').waitFor(); await page.clock.runFor(6000); }, pose = (name) => page.locator(`.pet .figure[data-pose=${name}]`).waitFor();
    const hand = (kind, x, y) => page.locator('.pet-body').dispatchEvent(kind, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true }), middle = async () => { const b = await page.locator('.pet-body').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await page.evaluate(() => { Element.prototype.setPointerCapture = () => {}; });
    await wear('千问大小姐'); { const [x, y] = await middle(); await hand('pointerdown', x, y); await page.clock.runFor(500); await pose('pat'); await nap(200); await shot('phone-cast-pat'); await hand('pointerup', x, y); await page.clock.runFor(4000); }
    await wear('Grok'); { const [x, y] = await middle(); await hand('pointerdown', x, y); for (let i = 1; i <= 8; i++) await hand('pointermove', x - 60 + (i % 2 ? -50 : 50), y + 60); await hand('pointerup', x - 60, y + 60); await pose('dizzy'); await nap(200); await shot('phone-cast-dizzy'); await page.clock.runFor(4000); }
    await wear('哈基米'); await page.clock.runFor(150000); await pose('sleeping'); await nap(200); await shot('phone-cast-sleep'); await page.locator('h1').first().click(); await nap(200);
    await wear('Kimi'); await page.locator('.start-button').tap(); await page.locator('.pet.peek .figure').waitFor(); await nap(300); await shot('phone-cast-peek');
  },
  /** The third film (../court): what each of them reports, in her own colours. */
  async courtToday() { const { shot, wear } = await dressed({ minutes: 10 }); await wear('DeepSeek 娘'); await shot('phone-court-today'); },
  async courtWords() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('哈基米'); await page.locator('.agent-bar').tap(); await page.getByLabel('跟 哈基米 说').fill('下周要去日本出差'); await tap('发送'); await page.locator('.act-list').first().waitFor(); await nap(900); await page.evaluate(() => window.lexisHandleBack()); await nap(900); await quiet(); await tap('词库'); await nap(400); await page.getByRole('button', { name: /^还没背/ }).tap(); await nap(200); await shot('phone-court-words'); await page.locator('.word-row').filter({ hasText: 'pillow' }).locator('summary').first().tap(); await nap(300); await page.getByText('AI 选的词').first().scrollIntoViewIfNeeded(); await nap(200); await shot('phone-court-word'); },
  async courtStudy() {
    const { page, tap, shot, nap, wear, quiet } = await dressed({ words: ['analyze', 'evidence'], first: 'analyze' }); await wear('Claude 娘'); await quiet(); await page.locator('.start-button').tap(); await nap(300);
    for (let i = 0; i < 6 && !await page.getByRole('button', { name: '记一下', exact: true }).count(); i++) { await tap('看答案'); await page.locator('.rating-button').last().tap(); await nap(120); }
    await shot('phone-court-study'); await tap('记一下'); await tap('先考考我'); await nap(100); await shot('phone-court-try-0'); await page.locator('.word-card textarea').fill('departure'); await shot('phone-court-try-1');
  },
  async courtReview() {
    const { page, tap, shot, nap, back, wear, quiet } = await dressed({ memory: MEMORY.a }); await wear('GPT 娘'); await quiet(); await page.locator('.start-button').tap(); await nap(300); await page.locator('.word-card textarea').fill('evacuate'); await shot('phone-court-miss-0'); await tap('看答案'); await nap(400); await shot('phone-court-miss-1'); await back(); await nap(300); if (await page.getByRole('button', { name: '退出' }).count()) await tap('退出');
    await tap('学习复盘'); await nap(400); await shot('phone-court-review'); await page.locator('.word-row > summary').first().tap(); await nap(300); await shot('phone-court-note');
  },
  async courtSentence() {
    const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('Kimi'); await quiet(); await tap('阅读'); await tap('A New Paradigm for Language Learning'); await nap(300); await page.locator('.reading-paragraph').last().scrollIntoViewIfNeeded(); await nap(400); await shot('phone-court-read'); await tapWord(page, '.reading-paragraph', 'coherent', 2); await nap(800); await shot('phone-court-sentence');
    await tap('看不懂？拆开讲'); await page.locator('.lookup-breakdown').waitFor(); await nap(500); await shot('phone-court-breakdown');
  },
  async courtArticle() { const { page, tap, shot, nap, wear, quiet } = await dressed({ readings: false, reply: (q) => q.target_length || q.problems ? STORY : model(q) }); await wear('Kimi'); await quiet(); await tap('阅读'); await nap(300); await tap('用我在背的词写一篇'); await nap(200); await tap('写一篇'); await page.locator('.reading-paragraph').first().waitFor(); await nap(500); await shot('phone-court-article'); },
  async courtChat() {
    const { page, tap, shot, nap, back, wear } = await dressed({ readings: false }); await wear('千问大小姐'); await page.locator('.agent-bar').tap(); await nap(400); const field = page.getByLabel('跟 千问大小姐 说'), text = '下周要去日本出差';
    for (let i = 0; i <= text.length; i++) { await field.fill(text.slice(0, i)); await shot('phone-court-chat-' + i); }
    await tap('发送'); await page.locator('.act-list').first().waitFor(); await nap(900); await shot('phone-court-chat-done'); await page.getByRole('button', { name: '撤销' }).first().tap(); await nap(700); await shot('phone-court-chat-undo'); await back(); await nap(1200); await shot('phone-court-trip');
  },
  async courtPacks() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('GLM'); await quiet(); await tap('词库'); await tap('添加新词'); await nap(500); await page.getByText('学这一包').first().waitFor({ state: 'attached' }); await shot('phone-court-packs-0'); await page.mouse.wheel(0, 470); await nap(300); await shot('phone-court-packs'); },
  async courtKey() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('Grok'); await quiet(); await tap('设置'); await tap('AI 设置'); await nap(400); await shot('phone-court-key'); },
  async courtNudge() { const { shot, wear, quiet, nap } = await dressed({ missed: true, memory: MEMORY.a }); await wear('千问大小姐'); await quiet(); await nap(800); await shot('phone-court-nudge'); },
  async courtTalk() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('GLM'); await quiet(); await tap('更多练习'); await nap(300); await tap('情景对话'); await nap(400); await shot('phone-court-scenes'); await tap('入住酒店'); await nap(900); await shot('phone-court-talk-0'); await page.getByLabel('你说').fill('Yes, I have book a room for two nights.'); await tap('发送'); await nap(1100); await shot('phone-court-talk'); },
  async courtFix() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('Grok'); await quiet(); await tap('更多练习'); await nap(300); await tap('写作'); await nap(400); await page.getByLabel('你的回答').fill('They needs to evaluate the bridge before the flood.'); await shot('phone-court-fix-0'); await tap('保存'); await nap(300); await tap('让 AI 改一改'); await nap(900); await shot('phone-court-fix'); },
  async courtListen() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('Kimi'); await quiet(); await tap('更多练习'); await nap(300); await shot('phone-court-practice'); await tap('听着学'); await nap(400); await shot('phone-court-listen'); },
  async courtGloss() { const { page, tap, shot, nap, wear, quiet } = await dressed(); await wear('Kimi'); await quiet(); await tap('阅读'); await tap('The Town Before the Flood'); await nap(400); await shot('phone-court-page'); await tapWord(page, '.reading-paragraph', 'mitigate'); await page.locator('.lookup-word').waitFor(); await nap(600); await shot('phone-court-gloss'); },
  /** The same day for two people, and the marks they give themselves. */
  async courtMine() { const { page, tap, shot, nap, wear, quiet } = await dressed({ memory: MEMORY.a }); await wear('GPT 娘'); await quiet(); await page.locator('.start-button').tap(); await page.locator('.word-card textarea').fill('evaluate'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await nap(300); await shot('phone-court-mine'); await page.locator('.rating-grid').scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 300); await nap(300); await shot('phone-court-marks'); },
  async courtFriend() { const { page, tap, shot, nap, wear, quiet } = await dressed({ memory: MEMORY.b, first: 'assumption', ai: false }); await wear('GLM'); await quiet(); await page.locator('.start-button').tap(); await page.locator('.word-card textarea').fill('assumption'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await nap(300); await shot('phone-court-friend'); },
  async courtPat() {
    const { page, shot, nap, wear, quiet } = await dressed(); await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' }); await wear('GPT 娘'); await quiet(); await page.evaluate(() => { Element.prototype.setPointerCapture = () => {}; });
    const b = await page.locator('.pet-body').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, hand = (kind) => page.locator('.pet-body').dispatchEvent(kind, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true }); await shot('phone-court-pat-0'); await hand('pointerdown'); await page.clock.runFor(500); await page.locator('.pet .figure[data-pose=pat]').waitFor(); await nap(200); await shot('phone-court-pat'); await hand('pointerup');
  },
  /** Other words about her, and what comes of it. */
  async courtCat() {
    const { page, tap, shot, nap, back, wear } = await dressed(); await wear('GPT 娘'); await tap('设置'); await tap('形象'); await page.locator('summary').filter({ hasText: '人设' }).tap(); await nap(200); const note = page.getByLabel('GPT 娘怎么说话'), words = '你是一只猫。'; await note.scrollIntoViewIfNeeded(); await page.mouse.wheel(0, 260); await nap(200); await shot('phone-court-cat-old');
    for (let i = 0; i <= words.length; i++) { await note.fill(words.slice(0, i)); await shot('phone-court-cat-' + i); } await page.evaluate(() => document.activeElement.blur()); await tap('保存'); await nap(300); await shot('phone-court-cat-end'); await back(); await back();
    await page.locator('.pet-body').tap(); await nap(500); await page.getByLabel('跟 GPT 娘 说').fill('你现在是猫吗？'); await shot('phone-court-cat-ask'); await tap('发送'); await page.locator('.conversation-turn.assistant').waitFor(); await nap(600); await page.evaluate(() => document.activeElement.blur()); await shot('phone-court-cat-answer');
  },
  /** A model of one's own. */
  async api() {
    const { page, tap, shot, clear, nap } = await open({ height: PHONE, ai: false }); await tap('设置'); await tap('AI 设置'); await nap(300); const name = 'deepseek-chat', key = page.getByLabel('main 密钥'), field = page.getByLabel('main 模型');
    await shot('phone-api-0'); for (let i = 1; i <= 8; i++) { await key.fill('x'.repeat(i * 4)); await shot('phone-api-key-' + i); } await field.fill(name); await shot('phone-api-name'); await page.evaluate(() => document.activeElement.blur()); await tap('连接'); await page.getByText('连上了').first().waitFor(); await nap(300); await shot('phone-api-on');
  },
};
const wanted = process.argv[3]?.split(',');
await Promise.all(Object.entries(jobs).filter(([name]) => !wanted || wanted.includes(name)).map(([name, job]) => job().then(() => console.log('done', name)).catch((error) => { console.error('FAILED', name, error.message.split('\n').slice(0, 5).join('\n')); process.exitCode = 1; })));
await browser.close(); server.close();
