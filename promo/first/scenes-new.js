/** The scenes added for the second cut. They count their own seconds; B(4) is their fourth beat. */
import { clamp, el, go, H, mix, picture, pulse, put, px, random, show, SLOGAN, tap, type, W } from './kit.js';
import { BEAT } from './timeline.js';

const CAP = '/cap/', TEX = '/tex/', B = (beat) => beat * BEAT, T = (beat) => beat * BEAT - .07;
const CHAT = Array.from({ length: 9 }, (_, i) => 'phone-chat-' + i), KEYS = Array.from({ length: 8 }, (_, i) => 'phone-api-key-' + (i + 1));
const LESSON = ['phone-home', 'phone-study', 'phone-try', 'phone-article', 'phone-quiz', 'phone-quiz-right', 'phone-talk', 'phone-fix', 'phone-listen'];
export const NEW_PICTURES = [...CHAT, 'phone-chat-done', 'phone-nudge', 'phone-trip', ...LESSON, 'phone-api-0', ...KEYS, 'phone-api-name', 'phone-api-on'].map((name) => TEX + name + '.png').concat(['nudge', 'tip-you', 'tip-friend'].map((name) => CAP + name + '.png'));

/** Falls into place exactly at `hit`, fastest when it gets there, and gives a little afterwards. */
const land = (t, hit, time = .34) => go(t, hit - time, hit, 'in');
const give = (t, hit, much = .035) => t < hit ? 0 : much * Math.exp(-(t - hit) * 9) * Math.cos((t - hit) * 26);
const HUES = { blue: [.36, .66, 1], amber: [1, .66, .28], mint: [.35, .92, .68], rose: [1, .45, .55], violet: [.68, .52, 1] };
function globe(light, x, y, scale, power, [r, g, b], t, seed = 0) {
  if (power <= .002) return; const breath = 1 + .05 * Math.sin(t * 2.1 + seed);
  light.add(x, y, 1100 * scale, r * .3, g * .3, b * .4, .34 * power * breath); light.add(x, y, 420 * scale, r * .7, g * .7, b * .8, .42 * power * breath); light.add(x, y, 150 * scale, mix(r, 1, .3), mix(g, 1, .3), mix(b, 1, .3), .6 * power); light.add(x, y, 48 * scale, 1, 1, 1, .95 * power);
}
/** Every picture point inside a piece of text, as somewhere for dust to go. */
function shape(text, font, x, y, gap, next, spacing = '0px') {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.canvas.width = W; c.canvas.height = H; c.font = font; c.letterSpacing = spacing; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(text, x, y); const map = c.getImageData(0, 0, W, H).data, out = [];
  for (let v = 0; v < H; v += gap) for (let u = 0; u < W; u += gap) { const jx = u + next() * gap, jy = v + next() * gap; if (map[(Math.min(H - 1, jy | 0) * W + Math.min(W - 1, jx | 0)) * 4 + 3] > 130) out.push([jx, jy]); }
  return out;
}
/** A phone that shows real screens. `spot` turns a place in the app into a place on the phone. */
function handset(parent, height, names, style = {}) {
  const width = height * 1234 / 2548, node = el(parent, 'handset', { left: 0, top: 0, width, height, borderRadius: width * .158, ...style }), glass = el(node, 'glass', { left: 0, top: 0, width, height, borderRadius: width * .15 });
  const screens = new Map(names.map((name) => [name, picture(glass, TEX + name + '.png', width, { left: 0, top: 0 })])), k = width / 1234; el(node, 'shine', { left: 0, top: 0, width, height, borderRadius: width * .15 });
  return { node, glass, width, height, k, screens, spot: (x, y) => [(32 + 3 * x) * k, (194 + 3 * y) * k], only: (name) => { for (const [key, screen] of screens) show(screen, key === name ? 1 : 0); }, fade: (from, to, p) => { for (const [key, screen] of screens) show(screen, key === to ? p : key === from ? 1 : 0); screens.get(to).style.zIndex = 2; screens.get(from).style.zIndex = 1; } };
}
const demoMark = (root) => el(root, 'demo', {}, '演示内容');

/* ---------------------------------------------------------------- 0:00  What the name means. One string of light is plucked three times, once for every part of the sentence */
export function motto(root, { light }) {
  const Y = 676, PLUCK = [[1, .27, 58, [1, .70, .34]], [2, .66, 58, [.40, .70, 1]], [4, .42, 92, [.62, .82, 1]]], line = type(root, SLOGAN, { x: 960, y: 364, size: 96, align: 'center', clauses: PLUCK.map(([beat]) => T(beat)), until: B(6.7), out: .4 });
  // A plucked string: its overtones start in step at the kink, and the high ones die first.
  const bend = (x, t) => { let y = 0; for (const [beat, at, much] of PLUCK) { const own = t - B(beat); if (own < 0 || own > 2.4) continue; const next = PLUCK.find(([b]) => b > beat), hold = next ? 1 - go(t, B(next[0]) - .05, B(next[0])) : 1; for (let n = 1; n < 9; n++) y += much * hold * 1.1 * Math.sin(n * Math.PI * at) / n ** 1.7 * Math.sin(n * Math.PI * x) * Math.cos(own * n * 34) * Math.exp(-own * (1.05 + n * .45)); } return y; };
  return (t) => {
    line(t); const drawn = go(t, 0, B(1), 'glide'), gather = go(t, B(6.3), B(7.4), 'in'), gone = go(t, B(7.3), B(8) - .02, 'in');
    let hue = [.7, .84, 1], lit = 0; for (const [beat, , , color] of PLUCK) { const p = pulse(t, B(beat), .03, .9); if (p > lit) { lit = p; hue = color; } }
    for (let i = 0; i <= 960; i++) {
      const u = i / 960, far = Math.abs(u - .5) * 2; if (far > drawn) continue;
      const x = mix(u * W, 960, gather), y = Y - bend(u, t) * (1 - gather), edge = .35 + .65 * (1 - far * far), power = edge * (1 - go(t, B(7.2), B(7.5)));
      light.add(x, y, 6 + 3 * lit, mix(.86, hue[0], .35 + .5 * lit), mix(.92, hue[1], .35 + .5 * lit), mix(1, hue[2], .35 + .5 * lit), (.8 + .5 * lit) * power * mix(1, .25, gather)); if (i % 3 === 0) light.add(x, y, 34, hue[0], hue[1], hue[2], (.08 + .16 * lit) * power * mix(1, .4, gather));
    }
    for (const [beat, at, , [r, g, b]] of PLUCK) light.add(at * W, Y, 1000, r * .4, g * .4, b * .4, .8 * pulse(t, B(beat), .03, .8));
    // What is left of the string is the Agent. It goes up, to come down on the first word.
    light.orb(mix(960, 1330, gone), mix(Y - bend(.5, t) * (1 - gather), -260, gone), mix(.16, .46, gather) * (1 + .3 * pulse(t, B(4), .05, .8)), go(t, B(4) - .05, B(4) + .2) * mix(.55, 1, gather), t);
  };
}

/* ---------------------------------------------------------------- 0:04  What this is, before anything is explained */
const FIRST_PAGE = 'abandon ability abnormal aboard abolish abroad abrupt absence absolute absorb abstract absurd abundant abuse academic accelerate accent accept access accident accommodate accompany accomplish account accumulate accuracy accuse achieve acid acknowledge acquire across active actual acute adapt addition adequate adjacent adjust admire admit adolescent adopt advance advantage adverse advertise advice advocate affair affect afford agenda agent aggressive agree aid aim alarm'.split(' ');
export function prologue(root, { light }) {
  root.style.perspective = '1500px'; const next = random(19), hit = B(4);
  const page = el(root, 'page', { left: 560, top: 236, width: 800, height: 800, overflow: 'visible' }); const folio = el(page, 'number', { left: 48, top: 34, fontSize: 22 }, '第 1 页');
  const words = FIRST_PAGE.map((text, i) => ({ i, x: 48 + (i % 4) * 186, y: 88 + Math.floor(i / 4) * 45.5, a: next(), b: next(), c: next(), node: el(page, 'word', { left: 48 + (i % 4) * 186, top: 88 + Math.floor(i / 4) * 45.5, fontSize: 26, ...(i ? {} : { color: '#ffb45e', fontWeight: 700 }) }, text) }));
  const tilt = (t) => { const p = go(t, 0, B(2.2), 'out'); page.style.transform = `translateY(${(1 - p) * 520}px) rotateX(${mix(52, 30, p)}deg) rotateZ(${mix(-7, -4, p)}deg) scale(${1 + .04 * go(t, 0, hit, 'line')})`; };
  root.style.display = 'block'; tilt(hit); const mark = words[0].node.getBoundingClientRect(), IX = mark.x + mark.width / 2, IY = mark.y + mark.height / 2;
  const targets = shape('AI AGENT', '800 268px "Noto Sans SC"', 960, 640, 3.1, next, '6px');
  const TILE = { w: 396, h: 440, y: 350, x: (j) => 90 + j * 448 };
  const dust = targets.map(([x, y], i) => { const angle = next() * Math.PI * 2, far = 90 + 900 * next() ** 1.4, j = i % 4; return { x, y, j, sx: IX + (next() - .5) * 150, sy: IY + (next() - .5) * 40, ex: IX + Math.cos(angle) * far, ey: IY + Math.sin(angle) * far * .72 - 130, a: next(), b: next(), c: next(), tx: TILE.x(j) + next() * TILE.w, ty: TILE.y + next() * TILE.h, amber: next() > .93 }; });
  const solid = el(root, '', { left: 3, top: 640 - 262, width: W, textAlign: 'center', fontSize: 268, fontWeight: 800, letterSpacing: '6px', lineHeight: 1, whiteSpace: 'nowrap', background: 'linear-gradient(180deg,#fff 20%,#9cc8ff 95%)', webkitBackgroundClip: 'text', color: 'transparent' }, 'AI AGENT'); solid.style.fontFamily = '"Noto Sans SC"';
  const lines = [type(root, '别再从 <a>abandon</a> 背起。', { x: 960, y: 74, size: 112, align: 'center', at: T(1), until: hit - .12 }), type(root, 'Lexis 子期，会学你的', { x: 960, y: 218, size: 84, align: 'center', at: T(6), until: B(10.5), out: .22 }), type(root, '背单词的事，<b>都交给它</b>。', { x: 960, y: 120, size: 104, align: 'center', at: T(11), until: B(15.2), out: .3 }), type(root, '跟着你的错，<b>自己进化</b>。', { x: 960, y: 120, size: 112, align: 'center', at: T(16.5), until: B(19.35), out: .24 }), type(root, '每个人的，都不一样。', { x: 960, y: 120, size: 112, align: 'center', at: T(20), until: B(22.8) })];
  const tiles = ['选词', '写文章', '拆长句', '复盘'].map((name, j) => { const node = el(root, 'job', { left: TILE.x(j), top: TILE.y, width: TILE.w, height: TILE.h }); el(node, 'jobname', {}, name); return { node, j, hit: B(12 + j), parts: [] }; });
  { const chosen = ['derive', 'people', 'robust', 'xlqorn', 'mitigate']; tiles[0].parts = chosen.map((word, i) => ({ good: i % 2 === 0, node: el(tiles[0].node, 'mini', { left: 44, top: 40 + i * 54, width: 308 }, `<span>${word}</span><i></i>`) })); }
  tiles[1].parts = [[300, 0], [250, 1], [290, 0], [220, 1], [170, 0]].map(([w, hot], i) => ({ w, node: el(tiles[1].node, 'stroke', { left: 48, top: 62 + i * 50, width: w }), hot: hot ? el(tiles[1].node, 'stroke hot', { left: 48 + w * .42, top: 62 + i * 50, width: 78 }) : null }));
  tiles[2].parts = [[84, 0], [112, 1], [64, 2], [40, 3]].map(([w, k], i) => ({ k, x: [0, 84, 196, 260][i], node: el(tiles[2].node, i === 1 ? 'stroke hot' : 'stroke', { left: 48, top: 160, width: w - 6, height: 26 }) }));
  tiles[3].parts = [el(tiles[3].node, 'ringlet', { left: 108, top: 66, width: 180, height: 180 }), el(tiles[3].node, 'slip', { left: 158, top: 122 }, '<i></i><i></i><i></i>')];
  const people = [['blue', 0, 0, 1], ['amber', -560, 40, 1.05], ['mint', 560, 70, 1.1], ['violet', -300, 270, .9], ['rose', 320, -200, .84], ['mint', -690, -200, .7], ['amber', 730, -210, .74], ['blue', 60, 330, .66], ['violet', 650, 320, .8], ['rose', -760, 320, .62]];
  return (t) => {
    for (const line of lines) line(t); tilt(t);
    // A point of light comes down on the first word, and the page is gone.
    const fall = go(t, B(2.6), hit, 'in'); if (t < hit) light.orb(mix(1330, IX, fall), mix(-240, IY, fall), mix(.25, .5, fall), go(t, B(2.6), B(3)), t); light.add(IX, IY, 1900, .5, .72, 1, 1.0 * pulse(t, hit, .02, .55)); light.add(IX, IY, 700, 1, 1, 1, pulse(t, hit, .02, .22));
    show(folio, t < hit ? 1 : 0); page.style.background = t < hit ? '' : 'none'; page.style.boxShadow = t < hit ? '' : 'none'; show(page, t < B(7) ? go(t, 0, .35) : 0);
    for (const w of words) { const dx = w.x - words[0].x + 1, dy = w.y - words[0].y, d = Math.hypot(dx, dy) || 1, at = hit + d * .00022, p = go(t, at, at + 1.1, 'out'), s = 260 + 620 * w.a; show(w.node, 1 - go(t, at + .05, at + .75)); w.node.style.transform = t < at ? 'none' : `translate(${(dx / d * s + (w.b - .5) * 160) * p}px,${(dy / d * s - 200 * w.c) * p}px) translateZ(${520 * w.c * p}px) rotate(${(w.b - .5) * 200 * p}deg)`; }
    const zoom = 1 + .05 * go(t, B(8), B(12), 'line'), shut = go(t, B(11) - .1, B(11) + .22); show(solid, go(t, B(8) - .03, B(8) + .05) * (1 - shut)); solid.style.transform = `scale(${zoom * (1 + give(t, B(8), .012))})`;
    if (t >= hit && t < B(16)) for (const p of dust) {
      const out = go(t, hit, hit + .8 + p.a * .3, 'out'), home = go(t, B(5.2) + p.b * .22, B(8) - .06 + p.b * .05, 'glide'), leave = go(t, B(10.9) + p.a * .3 + p.j * B(1) * .55, B(12 + p.j), 'in'), swirl = Math.sin(home * Math.PI) * (p.c - .5) * 380;
      let x = mix(mix(p.sx, p.ex, out), p.x, home), y = mix(mix(p.sy, p.ey, out), p.y, home); const vx = p.x - p.ex, vy = p.y - p.ey, d = Math.hypot(vx, vy) || 1; x += -vy / d * swirl + Math.sin(t * 1.7 + p.a * 40) * 5 * (1 - home); y += vx / d * swirl + Math.cos(t * 1.4 + p.b * 40) * 5 * (1 - home);
      x = 960 + (x - 960) * mix(1, zoom, home); y = 560 + (y - 560) * mix(1, zoom, home); x = mix(x, p.tx, leave); y = mix(y, p.ty, leave); const lit = pulse(t, B(8), .05, .6), gone = 1 - go(t, B(12 + p.j) - .02, B(12 + p.j) + .3), a = (.85 + .7 * p.c) * go(t, hit, hit + .05) * gone * mix(1, .42, go(t, B(8), B(8.6)) * (1 - shut));
      light.add(x, y, (2.9 + 3.4 * p.b * p.b) * (1 + lit * .6), p.amber ? 1 : mix(.5, .8, p.c), p.amber ? .7 : .84, p.amber ? .3 : 1, a * (1 + lit));
    }
    light.add(960, 560, 1900, .12, .36, .95, .8 * pulse(t, B(8), .06, .9)); light.add(960, 560, 1700, .05, .16, .45, .3 * go(t, B(7), B(8.5)) * (1 - go(t, B(11), B(12))));
    const suck = go(t, B(15.1), B(16), 'in');
    for (const tile of tiles) {
      const p = land(t, tile.hit), cx = TILE.x(tile.j) + TILE.w / 2 - 960, own = t - tile.hit; show(tile.node, go(t, tile.hit - .1, tile.hit) * (1 - go(t, B(15.85), B(16)))); tile.node.style.transform = `translate(${-cx * suck}px,${(1 - p) * -260 + (600 - TILE.y - TILE.h / 2) * suck}px) scale(${(mix(1.25, 1, p) + give(t, tile.hit)) * mix(1, .08, suck)}) rotateY(${(1.5 - tile.j) * 5}deg)`; light.add(TILE.x(tile.j) + TILE.w / 2, TILE.y + TILE.h / 2, 900, .12, .38, 1, .62 * pulse(t, tile.hit, .02, .6));
      if (tile.j === 0) for (const [i, { node, good }] of tile.parts.entries()) { const q = go(own, .08 + i * .1, .3 + i * .1, 'out'); node.style.opacity = mix(.25, good ? 1 : .32, q); node.style.background = good ? `rgb(70 150 255 / ${.32 * q})` : ''; node.lastChild.style.opacity = good ? q : 0; }
      if (tile.j === 1) for (const [i, { node, hot }] of tile.parts.entries()) { const q = go(own, .05 + i * .14, .3 + i * .14, 'out'); node.style.transform = `scaleX(${q})`; if (hot) show(hot, go(own, .3 + i * .14, .42 + i * .14)); }
      if (tile.j === 2) for (const { node, k, x } of tile.parts) { const q = go(own, .12, .6, 'glide'); node.style.transform = `translate(${mix(x, k * 34, q)}px,${mix(0, (k - 1.5) * 58, q)}px)`; }
      if (tile.j === 3) { const spin = own * 420; tile.parts[0].style.transform = `rotate(${spin}deg)`; tile.parts[1].style.transform = `scale(${1 + .1 * pulse(own, .3, .1, .4)})`; }
    }
    // It turns, grows with every turn, and then there is one for everybody.
    // Mistakes stream in from all sides, and with every beat it has one ring more.
    if (t > B(15.6) && t < B(20.4)) for (const p of dust) { if (p.b > .42) continue; const age = (t * .85 + p.a) % 1, a = p.c * Math.PI * 2 + age * 1.5, d = mix(1150, 60, age ** .8), on = Math.sin(age * Math.PI) * go(t, B(16), B(16.6)) * (1 - go(t, B(19.7), B(20.2))); light.add(960 + Math.cos(a) * d, 600 + Math.sin(a) * d * .62, 4 + 7 * p.b, 1, .62, .26, on * 1.5); }
    for (const [i, b] of [16, 17, 18, 19].entries()) { const born = go(t, B(b) - .02, B(b) + .35, 'out') * (1 - go(t, B(19.75), B(20.1))); if (born > .002) for (let k = 0; k < 420; k++) { const a = k / 420 * Math.PI * 2 + t * (.5 + i * .28) * (i % 2 ? -1 : 1), R = (150 + i * 74) * mix(.4, 1, born), wide = .5 + .5 * Math.cos(a * (i + 2) + t * 2.4); light.add(960 + Math.cos(a) * R, 600 + Math.sin(a) * R * mix(1, .5 + .13 * i, .8), 2.2 + 2.6 * wide, .42, .72, 1, born * (.28 + .5 * wide)); } }
    const evolve = go(t, B(15.9), B(16)) * (1 - go(t, B(23), B(24), 'in')), many = go(t, B(20) - .1, B(20) + .75, 'out'), back = go(t, B(22.9), B(23.8), 'in'); light.add(960, 600, 2000, .25, .5, 1, pulse(t, B(16), .03, .7));
    for (const [i, [hue, x, y, size]] of people.entries()) { const m = i ? many * (1 - back) : 0, grow = i ? 1 : 1 + .16 * [17, 18, 19].reduce((sum, b) => sum + go(t, B(b) - .05, B(b) + .2, 'out'), 0) * (1 - many); globe(light, 960 + x * m, 600 + y * m, .62 * mix(1, size, i ? 1 : many) * grow, evolve * (i ? many : 1), HUES[hue], t, i);
      const R = i ? 128 * size + 24 : 170 * grow * mix(1, .8, many), speed = i ? 1.6 + (i * .37) % 1.2 : 4.2; for (let k = 0; k < (i ? 90 : 260); k++) { const a = t * speed * (i % 2 ? -1 : 1) - k * (i ? .02 : .013) * (i % 2 ? -1 : 1) + i * 2; light.add(960 + x * m + Math.cos(a) * R, 600 + y * m + Math.sin(a) * R * (i ? .4 + .6 * ((i * .43) % 1) : 1), k ? 5.5 * (1 - k / (i ? 90 : 260)) + 1.2 : 16, ...HUES[hue], evolve * (i ? many * (1 - back) : 1) * (1 - k / (i ? 90 : 260)) ** 1.5 * (k ? .5 : 1)); } }
    for (const b of [16, 17, 18, 19]) { const p = go(t, B(b), B(b) + .8, 'out'); if (p > 0 && p < 1) for (let k = 0; k < 220; k++) { const a = k / 220 * Math.PI * 2; light.add(960 + Math.cos(a) * (170 + 620 * p), 600 + Math.sin(a) * (170 + 620 * p) * .7, 3.6, .4, .7, 1, (1 - p) * .9 * evolve); } }
    light.orb(960, mix(600, 540, back), mix(.4, .2, back), go(t, B(23), B(23.6)), t);
  };
}

/* ---------------------------------------------------------------- 0:32  Say it, and it acts */
const ROWS = [[36, 181, 294, 61], [36, 250, 294, 83.5], [36, 341.5, 294, 61], [36, 410.5, 294, 60]];
export function talk(root, { light }) {
  root.style.perspective = '2100px'; const rig = el(root, 'card3', { left: 1226, top: 52, width: 472, height: 976 }), phone = handset(rig, 976, [...CHAT, 'phone-chat-done', 'phone-nudge']);
  const covers = ROWS.map(([x, y, w, h]) => { const [a, b] = phone.spot(x - 4, y - 3), [c, d] = phone.spot(x + w + 5, y + h + 4); return el(phone.glass, '', { left: a, top: b, width: c - a, height: d - b, background: '#1c1c1e', zIndex: 5 }); });
  const send = tap(rig, ...phone.spot(346, 654), B(6)), undo = tap(rig, ...phone.spot(311, 441), B(13)), wash = el(root, '', { left: 900, top: -120, width: 1200, height: 1300, background: 'radial-gradient(closest-side, rgb(38 104 214 / 34%), rgb(22 62 150 / 12%) 55%, transparent)' }); root.prepend(wash);
  const lines = [type(root, '说一句话。', { x: 130, y: 214, size: 150, at: T(.5), until: B(6.4) }), type(root, '“下周要去日本出差”', { x: 138, y: 470, size: 64, weight: 500, name: 'quiet', at: T(2), until: B(6.4), step: .25 }), type(root, '它<b>就动手</b>。', { x: 130, y: 112, size: 150, at: T(7), until: B(14.2) }), type(root, '改动写得清清楚楚，不满意，一点就撤销。', { x: 136, y: 950, size: 40, weight: 500, name: 'quiet', at: T(12.5), until: B(14.2), step: .012 }), type(root, '它也会\n<b>先开口</b>。', { x: 130, y: 150, size: 150, at: T(16), until: B(22.8), line: 1.28, out: .3 }), type(root, '每天最多一句，不想听就关掉。', { x: 138, y: 930, size: 44, weight: 500, name: 'quiet', at: T(21), until: B(22.7), step: .014, out: .3 })];
  const plates = [['目标', '看懂英文论文<i>→</i><b>去日本出差</b>'], ['新词', '<b>+5</b><span class="en">pillow&ensp;shuttle&ensp;reservation …</span>'], ['今天的主题', '<b>到东京的第一晚</b>'], ['记住了', '<b>下周去日本出差</b>']].map(([name, inside], i) => ({ hit: B(8 + i), y: 336 + i * 146, node: el(root, 'plate', { left: 130, top: 336 + i * 146, width: 940, height: 122 }, `<em>${name}</em><p>${inside}</p>`) }));
  const card = el(root, 'card3', { left: 130, top: 560, width: 850, height: 280 }); picture(card, CAP + 'nudge.png', 850, { filter: 'drop-shadow(0 50px 80px rgb(0 0 0 / 60%))', borderRadius: 66 }); const answer = tap(card, 178, 226, B(20)), demo = demoMark(root);
  return (t) => {
    const come = land(t, 0, .48), away = go(t, B(22.8), B(23.5), 'in'); for (const line of lines) line(t); show(demo, go(t, .3, .8) * (1 - away)); show(wash, go(t, -.3, .5) * (1 - away)); light.add(1460, 540, 1500, .1, .36, 1, .5 * pulse(t, 0, .03, .6));
    rig.style.transform = `translateX(${(1 - come) * 700 + away * 500}px) rotateY(${mix(-30, -15, go(t, 0, B(24), 'soft')) + give(t, 0, 1) * 12}deg) rotateX(3deg)`; show(rig, go(t, -.45, -.25) * (1 - away));
    const letters = t < B(2) ? 0 : clamp(Math.floor((t - B(2)) / B(.5) + .001) + 1, 0, 8), swap = go(t, B(6) + .04, B(7) - .06), turn = go(t, B(14.4), B(15.2)); if (t < B(6)) phone.only(CHAT[letters]); else if (t < B(14.3)) phone.fade(CHAT[8], 'phone-chat-done', swap); else phone.fade('phone-chat-done', 'phone-nudge', turn); send(t); undo(t); answer(t);
    covers.forEach((cover, i) => show(cover, swap * (1 - go(t, plates[i].hit - .02, plates[i].hit + .1)) * (1 - turn)));
    for (const [i, { node, hit, y }] of plates.entries()) { const p = land(t, hit, .36), out = go(t, B(14) + i * .05, B(14.8) + i * .05, 'in'); show(node, go(t, hit - .36, hit - .2) * (1 - out)); node.style.transform = `translate(${mix(1000, 0, p) - out * 260}px,${mix((ROWS[i][1] * 1.13 + 200) - y, 0, p)}px) scale(${mix(.4, 1, p) + give(t, hit)})`; light.add(600, y + 61, 1300, .1, .36, 1, .5 * pulse(t, hit, .02, .55)); }
    const pop = land(t, B(17), .4), press = pulse(t, B(20), .04, .3); show(card, go(t, B(17) - .35, B(17) - .15) * (1 - away)); card.style.transform = `translate(${mix(900, 0, pop) - away * 200}px,${mix(90, 0, pop)}px) rotateY(${mix(-40, 9, pop)}deg) scale(${mix(.5, 1, pop) + give(t, B(17)) - press * .02})`; light.add(560, 700, 1500, .1, .36, 1, .6 * pulse(t, B(17), .02, .7) + .35 * press);
    light.add(1460, 640, 900, .1, .36, 1, .4 * pulse(t, B(6), .02, .5));
  };
}

/* ---------------------------------------------------------------- 0:52  How a new word is taught: it comes down four times, always in the same place, and every time something else has grown around it */
export function meeting(root, { light }) {
  const WORD = 'correlation', X = 960, TOP = 322, BIG = 156, SMALL = 52, FACE = { fontFamily: '"Noto Serif SC", serif', fontWeight: 500 }, ROWS = [[2, 582], [3, 690], [4, 798], [5, 906]];
  const title = type(root, '新词，<b>不硬背</b>。', { x: 960, y: 58, size: 108, align: 'center', at: T(0), until: B(7.2), out: .3 });
  const pen = document.createElement('canvas').getContext('2d'), wide = (text, size) => { pen.font = `500 ${size}px "Noto Serif SC"`; return pen.measureText(text).width; };
  const big = el(root, 'grown', { ...FACE, fontSize: BIG }, WORD), said = type(root, '/ˌkɒrəˈleɪʃən/　相关', { x: 960, y: 428, size: 40, weight: 500, align: 'center', name: 'quiet ipa', at: B(.6), until: B(6.9), out: .3, step: .012 });
  const half = wide(WORD, SMALL) / 2, plain = (text, right) => el(root, right ? 'around right' : 'around', { ...FACE, fontSize: SMALL }, text);
  const rows = [['短语', 'a strong', ''], ['例句', 'There is a weak', 'between height and income.'], ['构词', '<b>correlate</b><i>+</i><u>-ion</u>'], ['联想', '<u>cor</u><small>一起</small><i>+</i><b>relation</b><small>关系</small><i>→</i><small>两件事，一起变</small>']].map(([name, before, after], n) => {
    const [beat, y] = ROWS[n], hit = B(beat), whole = after === undefined; return { y, hit, whole, tag: el(root, 'kind', { left: 150, top: y }, name), word: el(root, 'grown', { ...FACE, fontSize: SMALL }, WORD), sides: whole ? [el(root, 'parts', { ...FACE, fontSize: SMALL }, before)] : [plain(before), plain(after, true)] };
  });
  const demo = demoMark(root), put_ = (node, x, y, k, align = '-50%') => { node.style.transform = `translate(${px(x)},${px(y)}) translate(${align},-50%) scale(${k.toFixed(4)})`; };
  return (t) => {
    title(t); said(t); const gone = go(t, B(7.2), B(7.85), 'in'); show(demo, go(t, 0, .4) * (1 - gone));
    // It was picked a moment ago, at the right of the last picture.
    const come = go(t, -.34, 0, 'in'); show(big, go(t, -.34, -.2) * (1 - gone)); put_(big, mix(1640, X, come), mix(712, TOP, come), mix(.30, 1, come) * (1 + give(t, 0, .05)));
    light.add(X, TOP, 1500, .10, .34, .95, .75 * pulse(t, 0, .03, .8)); light.add(X, TOP, 1300, .06, .2, .55, .30 * go(t, 0, .5) * (1 - gone));
    // The column in which the word always stands.
    const down = go(t, B(1.7), B(5), 'glide'); for (let i = 0; i < 60; i++) { const q = i / 59; if (q > down) break; light.add(X, mix(520, 960, q), 460, .10, .30, .80, .016 * (1 - gone)); }
    for (const [n, row] of rows.entries()) {
      const { y, hit, whole, tag, word, sides } = row, drop = land(t, hit, .30), on = go(t, hit - .30, hit - .22) * (1 - gone), out_ = go(t, hit + .02, hit + .42, 'out'), split = whole ? go(t, hit, hit + .16) : 0;
      show(word, on * (1 - split)); put_(word, X, mix(TOP, y, drop), mix(BIG / SMALL, 1, drop) * (1 + give(t, hit, .06))); word.style.opacity = on * (1 - split) * go(drop, .25, .75);
      show(tag, go(t, hit - .02, hit + .16) * (1 - gone)); tag.style.transform = `translate(${px((1 - out_) * -40)},0) translateY(-50%)`;
      if (whole) { show(sides[0], split * (1 - gone)); put_(sides[0], X, y, 1 + .03 * (1 - out_)); sides[0].style.letterSpacing = `${((1 - out_) * -.06).toFixed(4)}em`; }
      else for (const [m, node] of sides.entries()) { const way = m ? 1 : -1; show(node, out_ * (1 - gone)); node.style.filter = out_ < .98 ? `blur(${((1 - out_) * 9).toFixed(2)}px)` : 'none'; put_(node, X + way * (half + 15 + (1 - out_) * 90), y, 1, m ? '0%' : '-100%'); }
      light.add(X, y, 900, .16, .46, 1, .62 * pulse(t, hit, .02, .55)); if (t > hit - .3 && t < hit + .5) for (let i = 0; i < 46; i++) { const a = Math.sin(i * 71.3 + n * 9) * 43758.5, u = a - Math.floor(a), b = Math.sin(i * 23.9 + n * 5) * 24634.6, v = b - Math.floor(b), yy = mix(TOP, mix(TOP, y, drop), v); light.add(X + (u - .5) * mix(420, 250, v), yy, 3 + 3 * u, .5, .78, 1, .7 * Math.sin(drop * Math.PI * .9 + .2) * (1 - go(t, hit, hit + .4))); }
    }
  };
}

/* ---------------------------------------------------------------- 0:56  Which first, and when again */
export function order(root, { light }) {
  root.style.perspective = '1900px'; const next = random(31), CW = 232, CH = 178, Y = 418;
  const cards = [['evaluate', '快忘了', 0, 5], ['derive', '昨天错了', 0, 6], ['coherent', '该复习了', 0, 7], ['value', '专补你的弱点', 1, 9], ['hypothesis', '贴合你的目标', 1, 10], ['validate', '学过 valid', 1, 11], ['inference', '更常用', 1, 12]].map(([word, why, fresh, beat], slot) => {
    const node = el(root, fresh ? 'ticket fresh' : 'ticket', { left: 0, top: 0, width: CW, height: CH }, `<u>${slot + 1}</u><span>${word}</span>`), reason = el(root, fresh ? 'reason fresh' : 'reason', { left: 0, top: 0 }, why); return { node, reason, slot, fresh, hit: B(beat), x: 74 + slot * 254, a: next(), b: next(), c: next() };
  });
  // Dealt in no order at all.
  const mess = [4, 0, 6, 2, 5, 1, 3]; mess.forEach((slot, i) => { const card = cards[slot]; card.deal = B(i * .5); card.mx = 74 + i * 254; card.my = 742 + (card.a - .5) * 120; card.turn = (card.b - .5) * 34; });
  const lines = [type(root, '先背哪个？后背哪个？', { x: 960, y: 110, size: 118, align: 'center', at: T(1), until: B(3.5), out: .2 }), type(root, '<a>快忘的</a>，排最前面。', { x: 960, y: 110, size: 118, align: 'center', at: T(4), until: B(7.5), out: .2 }), type(root, '新词，<b>大模型来排</b>。', { x: 960, y: 110, size: 118, align: 'center', at: T(8), until: B(15.4), out: .24 }), type(root, '背什么、什么顺序，只为你规划。', { x: 960, y: 826, size: 56, weight: 500, align: 'center', name: 'quiet', at: T(13), until: B(15.6), step: .014 }), type(root, '哪天再见，<b>按记忆规律算</b>。', { x: 960, y: 110, size: 118, align: 'center', at: T(16), until: B(23.25), out: .24 })];
  const days = [['今天', 210, 17], ['明天', 470, 18], ['4 天后', 850, 19.5], ['9 天后', 1300, 21], ['21 天后', 1730, 23]].map(([name, x, beat]) => ({ x, hit: B(beat), node: el(root, 'day', { left: x - 150, top: 906, width: 300 }, name) })), GROUND = 868, rail = el(root, '', { left: days[0].x, top: GROUND, width: days.at(-1).x - days[0].x + 120, height: 3, background: 'linear-gradient(90deg, rgb(150 190 255 / 70%), rgb(150 190 255 / 20%))', transformOrigin: '0 50%' });
  const rider = el(root, 'rider', { left: 0, top: 0 }, 'evaluate'), demo = demoMark(root), at = (t) => { const i = Math.max(0, days.findLastIndex((d) => t >= d.hit)), a = days[i], b = days[i + 1]; if (!b || t < a.hit) return [a.x, 0]; const k = clamp((t - a.hit) / (b.hit - a.hit)); return [mix(a.x, b.x, k), 4 * k * (1 - k) * (b.x - a.x) * .62]; };
  return (t) => {
    for (const line of lines) line(t); const pack = go(t, B(14.2), B(16), 'glide'), away = go(t, B(23.3), B(23.8)); show(demo, go(t, .4, .9) * (1 - away));
    for (const card of cards) {
      const drop = land(t, card.deal, .4), sort = go(t, card.hit - .42, card.hit, 'in'), lift = Math.sin(sort * Math.PI), x = mix(card.mx, card.x, sort), y = mix(card.my, Y, sort) - lift * 60 - pack * 150, k = mix(mix(1, 1.0, sort), .74, pack), wait = t > B(4) && t < card.hit - .42 ? .45 : 1;
      show(card.node, go(t, card.deal - .3, card.deal - .1) * mix(1, wait, go(t, B(3.9), B(4.4))) * mix(1, .5, pack) * (1 - go(t, B(16.2), B(17)) * .9) * (1 - away)); card.node.style.zIndex = lift > .02 ? 20 : card.slot; card.node.style.transform = `translate(${px(960 + (x + CW / 2 - 960) * mix(1, .8, pack) - CW / 2)},${px(y - (1 - drop) * 760)}) translateZ(${lift * 260}px) rotateZ(${card.turn * (1 - sort) + (1 - drop) * 30}deg) rotateY(${lift * -26}deg) scale(${k + give(t, card.deal) + give(t, card.hit)})`;
      card.node.style.setProperty('--on', go(t, card.hit - .04, card.hit + .08)); const said = go(t, card.hit - .02, card.hit + .18, 'out') * (1 - go(t, B(14), B(14.8))); show(card.reason, said); card.reason.style.transform = `translate(${px(x + CW / 2)},${px(Y + CH + 46 - (1 - said) * 26)}) translateX(-50%)`;
      const [r, g, b] = card.fresh ? HUES.blue : HUES.amber; light.add(card.x + CW / 2, Y + CH / 2, 780, r, g, b, .42 * pulse(t, card.hit, .02, .6)); light.add(card.mx + CW / 2, card.my + CH / 2, 560, .2, .4, .9, .24 * pulse(t, card.deal, .02, .4));
    }
    // One word on its way: every time it is remembered, the next jump is longer.
    const run = go(t, B(16), B(17)); rail.style.transform = `scaleX(${run * go(t, B(16), B(23.4), 'line') * .55 + run * .45})`; show(rail, run * (1 - away)); const [x, y] = at(t), on = go(t, B(16.3), B(17)) * (1 - away);
    for (const day of days) { const p = go(t, day.hit - .02, day.hit + .3, 'spring'); show(day.node, go(t, day.hit - .02, day.hit + .1) * (1 - away)); day.node.style.transform = `translateY(${(1 - p) * 36}px)`; light.add(day.x, GROUND + 2, 620, .2, .5, 1, .7 * pulse(t, day.hit, .02, .7)); light.add(day.x, GROUND + 2, 40, .7, .88, 1, go(t, day.hit, day.hit + .06) * (1 - away)); if (t > day.hit && t < day.hit + .7) { const q = go(t, day.hit, day.hit + .7, 'out'); for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; light.add(day.x + Math.cos(a) * 150 * q, GROUND + Math.sin(a) * 34 * q, 3, .5, .78, 1, (1 - q) * .8); } } }
    if (t > B(17)) { const step = 1 / 240; for (let s = B(17); s < t; s += step * 2) { const [u, v] = at(s), age = t - s; light.add(u, GROUND - v - 6, 5.4, .4, .7, 1, .95 * clamp(1.3 - age * .12) * (1 - away)); } }
    const drop = go(t, B(16.2), B(17), 'in'), ry = t < B(17) ? mix(420, 0, drop) : y; light.add(x, GROUND - ry - 6, 300, .2, .5, 1, .6 * on); light.add(x, GROUND - ry - 6, 40, 1, 1, 1, on); show(rider, on); rider.style.transform = `translate(${px(x)},${px(GROUND - ry - 100)}) translateX(-50%)`;
  };
}

/* ---------------------------------------------------------------- 1:36  A lesson, screen by screen */
const STEPS = [['phone-home', '今天的课，<b>排好了</b>。', [195, 426]], ['phone-study', '新词，先看一眼。', [274, 426]], ['phone-try', '隔几张，再考你。', [274, 415]], ['phone-article', '用你背的词，写一篇。', [170, 500]], ['phone-quiz', '读懂了吗？<b>点一下</b>。', [190, 246], 'phone-quiz-right'], ['phone-talk', '聊几句，<b>它先开口</b>。', [150, 236]], ['phone-fix', '写错的，<b>当场改</b>。', [170, 640]], ['phone-listen', '没空看？<b>听着学</b>。', [195, 632]]];
export function hands(root, { light }) {
  root.style.perspective = '2300px'; const phones = STEPS.map(([name, , where, then], i) => { const rig = el(root, 'card3', { left: 960 - 196, top: 210, width: 392, height: 810 }), phone = handset(rig, 810, then ? [name, then] : [name]); return { rig, phone, name, then, i, finger: tap(rig, ...phone.spot(...where), B(5 + i * 2)) }; });
  const lines = [type(root, '每天一堂课，<b>它替你排好</b>。', { x: 960, y: 56, size: 100, align: 'center', at: T(1), until: B(3.45), out: .2 }), ...STEPS.map(([, text], i) => type(root, text, { x: 960, y: 56, size: 100, align: 'center', at: T(4 + i * 2), until: B(5.5 + i * 2), step: .012, time: .5, out: .2 })), type(root, '做完一步，下一步就在手边。', { x: 960, y: 56, size: 100, align: 'center', at: T(20.5), until: B(23), out: .3 })], demo = demoMark(root);
  return (t) => {
    for (const line of lines) line(t); const away = go(t, B(23), B(23.6), 'in'), wide = go(t, B(19.4), B(20) + .12, 'glide'); show(demo, go(t, .4, .9) * (1 - away));
    let pos = 0; for (let i = 1; i < 8; i++) pos += go(t, B(4 + i * 2) - .22, B(4 + i * 2) + .09, 'glide'); const first = land(t, 0, .48);
    for (const { rig, phone, name, then, i, finger } of phones) {
      const d = mix(i - pos, i - 3.5, wide), near = Math.exp(-((i - pos) ** 2) * 3.2), k = mix(mix(.74, 1, near), .56, wide), x = d * mix(500, 234, wide), press = pulse(t, B(5 + i * 2), .04, .3) * (1 - wide), enter = i ? go(t, B(2.4) + i * .04, B(3.6) + i * .04, 'out') : first;
      show(rig, mix(mix(.34, 1, near), 1, wide) * go(t, i ? B(2.4) : -.45, i ? B(3.4) : -.2) * (Math.abs(x) > 1350 ? 0 : 1) * (1 - away)); rig.style.zIndex = Math.round(100 - Math.abs(d) * 10); rig.style.transform = `translate(${x}px,${(1 - enter) * 620 + mix(0, 34 * Math.cos(d * .5), wide)}px) translateZ(${mix(-Math.min(3, Math.abs(d)) * 150, 0, wide)}px) rotateY(${clamp(-d * 20, -38, 38) * (1 - wide)}deg) scale(${k - press * .012 + (i ? 0 : give(t, 0))})`;
      if (then) phone.fade(name, then, go(t, B(5 + i * 2) + .02, B(5 + i * 2) + .12)); finger(t);
    }
    light.add(960, 600, 1700, .06, .2, .55, .3 * go(t, B(1), B(3)) * (1 - away)); light.add(960, 600, 1500, .1, .36, 1, .55 * pulse(t, 0, .03, .6)); for (let i = 0; i < 8; i++) { light.add(960, 620, 1300, .12, .38, 1, .34 * pulse(t, B(4 + i * 2), .04, .5)); } light.add(960, 620, 2100, .14, .4, 1, .7 * pulse(t, B(20), .05, .9));
  };
}

/* ---------------------------------------------------------------- 2:08  The same app, two people */
export function paths(root, { light }) {
  const next = random(5), GAP = 760, SIDE = 424, ZOOM = 1.2, box = (inside, name, w, h) => ({ node: el(root, name, { left: -w / 2, top: -h / 2, width: w, height: h }, inside), w, h });
  const heads = ['你', '朋友'].map((name) => el(root, 'who', { left: -200, top: 0, width: 400 }, name));
  const put2 = (row, side, dx, hit, hue, item) => ({ row, side, dx, hit: B(hit), hue, ...item });
  const chip = (word, hot) => box(word, hot ? 'chip2 ' + hot : 'chip2', 208, 116);
  const items = [
    put2(0, -1, 0, 2, 'rose', box('<em>evaluate</em><p class="en bad">evacuate</p><small>14 次里，写错 9 次</small>', 'plate2', 620, 236)), put2(0, 1, 0, 2.5, 'rose', box('<em>assumption</em><p class="en bad">assump<span>____</span></p><small>-tion 结尾，总想不起来</small>', 'plate2', 620, 236)),
    put2(1, -1, 0, 6, 'blue', { ...box('', 'bare', 660, 149), picture: 'tip-you' }), put2(1, 1, 0, 6.5, 'amber', { ...box('', 'bare', 660, 97), picture: 'tip-friend' }),
    ...[['robust', '', 'robust', ''], ['paradigm', '', 'conclusion', 'hot2'], ['value', 'hot', 'notion', '']].flatMap(([a, ha, b, hb], i) => [put2(2, -1, -222 + i * 222, 10 + i, 'blue', { ...chip(a, ha), small: true }), put2(2, 1, -222 + i * 222, 10.5 + i, 'amber', { ...chip(b, hb), small: true })]),
    put2(3, -1, 0, 14, 'blue', box('Engineers <b>evaluate</b> each bridge before the rain begins.', 'story', 660, 206)), put2(3, 1, 0, 14.5, 'amber', box('Their first <i>assumption</i> was wrong, and the river knew it.', 'story', 660, 206)),
  ];
  for (const item of items) if (item.picture) picture(item.node, CAP + item.picture + '.png', 660, { left: 0, top: 0, borderRadius: 38 });
  const lines = [['今天错在哪，', 1, 4.5], ['明天就<b>怎么练</b>。', 5, 8.5], ['新词，<b>跟着换</b>。', 9, 12.5], ['文章，<b>跟着换</b>。', 13, 17.4], ['同一个 App，<b>两条路</b>。', 19, 23]].map(([text, a, b]) => type(root, text, { x: 960, y: 70, size: 116, align: 'center', at: T(a), until: B(b), step: .024, out: .24 })), demo = demoMark(root);
  const sparks = Array.from({ length: 1500 }, () => [next(), next(), next()]), bend = (v, side) => side * (58 * Math.sin(v * .0047 + 1.2) + 30 * Math.sin(v * .0113));
  return (t) => {
    for (const line of lines) line(t); const away = go(t, B(23), B(23.7)), out = go(t, B(17.6), B(20), 'glide'), split = go(t, .02, B(2), 'glide'), scroll = (go(t, B(4.3), B(5.7), 'glide') + go(t, B(8.3), B(9.7), 'glide') + go(t, B(12.3), B(13.7), 'glide')) * GAP; show(demo, go(t, 1, 1.5) * (1 - away));
    // Along the way: `v` counts pixels of the road. Near, it runs past; at the end the whole road is in the picture.
    const Y = (v) => mix(650 + v - scroll, 352 + (v + 170) * .222, out), X = (v, side) => 960 + side * mix(SIDE, 330, out) * split + bend(v, side) * split * mix(1, .5, out), size = mix(ZOOM, .74, out);
    for (const [i, head] of heads.entries()) { const side = i ? 1 : -1; show(head, go(t, B(1.6), B(2.3)) * (1 - away)); head.style.transform = `translate(${px(960 + side * mix(SIDE, 730, out))},${px(mix(262, 560, out))}) scale(${mix(1, 1.15, out)})`; head.style.color = i ? '#ffc98d' : '#9ccbff'; }
    for (const { node, row, side, dx, hit, hue, small } of items) { const p = land(t, hit, .3), y = Y(row * GAP), x = 960 + side * mix(SIDE, 330, out) + dx * size; show(node, go(t, hit - .24, hit - .06) * (1 - away) * mix(clamp((y - 330) / 160), 1, out)); node.style.transform = `translate(${px(x + (1 - p) * side * 280)},${px(y)}) scale(${size * (mix(.86, 1, p) + give(t, hit, .03))})`; light.add(x, y, (small ? 520 : 1000) * mix(1, .6, out), ...HUES[hue], .45 * pulse(t, hit, .02, .55)); }
    const reach = mix(-200, 3 * GAP + 700, go(t, 0, B(14), 'line')), free = (v) => { const row = Math.round(v / GAP); if (out < .5 && Math.abs(Y(v) - 292) < 38) return false; return row < 0 || row > 3 || t < items.find((it) => it.row === row).hit - .2 || Math.abs(v - row * GAP) > mix(150, 330, out); };
    for (const side of [-1, 1]) {
      const [r, g, b] = HUES[side < 0 ? 'blue' : 'amber'], from = mix(scroll - 720, -700, out), to = mix(Math.min(reach, scroll + 520), 3 * GAP + 760, out);
      for (let v = from; v < to; v += mix(3.2, 10, out)) if (free(v)) light.add(X(v, side), Y(v), mix(9, 7, out), r, g, b, .30 * (1 - away) * go(t, 0, .3));
      for (const [a, c, d] of sparks.slice(side < 0 ? 0 : 750, side < 0 ? 750 : 1500)) { const v = mix(scroll - 700, -700, out) + ((a + t * (.10 + .12 * c)) % 1) * mix(1240, 3800, out); if (v < to && free(v)) light.add(X(v, side) + (d - .5) * mix(70, 34, out), Y(v), 2.2 + 3.8 * c, mix(r, 1, .45), mix(g, 1, .45), mix(b, 1, .45), .9 * (1 - away) * split * go(c, 0, .3)); }
      const lead = Math.min(reach, scroll - 210), glow = (1 - away) * go(t, 0, .1); globe(light, mix(960 + side * 26 * split, X(lead, side), split), mix(mix(540, Y(lead), split), Y(3 * GAP + 620), out), mix(.62, .3, split), glow, HUES[side < 0 ? 'blue' : 'amber'], t);
    }
    light.add(960, 540, 1900, .5, .65, 1, 1.0 * pulse(t, 0.02, .02, .7)); light.add(960, 620, 2000, .2, .36, .8, .5 * pulse(t, B(20), .1, 1));
  };
}

/* ---------------------------------------------------------------- 2:24  Any model, by your own key */
export function api(root, { light }) {
  root.style.perspective = '2100px'; const rig = el(root, 'card3', { left: 1226, top: 52, width: 472, height: 976 }), phone = handset(rig, 976, ['phone-api-0', ...KEYS, 'phone-api-name', 'phone-api-on']), press = tap(rig, ...phone.spot(195, 599), B(10));
  const wash = el(root, '', { left: 900, top: -120, width: 1200, height: 1300, background: 'radial-gradient(closest-side, rgb(38 104 214 / 34%), rgb(22 62 150 / 12%) 55%, transparent)' }), won = el(root, '', { left: 900, top: -120, width: 1200, height: 1300, background: 'radial-gradient(closest-side, rgb(40 190 120 / 34%), rgb(20 110 70 / 12%) 55%, transparent)' }); root.prepend(wash, won);
  const lines = [type(root, '大模型，\n<b>你自己选</b>。', { x: 130, y: 150, size: 150, at: T(.5), until: B(10.35), line: 1.28, out: .22 }), type(root, '填上密钥，\n<b>它就开工</b>。', { x: 130, y: 150, size: 150, at: T(11), until: B(15.3), line: 1.28 }), type(root, '密钥加密存在手机里，只发给你选的那家服务。', { x: 138, y: 918, size: 40, weight: 500, name: 'quiet', at: T(13), until: B(15.3), step: .012 })];
  const chips = ['DeepSeek', 'OpenAI', 'Claude', 'Gemini', '其他兼容接口'].map((name, i) => ({ hit: B(2 + i * .5), x: [130, 470, 780, 130, 440][i], y: [610, 610, 610, 738, 738][i], node: el(root, i ? 'maker' : 'maker chosen', { left: [130, 470, 780, 130, 440][i], top: [610, 610, 610, 738, 738][i] }, name) })), demo = demoMark(root);
  return (t) => {
    for (const line of lines) line(t); const come = land(t, 0, .48), away = go(t, B(15.3), B(16), 'in'), on = go(t, B(11) - .02, B(11) + .1); show(demo, go(t, .3, .8) * (1 - away)); show(wash, go(t, -.3, .5) * (1 - away) * (1 - on)); show(won, on * (1 - away)); light.add(1460, 540, 1500, .1, .36, 1, .5 * pulse(t, 0, .03, .6));
    rig.style.transform = `translateX(${(1 - come) * 700 + away * 500}px) rotateY(${mix(-30, -14, go(t, 0, B(16), 'soft'))}deg) rotateX(3deg) scale(${1 + give(t, B(11), .02)})`; show(rig, go(t, -.45, -.25) * (1 - away));
    const dots = t < B(6) ? 0 : clamp(Math.floor((t - B(6)) / B(.25) + .001) + 1, 0, 8); if (t < B(8)) phone.only(dots ? KEYS[dots - 1] : 'phone-api-0'); else if (t < B(11) - .1) phone.only('phone-api-name'); else phone.fade('phone-api-name', 'phone-api-on', on); press(t);
    for (const [i, { node, hit, x, y }] of chips.entries()) { const p = land(t, hit, .3), pick = i ? 0 : go(t, B(5), B(5) + .12); show(node, go(t, hit - .25, hit - .08) * mix(1, i ? .4 : 1, go(t, B(5), B(5.4))) * (1 - away)); node.style.transform = `translateY(${(1 - p) * 190}px) scale(${mix(.8, 1, p) + give(t, hit) + pick * .05})`; node.style.setProperty('--on', pick); light.add(x + 140, y + 46, 560, .1, .36, 1, .34 * pulse(t, hit, .02, .5)); }
    light.add(1462, 660, 1500, .1, .9, .5, .7 * pulse(t, B(11), .03, .9)); light.add(1462, 760, 700, .1, .36, 1, .5 * pulse(t, B(10), .02, .4));
  };
}

/* ---------------------------------------------------------------- 3:14  Later: not only English. One light: the word for a friend, then the same word in five more languages */
const HAN = '"Noto Sans SC"', TONGUES = [['friend', '英语', 0, HAN, [.36, .66, 1], 320, 350], ['友だち', '日语', 4, HAN, [1, .45, .55], 1600, 350], ['친구', '韩语', 6, '"NanumGothic", "Malgun Gothic"', [.68, .52, 1], 1600, 590], ['ami', '法语', 8, HAN, [.35, .92, .68], 320, 590], ['amigo', '西班牙语', 10, HAN, [1, .66, .28], 320, 830], ['朋友', '粤语 pang4 jau5', 13, HAN, [1, .84, .42], 1600, 830]];
export function tongues(root, { light }) {
  const next = random(41), SIZE = 284, X = 960, Y = 560, MANY = 5200, rgb = ([r, g, b]) => `rgb(${r * 255},${g * 255},${b * 255})`, pen = document.createElement('canvas').getContext('2d');
  const all = TONGUES.map(([text, name, beat, font, hue, sx, sy], i) => {
    pen.font = `800 ${SIZE}px ${font}`; const m = pen.measureText(text), base = Y + SIZE * .34, rise = (SIZE - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent, points = shape(text, `800 ${SIZE}px ${font}`, X, base, 3.4, next);
    const node = el(root, 'tongue', { fontSize: SIZE, fontFamily: font, width: m.width, height: SIZE, transformOrigin: '0 0' }); el(node, 'face', { backgroundImage: `linear-gradient(180deg,#fff 12%,${rgb(hue)} 96%)` }, text); const of = el(node, 'of', { left: m.width / 2, top: SIZE * 1.16, transform: 'translateX(-50%)' }, name);
    return { hue, sx, sy, node, of, hit: B(beat), top: base - rise, wide: m.width, points, to: i + 1 < TONGUES.length ? B(TONGUES[i + 1][2]) : 1e9 };
  });
  const dust = Array.from({ length: MANY }, () => ({ a: next(), b: next(), c: next(), at: all.map(({ points }) => points[Math.floor(next() * points.length)]) }));
  const lines = [type(root, '以后，<b>不止英语</b>。', { x: 960, y: 66, size: 108, align: 'center', at: T(1), until: B(11.3) }), type(root, '甚至，<a>粤语</a>。', { x: 960, y: 66, size: 108, align: 'center', at: T(12), until: B(14.7), out: .3 }), type(root, '学一门语言，<b>遇一位知音</b>。', { x: 960, y: 526, size: 72, align: 'center', at: T(15.5), until: B(18.7), out: .3 }), type(root, '预告　现在只支持英语，其他语言还在计划中', { x: 960, y: 992, size: 36, weight: 500, align: 'center', name: 'quiet', at: B(2), until: B(18.6), step: .008 })];
  return (t) => {
    for (const line of lines) line(t); const gone = go(t, B(18.2), B(20) - .06, 'in');
    // Each word stands in the middle for its beats, then makes room and stays at the edge.
    for (const [i, w] of all.entries()) {
      const off = i < 5 ? go(t, w.to - B(1.1), w.to - .06, 'glide') : go(t, B(14.4), B(15.4), 'glide'), k = mix(1, .42, off), cx = mix(mix(X, w.sx, off), X, gone), cy = mix(mix(Y, w.sy, off), Y, gone), on = i ? go(t, w.hit - .05, w.hit + .10) : go(t, -.28, .1), s = k * mix(1, .1, gone) * (1 + give(t, w.hit, .03));
      show(w.node, on * (1 - go(t, B(19.3), B(19.85)))); w.node.style.transform = `translate(${px(cx - w.wide / 2 * s)},${px(cy + (w.top - Y) * s)}) scale(${s.toFixed(4)})`; w.of.style.opacity = go(t, w.hit + .12, w.hit + .5);
      const [r, g, b] = w.hue, flash = pulse(t, w.hit, .05, .8); light.add(X, Y, 1800, r * .3, g * .3, b * .34, 1.1 * flash); light.add(cx, cy, 900 * k, r * .3, g * .3, b * .34, .34 * on * (1 - gone));
    }
    // The light itself: out of one word and into the next, in less than half a second.
    if (t < B(14.4)) {
      let i = 0; while (i < 5 && t >= all[i + 1].hit - .42) i++;
      const w = all[i], from = all[Math.max(0, i - 1)], lit = pulse(t, w.hit, .04, .55), hush = 1 - go(t, B(13.9), B(14.4));
      for (const p of dust) {
        const [x1, y1] = p.at[Math.max(0, i - 1)], [x2, y2] = p.at[i], q = i ? go(t, w.hit - .42 + p.a * .10, w.hit - .02 + p.a * .03, 'glide') : go(t, -.3, .12 + p.a * .2, 'out'), arc = Math.sin(q * Math.PI), a = p.c * 6.283, sx = i ? x1 : X + Math.cos(a) * 700 * (.3 + p.b), sy = i ? y1 : Y + Math.sin(a) * 420 * (.3 + p.b), x = mix(sx, x2, q) + Math.cos(a) * arc * 240 * (p.b - .2), y = mix(sy, y2, q) + Math.sin(a) * arc * 190 * (p.b - .2);
        const h = [0, 1, 2].map((n) => mix(from.hue[n], w.hue[n], q)), rest = t > w.hit ? 1 - .62 * go(t, w.hit, w.hit + .45) : 1, leave = i < 5 ? 1 - go(t, w.to - B(1.1), w.to - B(.9)) : 1, power = (t < w.hit ? .55 + .5 * arc : .75 * rest * leave) * hush * (1 + lit) * (.5 + .8 * p.c);
        light.add(x + Math.sin(t * 2 + p.a * 40) * 1.6, y + Math.cos(t * 1.7 + p.b * 40) * 1.6, 2.6 + 3.2 * p.b * p.b, mix(h[0], 1, .25), mix(h[1], 1, .25), mix(h[2], 1, .25), power);
      }
    }
    // Everything runs together into one point: the Agent.
    if (t > B(17.8)) for (const [n, p] of dust.entries()) { if (n % 3) continue; const w = all[n / 3 % 6], q = go(t, B(18) + p.a * .25, B(19.7) + p.b * .1, 'in'), sx = w.sx + (p.b - .5) * w.wide * .5, sy = w.sy + (p.c - .5) * 110, d = Math.sin(q * Math.PI) * (p.a - .5) * 260; light.add(mix(sx, X, q) - (Y - sy) / 700 * d, mix(sy, Y, q) + (X - sx) / 700 * d, 3 + 3 * p.b, mix(w.hue[0], .6, q), mix(w.hue[1], .8, q), mix(w.hue[2], 1, q), go(t, B(17.8), B(18.4)) * (.5 + .6 * p.c)); }
    light.orb(X, mix(Y, 540, gone), mix(.1, .42, gone), go(t, B(18.6), B(19.8)), t);
  };
}
