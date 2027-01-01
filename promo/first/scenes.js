import { clamp, el, go, H, mix, picture, pulse, put, px, random, show, tap, type, W } from './kit.js';
import { createPhone } from './phone-web.js';
import { late, LATE_PICTURES } from './scenes-late.js';
import { api, hands, meeting, motto, NEW_PICTURES, order, paths, prologue, talk, tongues } from './scenes-new.js';
import { cast, CAST_PICTURES } from './scenes-cast.js';
import { BEAT } from './timeline.js';

const CAP = '/cap/', shots = (name, count) => Array.from({ length: count }, (_, i) => `${CAP}${name}-${i}.png`);
export const PICTURES = [...shots('type', 9), ...shots('again', 9), ...shots('deck', 10), ...['wrong', 'right', 'add-card', 'article-card', 'gloss'].map((name) => CAP + name + '.png'), ...LATE_PICTURES, ...NEW_PICTURES, ...CAST_PICTURES];

const PAGE_ONE = 'evaluate analyze evidence derive coherent mitigate assume inherent robust notion imply subtle whereas premise dilemma fragile sustain perceive abstract conceive distinct profound allocate converge empirical plausible reluctant tentative undermine vulnerable reconcile rationale skeptical arbitrary deliberate elaborate exemplify facilitate hypothesis implement innovative legitimate manipulate negligible paradigm preliminary prevalent redundant scrutiny simulate spectrum subsequent substitute synthesis terminate trajectory transition ultimate validate'.split(' ');
const PAGE_TWO = 'accumulate adjacent advocate ambiguous analogy anticipate apparent bias clarify coincide compel comply component comprise concise conform consensus constrain contend context contradict criteria crucial decline deduce defer denote deviate diminish discern discrete dispute diverse dominant drastic emerge emphasize encounter enhance entail equate erode evoke exceed exclude exert exploit fluctuate foster framework fulfill hinder identify impose incentive infer inhibit insight integral intrinsic'.split(' ');

/** 0–10 s. A word that was learnt falls apart; everyone forgets different ones, and the word book never notices. */
function forgetting(root, { light }) {
  const canvas = document.createElement('canvas'); canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; root.append(canvas); const c = canvas.getContext('2d'); c.scale(devicePixelRatio, devicePixelRatio);
  const font = '500 316px "Noto Serif SC"', word = 'evaluate', next = random(11); c.font = font; c.letterSpacing = '-6px';
  const full = c.measureText(word).width, left = (W - full) / 2, base = 628, letters = [...word].map((letter, i) => ({ letter, x: left + c.measureText(word.slice(0, i)).width, w: c.measureText(letter).width }));
  // Dust with the exact shape of the letters.
  const probe = document.createElement('canvas'); probe.width = W; probe.height = H; const pc = probe.getContext('2d', { willReadFrequently: true }); pc.font = font; pc.fillStyle = '#fff'; letters.forEach((l) => pc.fillText(l.letter, l.x, base));
  const map = pc.getImageData(0, 0, W, H).data, dust = [];
  for (let y = 300; y < 760; y += 2.2) for (let x = 0; x < W; x += 2.2) { const jx = x + next() * 2.2, jy = y + next() * 2.2; if (map[(Math.floor(jy) * W + Math.floor(jx)) * 4 + 3] > 130) { const i = Math.max(0, letters.findLastIndex((l) => jx >= l.x)); dust.push({ x: jx, y: jy, i, a: next(), b: next(), c: next(), d: next() }); } }
  const leaves = (i) => 2.12 + (7 - i) * .085;
  const lines = [type(root, '你背过它。', { x: 960, y: 790, size: 60, weight: 500, align: 'center', at: .62, until: 2.02 }), type(root, '又忘了。', { x: 960, y: 790, size: 60, weight: 500, align: 'center', at: 2.62, until: 3.72 })];

  // Three readers, one book.
  const world = el(root, 'card3', { left: 0, top: 0, width: W, height: H, transformOrigin: '50% 56%' }); root.style.perspective = '1700px';
  const pages = [-1, 0, 1].map((side, index) => {
    const page = el(world, 'page', { left: 960 + side * 610 - 285, top: 330, width: 570, height: 690 }), forget = random(40 + index), sheets = [PAGE_ONE, PAGE_TWO].map((list, k) => {
      const sheet = el(page, '', { left: 0, top: 0, width: 570, height: 690 }); el(sheet, 'number', { left: 40, top: 34 }, `第 ${12 + k} 页`);
      return { sheet, words: list.map((text, i) => { const node = el(sheet, 'word', { left: 40 + (i % 4) * 132, top: 84 + Math.floor(i / 4) * 38.6, fontSize: 21 }, text); return { node, lost: forget() < .42 && !(index === 1 && i === 0), when: 5.0 + forget() * 1.5 }; }) };
    });
    return { page, side, sheets };
  });
  pages[1].sheets[0].words[0].lost = true;
  lines.push(type(root, '每个人忘的，都不一样。', { x: 960, y: 128, size: 88, align: 'center', at: 4.75, until: 6.85 }), type(root, '单词书，却永远是同一页。', { x: 960, y: 128, size: 88, align: 'center', at: 7.2, until: 8.75 }));
  const place = (t) => {
    const back = go(t, 4.0, 5.7, 'glide'), fold = go(t, 8.55, 9.75, 'soft'), turn = go(t, 6.96, 7.6, 'glide');
    world.style.transform = `translateZ(${mix(1150, 0, back) + 60 * go(t, 5.5, 9)}px) translateY(${mix(120, 0, back)}px)`;
    for (const { page, side, sheets } of pages) {
      show(page, go(t, side ? 4.35 : 4.0, side ? 5.4 : 4.5) * (1 - go(t, 8.5, 9.0))); page.style.transform = `translateX(${side * (1 - back) * 420 - side * fold * 90}px) translateZ(${-Math.abs(side) * 90}px) rotateY(${-side * 17}deg) scale(${1 - fold * .12})`;
      sheets[0].sheet.style.transform = `translateX(${-turn * 600}px)`; sheets[1].sheet.style.transform = `translateX(${(1 - turn) * 600}px)`;
      for (const { node, lost, when } of sheets[0].words) { const gone = lost ? go(t, when, when + .5, 'soft') : 0, flash = lost ? pulse(t, when, .1, .55) : 0; node.style.color = `rgb(${mix(mix(222, 58, gone), 255, flash)},${mix(mix(229, 64, gone), 180, flash)},${mix(mix(242, 78, gone), 94, flash)})`; }
      for (const { node } of sheets[1].words) node.style.color = '#dee5f2';
    }
  };
  // Where the words stand when they fold into a single light.
  root.style.display = 'block'; place(8.6); const gather = random(77), sparks = pages.flatMap(({ sheets }) => sheets[1].words.flatMap(({ node }) => { const box = node.getBoundingClientRect(); return Array.from({ length: 26 }, () => ({ x: box.x + gather() * box.width, y: box.y + gather() * box.height, a: gather(), b: gather() })); }));
  return (t) => {
    c.clearRect(0, 0, W, H); const zoom = 1 + .05 * go(t, 0, 4, 'line');
    c.save(); c.translate(960, 540); c.scale(zoom, zoom); c.translate(-960, -540); c.font = font; const paint = c.createLinearGradient(0, 400, 0, 640); paint.addColorStop(0, '#ffffff'); paint.addColorStop(1, '#aeb9cc'); c.fillStyle = paint;
    letters.forEach((l, i) => { const come = go(t, .1 + i * .045, 1.15 + i * .045, 'out'), leave = go(t, leaves(i), leaves(i) + .42), blur = (1 - come) * 34 + leave * 10; c.globalAlpha = come * (1 - leave); c.filter = blur > .3 ? `blur(${(blur * devicePixelRatio).toFixed(1)}px)` : 'none'; if (c.globalAlpha > .003) c.fillText(l.letter, l.x, base + (1 - come) * 46); });
    c.restore();
    for (const p of dust) {
      const start = leaves(p.i) + p.a * .55, age = t - start; if (age < -.05 || t > 5) continue;
      const k = clamp(age / (1.5 + p.b * 1.1)); if (k >= 1) continue; const e = 1 - (1 - k) ** 2.2, wave = Math.sin(p.x * .011 + t * 1.6) + Math.sin(p.y * .017 - t * 1.1 + p.d * 5);
      const x = 960 + (p.x - 960) * zoom + e * (150 + 420 * p.c) * (p.c > .5 ? 1 : .55) + wave * 34 * e, y = 540 + (p.y - 540) * zoom - e * (60 + 330 * p.d) + Math.cos(p.x * .013 + t * 1.3) * 42 * e, warm = p.d > .9 ? 1 : 0, fade = (1 - k) ** 1.5 * go(age, -.05, .12);
      light.add(x, y, 2.6 + 4.6 * p.b * p.b * (1 - k * .6), warm ? 1 : mix(.8, .36, k), warm ? .62 : mix(.9, .62, k), warm ? .24 : 1, fade * (.62 + .6 * p.c));
    }
    light.add(960, 540, 1700, .05, .11, .26, .16 * go(t, 0, 1.6) * (1 - go(t, 2.6, 4.2)));
    world.style.display = t > 3.9 ? 'block' : 'none'; if (t > 3.9) place(t);
    for (const line of lines) line(t);
    if (t > 8.45) for (const p of sparks) { const k = go(t, 8.5 + p.a * .35, 9.35 + p.a * .4 + p.b * .12, 'glide'), a = go(t, 8.5, 8.8) * (1 - go(k, .97, 1) * .75), bend = Math.sin(k * Math.PI) * (p.b - .5) * 420; const dx = 960 - p.x, dy = 540 - p.y, d = Math.hypot(dx, dy) || 1; light.add(p.x + dx * k - dy / d * bend, p.y + dy * k + dx / d * bend, 2.6 + 3.6 * p.b, .62, .82, 1, a); }
    light.orb(960, 540, mix(.2, .82, go(t, 9.1, 9.8, 'out')), go(t, 8.95, 9.75), t);
  };
}

/** 10–17.5 s. The light becomes a phone. */
async function reveal(root, { light, draft }) {
  const glow = el(root, '', { left: 860, top: -160, width: 1300, height: 1400, background: 'radial-gradient(closest-side, rgb(38 104 214 / 42%), rgb(22 62 150 / 16%) 52%, transparent)' });
  const canvas = document.createElement('canvas'); canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; root.append(canvas);
  const draw = await createPhone(canvas, 'reveal', ['/tex/phone-home.png']);
  const lines = [type(root, 'Lexis<c>子期</c>', { x: 150, y: 318, size: 214, weight: 700, at: 13.75, until: 17.05, step: .06, space: '-.045em' }), type(root, '会<b>听</b>、会<b>动手</b>、会<b>进化</b>的\n背单词 Agent', { x: 160, y: 590, size: 66, weight: 600, at: 14.3, until: 17.1, line: 1.42 })];
  return (t) => {
    const f = (t - 10) * 60, away = go(t, 17.0, 17.5, 'in');
    draw(f, draft ? 40 : (f < 185 ? 1024 : 448) / (devicePixelRatio > 1 ? 2.8 : 1) | 0);
    canvas.style.opacity = go(t, 10.15, 10.9) * (1 - away); canvas.style.transform = `scale(${1 + away * .16})`; canvas.style.filter = away > .01 ? `blur(${away * 16}px)` : 'none';
    show(glow, go(t, 12.9, 14.1) * (1 - away));
    // The point of light runs along the edge and is gone.
    const run = go(t, 10, 11.5, 'glide'); light.orb(mix(960, 1010, run), mix(540, -160, run), mix(.82, .4, run), 1 - go(t, 10.7, 11.4), t);
    light.add(1360, 520, 1500, .06, .17, .42, .22 * go(t, 12.95, 14.0) * (1 - away));
    for (const line of lines) line(t);
  };
}

/** 17.5–22.5 s. A goal, three gates, the words that fit. */
function choosing(root, { light }) {
  root.style.perspective = '1900px';
  const lines = [type(root, '说出目标，<b>AI 替你选词</b>。', { x: 140, y: 96, size: 92, at: 17.7, until: 22.05 }), type(root, '手机再过三道关', { x: 146, y: 226, size: 40, weight: 500, name: 'quiet', at: 18.3, until: 22.05 })];
  const card = el(root, 'card3', { left: 130, top: 372, width: 430, height: 603 }); picture(card, CAP + 'add-card.png', 430, { filter: 'drop-shadow(0 50px 70px rgb(0 0 0 / 55%))' });
  const finger = tap(card, 215, 422, 18.75);
  const gates = ['词典', '词频', '易混词'].map((name, i) => ({ x: 860 + i * 262, at: 18.2 + i * .14, node: el(root, 'gate', { left: 860 + i * 262 - 165, top: 340 }, `<span>${name}</span>`), hits: [] }));
  const words = [['hypothesis', 0], ['xlqorn', 1], ['robust', 0], ['people', 2], ['inference', 0], ['evacuate', 3], ['correlation', 0], ['empirical', 0]].map(([text, stop], i) => {
    const y = 470 + (i * 137) % 350, at = 19.0 + i * .2, node = el(root, 'flyer', { left: 0, top: 0 }, text); if (stop) gates[stop - 1].hits.push({ at: at + .52 + (stop - 1) * .24, y, bad: true }); else gates.forEach((gate, g) => gate.hits.push({ at: at + .52 + g * .24, y })); return { node, stop, y, at, slot: 0 };
  });
  words.filter((w) => !w.stop).forEach((w, i) => { w.slot = i; });
  const why = [[1, '词典里没有'], [2, '太常见'], [3, '和 evaluate 太像']].map(([stop, text]) => ({ stop, node: el(root, 'note', { left: 0, top: 0, color: '#ffbf7d' }, text) }));
  const demo = el(root, 'demo', {}, '演示内容'), kept = type(root, '留下的，<b>直接开始背</b>。', { x: 860, y: 224, size: 62, at: 11 * BEAT - .07, until: 15 * BEAT });
  return (t, beat) => {
    kept(beat * BEAT); const come = go(t, 17.55, 18.6, 'out'), away = go(t, 22.0, 22.5, 'soft'); for (const line of lines) line(t); show(demo, go(t, 18, 18.6) * (1 - away));
    show(card, come * (1 - away)); card.style.transform = `translateX(${(1 - come) * -120 - away * 80}px) rotateY(${mix(34, 17, come)}deg) rotateX(3deg)`; finger(t);
    gates.forEach((gate, i) => { const p = go(t, gate.at, gate.at + .9, 'out'), glowing = Math.max(0, ...gate.hits.map((hit) => pulse(t, hit.at, .05, .45))); show(gate.node, p * (1 - away)); gate.node.style.transform = `translateX(${(1 - p) * 90}px) rotateY(-52deg)`; gate.node.style.filter = `brightness(${1 + glowing * .9})`; for (const hit of gate.hits) { const a = pulse(t, hit.at, .05, .5) * (1 - away); light.add(gate.x, hit.y + 26, 260, hit.bad ? .9 : .2, hit.bad ? .45 : .5, hit.bad ? .12 : 1, a * .5); } });
    for (const w of words) {
      const k = t - w.at, end = w.stop ? .52 + (w.stop - 1) * .24 : 1.5; let x = mix(520, 860, go(k, 0, .52, 'soft')); if (k > .52) x = 860 + (k - .52) / .24 * 262; let y = w.y, a = go(k, 0, .2), color = '#dfe8f6', size = 1;
      if (w.stop && k > end) { const fall = k - end; x = 860 + (w.stop - 1) * 262 - 34 * go(fall, 0, .3, 'out'); y += 620 * fall * fall; a = 1 - go(fall, .5, 1.05); color = '#ffb45e'; }
      if (!w.stop && k > 1.06) { const land = go(k, 1.06, 1.75, 'out'); x = mix(1450, 1716, land); y = mix(w.y, 398 + w.slot * 104, land); color = '#ffffff'; size = mix(1, 1.05, land); if (land > .1) light.add(x, y + 28, 340, .12, .36, .9, .2 * pulse(t, w.at + 1.3, .25, 1.1)); }
      show(w.node, a * (1 - away)); w.node.style.color = color; w.node.style.transform = `translate(${px(x)},${px(y)}) translateX(-50%) scale(${size})`;
      if (w.stop) { const label = why.find((item) => item.stop === w.stop).node, p = t - w.at - end; show(label, go(p, .05, .3) * (1 - go(p, .95, 1.3))); label.style.transform = `translate(${px(860 + (w.stop - 1) * 262)},${px(392)}) translateX(-50%)`; }
    }
  };
}

function cite(parent, items) { return items.map(([number, text, at, until], i) => ({ at, until, node: el(parent, 'cite', { right: 92, bottom: 66 + i * 52 }, `${number.map((n) => `<b>${n}</b>`).join('')}<i>${text}</i>`) })); }
const cites = (list, t) => { for (const { node, at, until } of list) { const p = go(t, at, at + .7, 'out'), q = go(t, until, until + .35); show(node, p * (1 - q)); node.style.transform = `translateX(${(1 - p) * 40}px)`; } };

/** 22.5–30 s. Recall, compare, and a missed word that comes back. */
function recalling(root, { light }) {
  root.style.perspective = '2100px';
  const at = { x: 1130, y: 96, w: 560 }, rig = el(root, 'card3', { left: at.x, top: at.y, width: at.w, height: 820 });
  const deck = Array.from({ length: 11 }, (_, i) => { const back = el(rig, '', { left: 0, top: 0, width: at.w, height: 724, borderRadius: 58, boxShadow: '0 30px 60px rgb(0 0 0 / 45%), 0 0 0 1.5px rgb(255 255 255 / 7%)', background: '#1a1a1d' }); if (i < 10) picture(back, `${CAP}deck-${i}.png`, at.w, { left: 0, top: 0 }); return { back, i }; });
  const shadow = { filter: 'drop-shadow(0 60px 80px rgb(0 0 0 / 60%))' }, first = el(rig, 'card3', { left: 0, top: 0, width: at.w, height: 820, ...shadow }), second = el(rig, 'card3', { left: 0, top: 0, width: at.w, height: 870, ...shadow });
  const typed = shots('type', 9).map((url) => picture(first, url, at.w, { left: 0, top: 0 })), wrong = picture(first, CAP + 'wrong.png', at.w, { left: 0, top: 0 });
  const again = shots('again', 9).map((url) => picture(second, url, at.w, { left: 0, top: 0 })), right = picture(second, CAP + 'right.png', at.w, { left: 0, top: 0 });
  const taps = [tap(first, 407, 577, 24.5), tap(first, 280, 633, 25.95), tap(second, 407, 577, 29.02)];
  const lines = [type(root, '先想，', { x: 140, y: 330, size: 150, at: 22.75, until: 25.75 }), type(root, '再看答案。', { x: 140, y: 520, size: 150, at: 24.55, until: 25.75 }), type(root, '忘了的，\n<b>自己会回来。</b>', { x: 140, y: 330, size: 150, at: 26.15, until: 29.55, line: 1.28 })];
  const quotes = [...cite(root, [[[1], 'Karpicke & Roediger, Science, 2008', 23.0, 25.7], [[5], 'Pashler et al., J. Exp. Psychol., 2005', 24.75, 25.7]]), ...cite(root, [[[6], 'Karpicke & Bauernschmidt, J. Exp. Psychol., 2011', 27.2, 29.6]])]; quotes.forEach(({ node }) => put(node, { right: 'auto', left: 146 }));
  const count = el(root, '', { left: 1748, top: 440, fontSize: 30, color: '#9aa6ba', whiteSpace: 'nowrap', fontWeight: 600 });
  const demo = el(root, 'demo', {}, '演示内容');
  return (t) => {
    const come = go(t, 22.55, 23.6, 'out'), away = go(t, 29.5, 30, 'soft'); for (const line of lines) line(t); cites(quotes, t);
    rig.style.transform = `translateY(${(1 - come) * 140}px) rotateY(${mix(-26, -13, go(t, 22.5, 30, 'line'))}deg) rotateX(${mix(8, 3, come)}deg) scale(${1 + away * .1})`; rig.style.opacity = come * (1 - away);
    const letters = t < 23.35 ? 0 : clamp(Math.floor((t - 23.35) / .115) + 1, 0, 8), flip = go(t, 24.5, 24.78); typed.forEach((node, i) => show(node, i === letters ? 1 - go(t, 24.62, 24.78) : 0)); show(wrong, flip);
    if (t > 24.5) light.add(1440, 620, 900, .8, .2, .12, .2 * pulse(t, 24.72, .12, 1.0));
    // Off the front, round to the back of the pile, ten cards go by, and there it is.
    const leave = go(t, 26.0, 26.75, 'glide'); first.style.transform = `translateX(${leave * 330}px) translateY(${-leave * 60}px) translateZ(${-leave * 760}px) rotateY(${leave * 26}deg)`; show(first, 1 - go(t, 26.45, 26.8));
    const passed = clamp((t - 26.7) / .132, 0, 10);
    deck.forEach(({ back, i }) => { const depth = i - passed, gone = clamp(-depth), z = -Math.max(0, depth) * 46; const fly = go(gone, 0, 1, 'soft'); back.style.transform = `translateX(${-fly * 90}px) translateY(${Math.max(0, depth) * -11 - fly * 620}px) translateZ(${z + fly * 150}px) rotateZ(${-fly * 7}deg) rotateX(${fly * 34}deg)`; show(back, i > 9 ? 0 : (1 - go(gone, .3, .95)) * go(t, 25.9 + i * .02, 26.4 + i * .02) * clamp(1.15 - depth * .1)); back.style.zIndex = 50 - i; });
    first.style.zIndex = leave > .5 ? 1 : 80; second.style.zIndex = passed > 9.4 ? 90 : 20;
    const back = go(t, 26.95, 28.15, 'glide'); second.style.transform = `translateZ(${mix(-470, 0, back)}px) translateY(${mix(-110, 0, back)}px)`; show(second, go(t, 26.9, 27.4));
    const more = t < 28.2 ? 0 : clamp(Math.floor((t - 28.2) / .085) + 1, 0, 8), good = go(t, 29.04, 29.26); again.forEach((node, i) => show(node, i === more ? 1 - go(t, 29.12, 29.26) : 0)); show(right, good);
    light.add(1420, 560, 1100, .06, .34, .2, .42 * pulse(t, 29.2, .14, 1.2)); light.add(1420, 520, 1500, .04, .1, .26, .2 * come * (1 - away));
    count.textContent = `隔 ${Math.round(passed)} 张`; show(count, go(t, 26.7, 27) * (1 - go(t, 28.4, 28.7))); show(demo, go(t, 23, 23.6) * (1 - away));
    for (const finger of taps) finger(t);
  };
}

/** 30–35 s. The words of the lesson, found again in a story. */
function reading(root, { light }) {
  root.style.perspective = '1500px';
  const scale = 2.05, width = 350 * scale, rig = el(root, 'card3', { left: 1010, top: -258, width, height: 744 * scale }); picture(rig, CAP + 'article-card.png', width, { filter: 'drop-shadow(0 60px 90px rgb(0 0 0 / 55%))' });
  const found = { evaluate: [22, 261.9, 73.5, 26], derive: [22, 361.8, 54.7, 26], mitigate: [122.1, 509, 72.5, 26] }, marks = Object.values(found).map(([x, y, w, h], i) => ({ at: 31.0 + i * .625, node: el(rig, '', { left: x * scale - 10, top: y * scale - 3, width: w * scale + 20, height: h * scale + 6, borderRadius: 14, background: 'rgb(64 150 255 / 30%)', boxShadow: '0 0 0 2px rgb(130 190 255 / 75%), 0 0 60px rgb(60 140 255 / 75%)', mixBlendMode: 'screen' }) }));
  const gloss = el(root, '', { left: 760, top: 640, width: 560, height: 392, borderRadius: 48, overflow: 'hidden', boxShadow: '0 60px 120px rgb(0 0 0 / 65%), 0 0 0 1.5px rgb(255 255 255 / 12%)' }); picture(gloss, CAP + 'gloss.png', 560, { left: 0, top: 0 });
  const finger = tap(rig, (122 + 36) * scale, (509 + 13) * scale, 32.9);
  const lines = [type(root, '背过的词，', { x: 140, y: 268, size: 118, at: 30.2, until: 34.5 }), type(root, '写进<b>你的</b>故事。', { x: 140, y: 420, size: 118, at: 30.62, until: 34.5 })], quotes = cite(root, [[[10], 'Yanagisawa, Webb & Uchihara, 2020', 33.4, 34.5]]); quotes.forEach(({ node }) => put(node, { right: 'auto', left: 146, bottom: 118 }));
  const demo = el(root, 'demo', {}, '演示内容'), tapped = type(root, '点一下，就懂。', { x: 146, y: 610, size: 74, at: 11 * BEAT - .07, until: 15 * BEAT }), offline = type(root, '查词不用联网', { x: 150, y: 726, size: 40, weight: 500, name: 'quiet', at: 12 * BEAT - .07, until: 15 * BEAT });
  return (t, beat) => {
    tapped(beat * BEAT); offline(beat * BEAT); const come = go(t, 30.05, 31.3, 'out'), away = go(t, 34.5, 35, 'soft'); for (const line of lines) line(t); cites(quotes, t); show(demo, go(t, 30.5, 31) * (1 - away));
    rig.style.transform = `translateY(${mix(260, 0, come) - 150 * go(t, 30.6, 35, 'line')}px) rotateX(${mix(20, 11, come)}deg) rotateY(-15deg) rotateZ(3deg)`; rig.style.opacity = come * (1 - away);
    for (const { node, at } of marks) { const p = go(t, at, at + .5, 'out'); show(node, p * (1 - .3 * go(t, at + .5, at + 1.4))); node.style.transform = `scale(${mix(1.5, 1, p)})`; const box = node.getBoundingClientRect(); light.add(box.x + box.width / 2, box.y + box.height / 2, 520, .1, .34, .95, .55 * pulse(t, at + .1, .12, 1.0)); }
    const pop = go(t, 33.0, 33.7, 'spring'); show(gloss, go(t, 33.0, 33.25) * (1 - away)); gloss.style.transform = `translateY(${(1 - pop) * 90}px) scale(${mix(.86, 1, pop)})`; finger(t);
  };
}

export const SCENES = { motto, meeting, prologue, forgetting, reveal, talk, choosing, order, recalling, reading, hands, paths, api, cast, tongues, ...late };
