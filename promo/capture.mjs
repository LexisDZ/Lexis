/** Takes the real app screens used in the film. usage: node promo/capture.mjs <out> [light|dark] [jobs] */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEMORY, browser, open, out, server, tapWord } from './demo.mjs';

const jobs = {
  async plain() {
    const { page, tap, shot, clear, refresh } = await open();
    await tap('阅读'); await shot('reading'); await tap('The Town Before the Flood'); await shot('article');
    // Where the three words of the lesson stand on the card, for the light that finds them.
    await tapWord(page, '.reading-paragraph', 'mitigate'); await page.locator('.lookup-word').waitFor(); await page.waitForTimeout(600); await page.locator('.lookup-sheet').screenshot({ path: join(out, 'gloss.png') }); await tap('关闭释义');
    { const style = await page.addStyleTag({ content: 'html,body,.app-shell,.app-shell::before,.app-shell::after{background:transparent!important}.top-bar{display:none!important}.reader-card{box-shadow:none!important}.reader-card .tip{display:none}' }); await shot('article-card', '.reader-card'); const again = await page.evaluate(() => { const card = document.querySelector('.reader-card').getBoundingClientRect(), found = {}; for (const p of document.querySelectorAll('.reading-paragraph')) for (const word of ['evaluate', 'derive', 'mitigate']) { const at = p.firstChild.data.indexOf(word); if (at < 0) continue; const range = document.createRange(); range.setStart(p.firstChild, at); range.setEnd(p.firstChild, at + word.length); const box = range.getBoundingClientRect(); found[word] = [box.x - card.x, box.y - card.y, box.width, box.height]; } return { card: [card.width, card.height], found }; }); writeFileSync(join(out, 'article.json'), JSON.stringify(again)); await style.evaluate((node) => node.remove()); }
    await tap('返回'); await page.getByRole('button', { name: '背词', exact: true }).click(); await refresh(); await shot('home');
    await page.locator('.start-button').click(); await page.locator('.word-card textarea').waitFor(); await shot('ask'); await clear();
    const typed = 'evacuate'; for (let i = 0; i <= typed.length; i++) { await page.locator('.word-card textarea').fill(typed.slice(0, i)); await page.waitForTimeout(40); await page.locator('.word-card').screenshot({ path: join(out, `type-${i}.png`), omitBackground: true }); }
    await tap('看答案'); await page.getByRole('button', { name: '知道了，等会儿再问我' }).waitFor(); await shot('wrong', '.word-card');
    // Ten cards later the missed word is back.
    await tap('知道了，等会儿再问我');
    for (let card = 0; card < 11 && !await page.getByText('再问一次', { exact: true }).count(); card++) { await page.locator('.word-card').screenshot({ path: join(out, `deck-${card}.png`), omitBackground: true }); await tap('看答案'); await page.locator('.rating-button').nth(2).click(); await page.waitForTimeout(90); }
    await page.getByText('再问一次', { exact: true }).waitFor(); const again = 'evaluate';
    for (let i = 0; i <= again.length; i++) { await page.locator('.word-card textarea').fill(again.slice(0, i)); await page.waitForTimeout(40); await page.locator('.word-card').screenshot({ path: join(out, `again-${i}.png`), omitBackground: true }); }
    await tap('看答案'); await page.locator('.rating-grid').waitFor(); await shot('right', '.word-card');
  },
  async a() {
    const { page, tap, shot, clear, refresh, connect } = await open({ memory: MEMORY.a });
    await connect(); await refresh(); await shot('home-a'); await tap('学习复盘'); await shot('review-a'); await page.locator('.word-row > summary').first().click(); await shot('review-a-open'); await clear(); await shot('review-panel', '.panel'); await shot('review-notes', '.menu-group');
    await page.locator('.word-row > summary').first().click(); await shot('review-notes-closed', '.menu-group');
    await tap('返回'); await page.reload({ waitUntil: 'networkidle' }); await page.locator('.start-button').click(); await page.locator('.word-card textarea').fill('evaluate'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await shot('answer-a'); await clear(); await shot('answer-card', '.word-card'); await shot('answer-tip', '.focus-tip');
  },
  /** The friend: other mistakes, so another card and another tip from the same app. */
  async b() {
    const { page, tap, shot, clear, refresh, connect } = await open({ memory: MEMORY.b, first: 'assumption' });
    await connect(); await refresh(); await page.locator('.start-button').click(); await page.locator('.word-card textarea').fill('assumption'); await tap('看答案'); await page.locator('.rating-grid').waitFor(); await clear(); await shot('answer-b-card', '.word-card'); await shot('answer-b-tip', '.focus-tip');
  },
  /** Screens for the three-dimensional phones: shorter, because the phone adds its own status bar. */
  async phones() {
    for (const [name, memory] of [['a', MEMORY.a], ['b', MEMORY.b]]) {
      const { page, tap, shot, refresh, connect, context } = await open({ memory, height: 774 });
      await connect(); await refresh(); await shot('phone-home'); await tap('学习复盘'); await page.locator('.word-row').first().waitFor(); await shot('phone-review-' + name); await context.close();
    }
  },
  /** More screens at the size of the three-dimensional phone. */
  async tall() {
    const { page, tap, shot, connect, refresh } = await open({ height: 774 });
    await connect(); await refresh(); await page.locator('.start-button').click(); await page.locator('.word-card textarea').waitFor(); await shot('phone-ask'); await tap('退出练习');
    await tap('阅读'); await tap('A New Paradigm for Language Learning'); await page.locator('.reading-paragraph').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await shot('phone-read'); await tapWord(page, '.reading-paragraph', 'coherent', 2); await page.waitForTimeout(700); await shot('phone-sentence');
    await tap('看不懂？拆开讲'); await page.locator('.lookup-breakdown').waitFor(); await page.waitForTimeout(500); await shot('phone-breakdown');
  },
  async ai() {
    const { page, tap, shot, connect } = await open();
    await connect();
    await tap('词库'); await tap('添加新词'); await page.getByLabel('主题', { exact: true }).fill('机器学习论文'); await shot('add-words'); await page.evaluate(() => document.activeElement.blur()); const plain = await page.addStyleTag({ content: 'html,body,.app-shell,.app-shell::before,.app-shell::after{background:transparent!important}.panel{box-shadow:none!important}' }); await shot('add-card', '.ai-vocabulary'); await plain.evaluate((node) => node.remove()); await tap('返回');
    await tap('阅读'); await tap('A New Paradigm for Language Learning'); await tapWord(page, '.reading-paragraph', 'coherent', 2); await page.waitForTimeout(700); await shot('sentence');
    await tap('看不懂？拆开讲'); await page.locator('.lookup-breakdown').waitFor(); await page.waitForTimeout(500); await shot('breakdown');
  },
};
const wanted = process.argv[4]?.split(',');
await Promise.all(Object.entries(jobs).filter(([name]) => !wanted || wanted.includes(name)).map(([name, job]) => job().catch((error) => { console.error(name, error.message.split('\n').slice(0, 5).join('\n')); process.exitCode = 1; })));
await browser.close(); server.close();
