/** The third film: the eight characters hold court and tell the emperor, who is whoever watches, what the app does. Drawn from the clock alone, like the first film. */
import { el, preload, random } from '/first/kit.js';
import { AIR, COUNTS, HITS, INSIDE, PICTURES, SCENES, hud } from './scenes.js';
import { FPS, IDS, setSaid } from './talk.js';

const query = new URLSearchParams(location.search), only = query.get('only')?.split(',').map(Number);
await Promise.all(['900 40px "Noto Sans SC"', '700 40px "Noto Sans SC"', '600 40px "Noto Sans SC"', '900 40px "Noto Serif SC"', '700 40px "Noto Serif SC"', '600 40px "Noto Serif SC"', '500 40px "Noto Serif SC"'].map((font) => document.fonts.load(font, '极其evaluate')));
setSaid(await fetch('/said.json').then((r) => r.ok ? r.json() : {}).catch(() => ({})));
await preload(PICTURES);
const stage = document.querySelector('#scenes'), over = document.querySelector('#over'), air = document.querySelector('#air'), ratio = devicePixelRatio; air.width = 1920 * ratio; air.height = 1080 * ratio; const c = air.getContext('2d');
const scenes = SCENES.filter(({ from, to }) => !only || only.some((b) => b >= from && b < to)).map((scene) => { const root = el(stage, 'scene'), inside = el(root, 'inside'); inside.style.transform = `translate(${INSIDE.x}px,${INSIDE.y}px) scale(${INSIDE.k})`; return { ...scene, root, update: scene.make(inside) }; }), board = hud(over);

const paper = (() => { const r = random(5); return Array.from({ length: 150 }, () => [r(), r(), r(), r(), Math.floor(r() * 6)]); })();
function confetti(since) { const colours = ['#b9532f', '#e0b45c', '#8fa9c4', '#a795cc', '#9bb59a', '#d98f86']; for (const [x, v, w, p, k] of paper) { const t = since / 2, up = 1500 + v * 900, px = 960 + (x - .5) * 700 + (x - .5) * 2300 * (1 - Math.exp(-t * 1.6)) + 30 * Math.sin(t * 5 + p * 9), py = 1130 - up * (1 - Math.exp(-t * 1.9)) + 260 * t * t * (.5 + w); if (py > 1120) continue; c.save(); c.translate(px, py); c.rotate(t * (4 + p * 6) + p * 6); c.scale(1, Math.cos(t * (7 + w * 5) + p * 6)); c.fillStyle = colours[k]; c.fillRect(-9, -13, 18, 26); c.restore(); } }

window.seek = async (frame) => {
  const b = frame / FPS * 2; c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, 1920, 1080);
  for (const { from, to, lead = 0, root, update } of scenes) { const on = b >= from - lead - 1e-6 && b < to - 1e-6; root.style.display = on ? 'block' : 'none'; if (on) await update(b); }
  let hit = 0; for (const [at, strong] of HITS) if (b >= at) hit = Math.max(hit, Math.exp(-(b - at) * 7) * strong);
  const n = random(frame * 5 + 3); stage.style.transform = hit > .03 ? `translate(${((n() - .5) * 22 * hit).toFixed(1)}px,${((n() - .5) * 18 * hit).toFixed(1)}px)` : 'none';
  const look = AIR(b); look.paper !== undefined && confetti(look.paper); board(b, COUNTS);
};
window.healthy = () => true; window.loaded = true; window.IDS = IDS;
