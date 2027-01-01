/** Renders a page that offers window.seek(frame) to numbered PNG files, several browsers at a time.
 * usage: render.mjs <page> <out> <assets> <first> <last> [step] [workers] [samples] */
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(join(process.env.LEXIS_ROOT ?? join(here, '../..'), 'web/package.json')), { chromium } = require('playwright-core');
const [page, out, assets, first, last, step = 1, workers = 4, samples] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const n = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = [join(here, n), join(here, '..', n), join(resolve(assets), n)].find((p) => existsSync(p) && statSync(p).isFile()); if (!file) { r.writeHead(404); r.end(); return; } r.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream'); r.setHeader('Cache-Control', 'max-age=3600'); createReadStream(file).pipe(r); });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const frames = []; for (let f = Number(first); f <= Number(last); f += Number(step)) if (!existsSync(join(out, String(f).padStart(5, '0') + '.jpg'))) frames.push(f);
const started = Date.now(); let done = 0;
/** One browser with the film in it, ready to draw. */
async function studio() {
  const browser = await chromium.launch({ executablePath: process.env.LEXIS_BROWSER_EXE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-lcd-text', '--font-render-hinting=none', '--force-gpu-mem-available-mb=5000'] });      // without the last one a full page of pictures in 4K goes over the browser's own limit, and it leaves black tiles instead of saying so
  const tab = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: Number(process.env.SCALE ?? 1) })).newPage();
  tab.on('pageerror', (e) => console.error('page:', e.message)); tab.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  await tab.goto(`http://127.0.0.1:${server.address().port}/${page}`); await tab.waitForFunction('window.loaded', null, { timeout: 90000 });
  const cdp = await tab.context().newCDPSession(tab); await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  return { browser, tab };
}
await Promise.all(Array.from({ length: Math.min(Number(workers), frames.length) }, async () => {
  let { browser, tab } = await studio();
  for (let f = frames.shift(); f !== undefined; f = frames.shift()) for (let left = 6; ; left--) try {
    await tab.evaluate(([frame, s]) => window.seek(frame, s), [f, samples ? Number(samples) : undefined]); const picture = await tab.screenshot({ type: 'jpeg', quality: 98, animations: 'allow' });
    // A graphics card short of memory takes a canvas away without a word. Such a picture is thrown away and drawn again by a new browser.
    if (!await tab.evaluate(() => window.healthy?.() ?? true)) throw Error('a canvas was lost'); writeFileSync(join(out, String(f).padStart(5, '0') + '.jpg'), picture); done++; break;
  } catch (error) { if (!left) throw error; console.error('frame', f, error.message.split('\n')[0], '- new browser'); await browser.close().catch(() => {}); await new Promise((r) => setTimeout(r, 1500)); ({ browser, tab } = await studio()); }
  await browser.close();
}));
server.close(); console.log(`${done} frames in ${((Date.now() - started) / 1000).toFixed(1)} s`);
