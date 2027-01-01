import { clamp, el, go, H, mix, picture, pulse, put, px, random, show, tap, type, W } from './kit.js';
import { createPhone } from './phone-web.js';
import { BEAT } from './timeline.js';

const CAP = '/cap/', NS = 'http://www.w3.org/2000/svg';
export const LATE_PICTURES = ['review-notes', 'sheet-sentence'].map((name) => CAP + name + '.png').concat('/icon.svg');
const svg = (parent, style, inside) => { const node = document.createElementNS(NS, 'svg'); node.setAttribute('viewBox', `0 0 ${style.width} ${style.height}`); put(node, style); node.innerHTML = inside; parent.append(node); return node; };

/** 35–47.5 s. Every word known, the sentence not: the main clause, then piece by piece. */
function sentence(root, { light }) {
  const SIZE = 60, ROW = 41, c = document.createElement('canvas').getContext('2d'); c.font = `500 ${SIZE}px "Noto Serif SC"`;
  const rows = [
    ['A|一个 coherent|连贯的 learning|学习 *system|系统', '一个连贯的学习系统', '说的是谁', 0],
    ['*should|应该 *analyze|分析 learner|学习者 *performance,|表现', '应该分析学习者的表现', '第一件事', 0],
    ['*interpret|解释 *mistakes,|错误', '弄清错误的原因', '第二件事', 0],
    ['*and|和 *synthesize|合成 new|新的 *tasks|任务', '并编出新的练习', '第三件事', 0],
    ['that|那个 help|帮助 learners|学习者 transfer|转移 vocabulary|词汇', '能帮人把词汇用出去的', '补充说明 tasks', 1],
    ['into|到……里 reading,|阅读 writing,|写作 speaking,|说 and|和 listening.|听', '用到读、写、说、听里', '用到哪里', 2],
  ];
  const box = el(root, 'phrase', { left: 0, top: 0, width: W, height: H }), next = random(21), words = [], lines = [[]], gap = c.measureText(' ').width; let run = 0;
  for (const [r, [text]] of rows.entries()) for (const piece of text.split(' ')) { const core = piece.startsWith('*'), [word, zh] = piece.replace('*', '').split('|'), w = c.measureText(word).width; if (run + w > 1610) { lines.push([]); run = 0; } const item = { word, zh, core, r, w, x: run, line: lines.length - 1, a: next(), b: next(), c: next() }; run += w + gap; lines.at(-1).push(item); words.push(item); }
  for (const list of lines) { const last = list.at(-1), left = (W - last.x - last.w) / 2; for (const item of list) { item.x += left; item.y = 350 + item.line * 156; } }
  for (const [r, [, , , indent]] of rows.entries()) { let x = 176 + indent * 60; for (const item of words.filter((w) => w.r === r)) { item.rx = x; item.ry = 268 + r * 104; x += (item.w + gap) * ROW / SIZE; } }
  for (const item of words) { item.node = el(box, 'w', { left: 0, top: 0, fontSize: SIZE, transformOrigin: '0 0' }, item.word); item.gloss = el(box, 'g', { left: 0, top: 0, fontSize: 25 }, item.zh); }
  const bars = rows.map(([, zh, role, indent], r) => ({ bar: el(box, 'rowbar', { left: 146 + indent * 60, top: 276 + r * 104, width: 5, height: 58 }), zh: el(box, 'rowzh', { left: 1262, top: 270 + r * 104 }, zh), role: el(box, 'rowrole', { left: 1262, top: 318 + r * 104 }, role), at: 42.3 + r * .4 }));
  const that = words.find((w) => w.word === 'that'), tasks = words.find((w) => w.word === 'tasks');
  const curve = svg(box, { left: 0, top: 0, width: W, height: H }, '<path fill="none" stroke="#ffb45e" stroke-width="4" stroke-linecap="round"/>').firstChild, pill = el(box, 'pill', { left: 0, top: 0 }, 'that 指的是 tasks');
  const known = words.find((w) => w.word === 'coherent'), fingers = [39.0, 39.24].map((at) => tap(root, known.x + known.w / 2, known.y + 46, at));
  const say = (text, at, until, extra = {}) => type(root, text, { x: 960, y: 118, size: 92, align: 'center', at, until, ...extra });
  const titles = [say('单词都认识。', 35.35, 37.2), say('连起来，就看不懂了。', 37.5, 38.75), say('<b>拆开讲。</b>', 39.55, 41.75), say('一块一块，加上去。', 42.1, 45.2), say('原来，是这个意思。', 45.45, 47.0)];
  // What the app shows between the two taps and the pieces.
  const sheet = el(root, '', { left: 680, top: 470, width: 560, height: 697, borderRadius: 52, overflow: 'hidden', boxShadow: '0 -20px 120px rgb(0 0 0 / 75%), 0 0 0 1.5px rgb(255 255 255 / 14%)' }); picture(sheet, CAP + 'sheet-sentence.png', 560, { left: 0, top: 0 }); const apart = tap(sheet, 134, 446, 9.75 * BEAT);
  const whole = type(root, '一个连贯的学习系统，应该分析表现、弄清错误，再编出能帮人把词用出去的练习。', { x: 960, y: 936, size: 39, weight: 500, align: 'center', at: 45.6, until: 47.05, step: .012 }), demo = el(root, 'demo', {}, '演示内容');
  return (t, beat) => {
    const own = beat * BEAT, up = go(own, 8.55 * BEAT, 9 * BEAT + .05, 'out'), down = go(own, 9.9 * BEAT, 10.35 * BEAT, 'in'); show(sheet, go(own, 8.55 * BEAT, 8.7 * BEAT) * (1 - down)); sheet.style.transform = `translateY(${(1 - up) * 640 + down * 700}px)`; sheet.style.zIndex = 60; apart(own);
    const away = go(t, 47.0, 47.5); for (const title of titles) title(t); whole(t); for (const finger of fingers) finger(t); show(demo, go(t, 42.4, 43) * (1 - away));
    const mess = go(t, 37.4, 38.9, 'soft'), clean = go(t, 39.45, 40.05, 'soft'), core = go(t, 39.75, 40.5), sway = 1 + .012 * go(t, 35, 39, 'line');
    for (const [i, item] of words.entries()) {
      const come = go(t, 35.15 + i * .026, 35.9 + i * .026, 'out'), move = go(t, bars[item.r].at - .15, bars[item.r].at + .75, 'glide'), scale = mix(1, ROW / SIZE, move) * mix(sway, 1, move), x = mix(960 + (item.x - 960) * mix(sway, 1, move), item.rx, move), y = mix(item.y, item.ry, move);
      const murky = mix(1, .42, mess * (1 - clean)), dim = item.core ? mix(murky, 1, core) : mix(murky, .2, core * (1 - move)), blur = (1 - come) * 12 + mess * (1 - clean) * 1.6 * item.b;
      show(item.node, come * dim * (1 - away)); item.node.style.transform = `translate(${px(x)},${px(y + (1 - come) * 26)}) scale(${scale.toFixed(4)})`; item.node.style.filter = blur > .2 ? `blur(${blur.toFixed(2)}px)` : 'none';
      const hot = item.core ? core * (1 - go(t, 46.0, 46.6) * .55) : 0; item.node.style.color = `rgb(${mix(240, 116, hot)},${mix(243, 186, hot)},255)`;
      if (item.core && t > 39.6) light.add(x + item.w * scale / 2, y + 44 * scale, item.w * 2.4 * scale, .1, .32, .9, .30 * pulse(t, 40.0 + i * .035, .2, 1.4));
      // A meaning under every word, and more and more in the way.
      const g = go(t, 36.0 + i * .03, 36.45 + i * .03, 'out') * (1 - clean), wild = mess * (.6 + .8 * item.a), gx = item.x + item.w / 2 + mess * (item.a - .5) * 250 + clean * (item.a - .5) * 1500, gy = item.y + 88 + mess * (item.b - .62) * 150 + clean * (item.b - .5) * 900;
      show(item.gloss, g * mix(.95, .8, mess)); item.gloss.style.transform = `translate(${px(gx)},${px(gy)}) translateX(-50%) rotate(${(mess * (item.c - .5) * 26).toFixed(2)}deg) scale(${(1 + wild * 1.15).toFixed(3)})`; item.gloss.style.color = mess > .02 ? `rgb(${mix(147, 255, mess * .8)},${mix(165, 176, mess)},${mix(196, 108, mess)})` : '';
    }
    for (const [r, row] of bars.entries()) { const p = go(t, row.at + .25, row.at + 1.0, 'out'); show(row.bar, p * (1 - away)); row.bar.style.transform = `scaleY(${p})`; show(row.zh, p * (1 - away)); row.zh.style.transform = `translateX(${(1 - p) * 46}px)`; show(row.role, go(t, row.at + .45, row.at + 1.1) * (1 - away)); light.add(148 + rows[r][3] * 60, 306 + r * 104, 300, .1, .35, 1, .5 * pulse(t, row.at + .3, .1, .9)); }
    const arc = go(t, 44.5, 45.1, 'soft') * (1 - go(t, 46.9, 47.3)), k = ROW / SIZE, x1 = that.rx + that.w * k / 2, y1 = that.ry + 8, x2 = tasks.rx + tasks.w * k + 14, y2 = tasks.ry + 36;
    curve.setAttribute('d', `M${x1} ${y1} C${x1 + 30} ${y1 - 46}, ${x2 + 130} ${y1 - 4}, ${x2} ${y2}`); const length = curve.getTotalLength(); curve.style.strokeDasharray = length; curve.style.strokeDashoffset = length * (1 - arc); show(curve, arc > 0 ? 1 - go(t, 46.9, 47.3) : 0); show(pill, go(t, 44.85, 45.25, 'out') * (1 - away)); pill.style.transform = `translate(${px(x2 + 96)},${px(y2 - 12)})`;
    light.add(960, 560, 1900, .04, .1, .28, .2 * go(t, 39.6, 41) * (1 - away));
  };
}

/** 47.5–60 s. It looks back by itself, finds the two words, and writes one note. */
function learning(root, { light }) {
  const next = random(8), list = 'evaluate derive evidence analyze mitigate coherent assume robust imply premise sustain perceive converge empirical plausible inference correlate hypothesis paradigm spectrum synthesis trajectory validate undermine reconcile arbitrary elaborate facilitate implement legitimate negligible prevalent redundant scrutiny subsequent terminate abstract profound allocate tentative rationale skeptical deliberate exemplify notion subtle whereas dilemma fragile distinct reluctant vulnerable substitute transition ultimate unify simulate innovative manipulate preliminary'.split(' ');
  const chips = list.map((word, i) => { const wrong = i % 10 < 3; return { word, wrong, node: el(root, wrong ? 'chip wrong' : 'chip', { left: 0, top: 0 }, `<i></i>${word}`), angle: i / list.length * Math.PI * 2 * 3.0 + next() * .3, radius: 560 + 520 * next(), lift: (next() - .5) * 760, speed: .16 + .12 * next(), at: 47.6 + next() * .9, a: next() }; });
  const titles = [type(root, '学够了，\n它会<b>自己复盘</b>。', { x: 960, y: 366, size: 138, align: 'center', at: 47.95, until: 50.35, line: 1.3 }), type(root, '你总把哪两个词弄混，它自己找到。', { x: 960, y: 128, size: 76, align: 'center', at: 51.75, until: 55.3 }), type(root, '记进\n<b>它的记忆</b>。', { x: 150, y: 300, size: 150, at: 56.0, until: 59.45, line: 1.28 }), type(root, '一条笔记，一个弱点。\n说得不对，你随时能删。', { x: 158, y: 732, size: 42, weight: 500, name: 'quiet', at: 57.1, until: 59.45, line: 1.6 })];
  // Two words, letter over letter.
  const pair = ['evaluate', 'evacuate'].map((word, r) => [...word].map((letter, i) => ({ i, r, node: el(root, '', { left: 330 + i * 108, top: 330 + r * 230, width: 108, textAlign: 'center', fontFamily: '"Noto Serif SC"', fontWeight: 600, fontSize: 178, lineHeight: 1.1 }, letter) }))).flat();
  const window3 = el(root, '', { left: 330 + 3 * 108 - 4, top: 318, width: 116, height: 452, borderRadius: 30, boxShadow: 'inset 0 0 0 3px rgb(255 180 94 / 75%), 0 0 70px rgb(255 150 50 / 30%)', background: 'linear-gradient(180deg, rgb(255 180 94 / 14%), rgb(255 180 94 / 5%))' });
  const counts = [[1330, 372, '写了', 14, '次'], [1330, 592, '写成别的词', 9, '次']].map(([x, y, label, to, unit], i) => ({ to, at: 53.0 + i * .625, hot: i, box: el(root, '', { left: x, top: y, whiteSpace: 'nowrap' }, `<span style="position:static;font-size:32px;color:#93a0b6;display:block">${label}</span><span style="position:static;font-size:128px;font-weight:700;letter-spacing:-.04em;line-height:1.15;color:${i ? '#ffb45e' : '#f4f6fb'}"></span><span style="position:static;font-size:44px;font-weight:600;color:#93a0b6"> ${unit}</span>`) }));
  root.style.perspective = '1900px'; const card = el(root, 'card3', { left: 1040, top: 120, width: 640, height: 850 }); picture(card, CAP + 'review-notes.png', 640, { filter: 'drop-shadow(0 60px 90px rgb(0 0 0 / 60%))' });
  const demo = el(root, 'demo', {}, '演示内容');
  return (t) => {
    const away = go(t, 59.45, 60), sort = go(t, 50.2, 51.5, 'glide'); for (const title of titles) title(t); show(demo, go(t, 51.5, 52.1) * (1 - away));
    light.orb(960, 540, mix(.82, .5, go(t, 47.5, 49)), go(t, 47.5, 47.9) * .8 * (1 - go(t, 50.4, 51.4)), t);
    for (const chip of chips) {
      const a = chip.angle + (t - 47.5) * chip.speed * 1.5, r = mix(120, chip.radius, go(t, chip.at, chip.at + 1.5, 'out')), pull = chip.wrong ? sort : 0; let x = Math.cos(a) * r * mix(1, .06, pull), z = Math.sin(a) * r * mix(1, .1, pull), y = chip.lift * (r / chip.radius) * mix(1, .1, pull); if (!chip.wrong) { x *= 1 + sort * .9; y *= 1 + sort * .8; }
      const k = 1250 / (1250 + z), fog = clamp((k - .52) / .5), blur = Math.abs(k - 1.05) * 4.2 + sort * (chip.wrong ? 0 : 6), alive = go(t, chip.at, chip.at + .6) * (chip.wrong ? 1 - go(t, 51.15 + chip.a * .2, 51.55 + chip.a * .2) : 1 - go(t, 50.3, 51.2)), hide = z < 0 ? 1 : 1, clear = Math.abs(x * k) < 640 && Math.abs(y * k) < 215 && t < 50.6 ? .10 : 1;
      show(chip.node, alive * mix(.2, 1, fog) * clear * hide); chip.node.style.transform = `translate(${px(960 + x * k)},${px(540 + y * k)}) translate(-50%,-50%) scale(${(k * .98).toFixed(3)})`; chip.node.style.filter = blur > .6 ? `blur(${blur.toFixed(1)}px)` : 'none'; chip.node.style.zIndex = Math.round(k * 100);
      if (chip.wrong) light.add(960 + x * k, 540 + y * k, 210 * k, .8, .42, .1, .16 * alive * clear);
    }
    light.add(960, 540, 1500, .75, .4, .12, .42 * pulse(t, 51.5, .3, 1.1));
    const open = go(t, 51.45, 52.4, 'out'), shut = go(t, 55.3, 55.85, 'soft');
    for (const { node, i, r } of pair) { const p = go(t, 51.45 + i * .03 + r * .1, 52.35 + i * .03 + r * .1, 'out'), differ = i === 3, hot = differ ? go(t, 52.5, 52.9) : 0, dim = differ ? 1 : mix(1, .5, go(t, 52.5, 53)); show(node, p * dim * (1 - shut)); node.style.transform = `translate(${(1 - p) * (960 - 330 - i * 108)}px,${(1 - p) * (r ? -150 : 90)}px) scale(${mix(.4, 1, p)})`; node.style.color = hot > .02 ? `rgb(255,${mix(246, 180, hot)},${mix(251, 94, hot)})` : '#f4f6fb'; const b = (1 - p) * 14 + shut * 10; node.style.filter = b > .3 ? `blur(${b}px)` : 'none'; }
    const frame = go(t, 52.5, 53.1, 'out'); show(window3, frame * (1 - shut)); window3.style.transform = `scale(${mix(1.25, 1, frame)})`; light.add(708, 544, 900, .8, .42, .1, .24 * frame * (1 - shut) * (.85 + .15 * Math.sin(t * 5)));
    for (const { box, to, at, hot } of counts) { const p = go(t, at, at + .7, 'out'); box.children[1].textContent = Math.round(to * go(t, at, at + .85, 'out')); show(box, p * (1 - shut)); box.style.transform = `translateX(${(1 - p) * 60}px)`; if (hot) light.add(1420, 690, 800, .8, .42, .1, .25 * pulse(t, at + .6, .2, 1.0)); }
    const born = go(t, 55.7, 57.0, 'out'); show(card, go(t, 55.7, 56.1) * (1 - away)); card.style.transform = `translateY(${(1 - born) * 190}px) rotateY(${mix(-32, -15, go(t, 55.9, 60, 'out'))}deg) rotateX(${mix(18, 4, born)}deg) scale(${mix(.7, 1, born)})`; light.add(1330, 520, 1500, .06, .2, .6, (.30 + .4 * pulse(t, 56.05, .15, 1.2)) * go(t, 55.9, 56.3) * (1 - away));
  };
}

/** 60–72.5 s. Every later step follows the note; what does not help is replaced; two people, two apps. */
async function evolving(root, { light, draft }) {
  // Shown in two parts: the loop, and later, as `pair`, the two phones.
  const phones = root.classList.contains('pair');
  const tiles = [
    ['词序', '<p class="en" style="top:80px;color:#ffc98d">1&ensp;evaluate</p><p class="en" style="top:124px;color:#ffc98d">2&ensp;derive</p><p class="en" style="top:168px;color:#7f8aa0">3&ensp;evidence</p>'],
    ['新词', '<p class="en" style="top:80px">value</p><p class="en" style="top:124px">valuable</p><p style="top:172px;font-size:22px;color:#8d96a8">顺着弱点学</p>'],
    ['文章', '<p class="en" style="top:80px;font-size:25px">Engineers</p><p class="en" style="top:124px;font-size:25px"><span style="position:static;color:#8cc4ff">evaluate</span> each bridge</p><p style="top:172px;font-size:22px;color:#8d96a8">弱词写进故事</p>'],
    ['讲解', '<p style="top:80px">evaluate 是评估，</p><p style="top:124px">evacuate 是撤离。</p><p style="top:172px;font-size:22px;color:#8d96a8">放在一起分清</p>'],
    ['对话', '<p class="en" style="top:80px">How would you</p><p class="en" style="top:124px"><span style="position:static;color:#8cc4ff">evaluate</span> it?</p><p style="top:172px;font-size:22px;color:#8d96a8">聊着聊着就用上</p>'],
  ].map(([name, inside], i) => ({ i, x: 104 + i * 348, y: 640 + Math.abs(i - 2) * -26, at: 60.9 + i * .3125, node: el(root, 'tile', { left: 104 + i * 348, top: 640 + Math.abs(i - 2) * -26, width: 320 }, `<h4>${name}</h4>${inside}`) }));
  const RX = 1330, RY = 560, R = 292, loop = ['学习', '复盘', '记住', '调整', '检查'].map((name, i) => ({ a: -Math.PI / 2 + i / 5 * Math.PI * 2, node: el(root, '', { left: 0, top: 0, fontSize: 40, fontWeight: 600, whiteSpace: 'nowrap' }, name) }));
  const ring = svg(root, { left: 0, top: 0, width: W, height: H }, `<circle cx="${RX}" cy="${RY}" r="${R}" fill="none" stroke="rgb(140 180 240 / 22%)" stroke-width="2.5"/>`);
  const flip = el(root, 'card3', { left: RX - 175, top: RY - 78, width: 350, height: 156 }), faces = [['多给一条提示', '没好转', '#ffb45e'], ['写进新文章', '好转了 ✓', '#6fdca0']].map(([title, note, color]) => el(flip, '', { left: 0, top: 0, width: 350, height: 156, borderRadius: 30, background: 'linear-gradient(165deg,#2a3040,#171b25)', boxShadow: 'inset 0 0 0 1.5px rgb(170 200 255 / 22%), 0 40px 80px rgb(0 0 0 / 50%)', backfaceVisibility: 'hidden', textAlign: 'center' }, `<div style="left:0;right:0;top:30px;font-size:36px;font-weight:600">${title}</div><div style="left:0;right:0;top:94px;font-size:26px;font-weight:600;color:${color}">${note}</div>`));
  root.style.perspective = '1700px'; flip.style.transformStyle = 'preserve-3d';
  const glow = el(root, '', { left: 260, top: 60, width: 1400, height: 1400, background: 'radial-gradient(closest-side, rgb(38 104 214 / 40%), rgb(22 62 150 / 15%) 55%, transparent)' });
  const canvas = document.createElement('canvas'); canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; root.append(canvas); const draw = await createPhone(canvas, 'pair', ['/tex/phone-review-a.png', '/tex/phone-review-b.png']);
  const titles = [type(root, '之后的每一步，<b>都跟着变</b>。', { x: 960, y: 112, size: 104, align: 'center', at: 60.2, until: 64.5 }), type(root, '没效果？', { x: 150, y: 350, size: 150, at: 64.8, until: 68.2 }), type(root, '它<b>自己</b>换办法。', { x: 150, y: 540, size: 118, at: 65.35, until: 68.2 }), type(root, '每个人的 Lexis，都不一样。', { x: 960, y: 92, size: 96, align: 'center', at: 68.7, until: 72.05 })];
  const demo = el(root, 'demo', {}, '演示内容'), next = random(3), stream = Array.from({ length: 2600 }, () => ({ to: Math.floor(next() * 5), a: next(), b: next(), c: next() }));
  return (t) => {
    const first = go(t, 64.5, 64.95), second = phones ? 1 : go(t, 68.2, 68.6), away = go(t, 72.25, 72.5, 'line'); titles.forEach((title, i) => title(phones === (i === 3) ? t : -1)); show(demo, go(t, 61, 61.6) * (1 - away));
    // Five streams of light, one into each tile.
    light.orb(960, 402, .62, go(t, 60, 60.5) * (1 - first), t);
    if (t < 65.2) for (const p of stream) { const tile = tiles[p.to], k = ((t - tile.at + .75) * .72 - p.a * 1.6); const u = ((k % 1) + 1) % 1; if (k < 0 || t < tile.at - .7) continue; const tx = tile.x + 160, ty = tile.y + 20, x = mix(960, tx, u) + (p.b - .5) * 34 * Math.sin(u * Math.PI), y = mix(420, ty, u * u * (3 - 2 * u)) + (p.c - .5) * 26 * Math.sin(u * Math.PI); light.add(x, y, 2.4 + 3.4 * p.b, .5, .78, 1, .95 * Math.sin(Math.min(1, u * 1.15) * Math.PI) * (1 - first)); }
    for (const tile of tiles) { const p = go(t, tile.at, tile.at + .85, 'out'); show(tile.node, p * (1 - first)); tile.node.style.transform = `translateY(${(1 - p) * 120 + first * 50}px) rotateX(${(1 - p) * -28}deg) rotateY(${(2 - tile.i) * 5}deg)`; light.add(tile.x + 160, tile.y + 110, 560, .1, .32, .9, .42 * pulse(t, tile.at + .12, .12, 1.0)); }
    // The loop turns twice; on the second turn the note has changed.
    const live = go(t, 64.7, 65.5, 'out') * (1 - second), spin = -Math.PI / 2 + go(t, 65.1, 68.3, 'line') * Math.PI * 4; show(ring, live); show(flip, live > .002 ? 1 : 0); faces.forEach((face) => { face.style.opacity = live; }); flip.style.transform = `scale(${mix(.7, 1, go(t, 65.1, 65.9, 'out'))}) rotateX(${go(t, 66.75, 67.4, 'glide') * 180}deg)`; faces[1].style.transform = 'rotateX(180deg)';
    for (const { a, node } of loop) { const near = Math.max(0, Math.cos(a - spin)) ** 14; show(node, live * mix(.5, 1, near)); node.style.color = `rgb(${mix(200, 160, near)},${mix(210, 212, near)},${mix(226, 255, near)})`; node.style.transform = `translate(${px(RX + Math.cos(a) * (R + 74))},${px(RY + Math.sin(a) * (R + 58))}) translate(-50%,-50%) scale(${1 + near * .22})`; }
    for (let i = 0; i < 520; i++) { const a = spin - i * .0032; light.add(RX + Math.cos(a) * R, RY + Math.sin(a) * R, i ? 8 * (1 - i / 520) + 1.6 : 30, .42, .72, 1, live * (1 - i / 520) ** 1.6 * (i ? .20 : 1)); } light.add(RX + Math.cos(spin) * R, RY + Math.sin(spin) * R, 260, .12, .4, 1, .6 * live); light.add(RX, RY, 700, .2, .8, .45, .3 * pulse(t, 67.3, .2, 1.2));
    const f = phones ? (t - 68.3) * 60 : -1; if (f >= 0) { draw(f, draft ? 40 : devicePixelRatio > 1 ? 230 : 640); canvas.style.opacity = go(t, 68.35, 69.0) * (1 - away); canvas.style.transform = `translateY(${(1 - go(t, 68.35, 69.7, 'out')) * 130}px)`; } else canvas.style.opacity = 0; show(glow, phones ? go(t, 68.35, 69.5) * (1 - away) : 0);
  };
}

const REFS = [
  ['Karpicke & Roediger', '2008', 'The critical importance of retrieval for learning', 'Science'], ['Rowland', '2014', 'The effect of testing versus restudy on retention', 'Psychological Bulletin'],
  ['Cepeda, Pashler, Vul, Wixted & Rohrer', '2006', 'Distributed practice in verbal recall tasks', 'Psychological Bulletin'], ['Kim & Webb', '2022', 'The effects of spaced practice on second language learning', 'Language Learning'],
  ['Pashler, Cepeda, Wixted & Rohrer', '2005', 'When does feedback facilitate learning of words?', 'J. Exp. Psychol.: LMC'], ['Karpicke & Bauernschmidt', '2011', 'Spaced retrieval: Absolute spacing enhances learning', 'J. Exp. Psychol.: LMC'],
  ['Nakata & Suzuki', '2019', 'Effects of massing and spacing on semantically related words', 'Studies in Second Language Acquisition'], ['Kornell', '2009', 'Optimising learning using flashcards', 'Applied Cognitive Psychology'],
  ['Folse', '2006', 'The effect of type of written exercise on L2 vocabulary retention', 'TESOL Quarterly'], ['Yanagisawa, Webb & Uchihara', '2020', 'How do different forms of glossing contribute to L2 vocabulary learning?', 'Studies in Second Language Acquisition'],
];

/** 72.5–85 s. Paper white: look it up, look at the data, drop what does nothing. */
async function evidence(root) {
  root.classList.add('paperworld'); root.style.perspective = '2300px'; const curves = await (await fetch(CAP + 'curves.json')).json(), next = random(14);
  const say = (text, at, until, extra = {}) => type(root, text, { x: 960, y: 420, size: 172, align: 'center', name: 'paper', at, until, step: .045, ...extra });
  const titles = [say('不是拍脑袋。', 72.62, 74.15), say('先查论文。', 74.5, 77.2, { x: 140, y: 120, size: 104, align: 'left' }), say('再看数据。', 77.6, 80.35, { x: 140, y: 120, size: 104, align: 'left' }), say('没用的，不做。', 80.75, 82.9, { x: 140, y: 120, size: 104, align: 'left' }), say('先查证，再动手。', 83.15, 84.75, { y: 380, size: 164 }), say('127 项单元测试　·　63 项功能逐项实测　·　10 篇参考文献', 83.6, 84.75, { x: 960, y: 640, size: 38, weight: 500, name: 'paper quiet', step: .012 })];
  const order = [0, 5, 2, 3, 7], sheets = order.map((ref, i) => { const [by, year, title, journal] = REFS[ref], node = el(root, 'sheet', { left: 700, top: 268 }, `<div class="journal">${journal}</div><div class="title">${title}</div><div class="by">${by} (${year})</div>`); for (let k = 0; k < 6; k++) el(node, 'line', { top: 440 + k * 26, width: k === 5 ? 210 : 400 + next() * 24 }); const stamp = el(node, 'stamp', {}, ref === 5 ? '已核对 · 全文' : '已核对 · 摘要'); return { node, stamp, i }; });
  const wrong = el(root, 'sheet', { left: 700, top: 250 }, '<div class="journal">&nbsp;</div>'); for (let k = 0; k < 11; k++) el(wrong, 'line', { top: 130 + k * 42, width: k % 4 === 3 ? 240 : 400 + next() * 24, height: 14 }); const no = el(wrong, 'stamp no', {}, '引用不当，撤下');
  // Three gaps, three results, one line of code.
  const chart = el(root, '', { left: 140, top: 0, width: 900, height: H }), bars = [[5, 49], [10, 64], [30, 75]].map(([gap, value], i) => ({ value, at: 77.85 + i * .22, bar: el(chart, i === 1 ? 'bar hot' : 'bar', { left: 20 + i * 250, width: 170, top: 880 - value * 6.4, height: value * 6.4, transformOrigin: '50% 100%' }), figure: el(chart, 'figure', { left: 20 + i * 250, width: 170, textAlign: 'center', top: 880 - value * 6.4 - 84 }), label: el(chart, 'axis', { left: 20 + i * 250 - 30, width: 230, textAlign: 'center', top: 900 }, `隔 ${gap} 题`) }));
  const base = el(chart, '', { left: 0, top: 880, width: 730, height: 3, background: '#14161b' }), caption = el(root, 'axis', { left: 146, top: 268, fontSize: 28 }, '一周后还记得多少　<b style="position:static;color:#0a62d6">[6]</b> Karpicke &amp; Bauernschmidt, 2011');
  const code = el(root, 'code', { left: 1010, top: 384 }, '<div style="color:#8a93a6;font-size:32px">// 忘了的词，隔几张再问</div><div>RELEARN_LAG = <span style="display:inline-block;width:78px;height:66px;overflow:hidden;vertical-align:bottom"><span class="old" style="position:absolute;left:0;color:#ff9b8f">4</span><span class="new" style="position:absolute;left:0;color:#7cc0ff">10</span></span>;</div>'), oldValue = code.querySelector('.old'), newValue = code.querySelector('.new');
  const caveat = el(root, 'axis', { left: 1016, top: 650, fontSize: 28, lineHeight: 1.7 }, '实验测的是想起之后的间隔，<br style="position:static">取 10 是折中。');
  // The simulated learner, with real numbers from the simulator.
  const X = (d) => 180 + d / 120 * 1120, Y = (v) => 905 - v / 700 * 560, path = (values) => values.map((v, i) => `${i ? 'L' : 'M'}${X(curves.days[i]).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const plot = svg(root, { left: 0, top: 0, width: W, height: H }, `<path d="M180 905H1330" stroke="#14161b" stroke-width="3" fill="none"/><path class="p" d="${path(curves.plain)}" fill="none" stroke="#14161b" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path class="e" d="${path(curves.extra)}" fill="none" stroke="#3c8dff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 13"/>`), [, plainLine, extraLine] = plot.children, full = plainLine.getTotalLength(); 
  const mask = document.createElementNS(NS, 'clipPath'); mask.id = 'grow'; mask.innerHTML = `<rect x="150" y="200" width="0" height="760"/>`; plot.prepend(mask); plainLine.setAttribute('clip-path', 'url(#grow)'); extraLine.setAttribute('clip-path', 'url(#grow)'); const window4 = mask.firstChild;
  const notes = [el(root, 'axis', { left: 1370, top: 330, fontSize: 30, color: '#14161b' }, '<span style="display:inline-block;position:static;width:46px;height:8px;border-radius:4px;background:#14161b;vertical-align:middle;margin-right:16px"></span>不加练'), el(root, 'axis', { left: 1370, top: 386, fontSize: 30, color: '#0a62d6' }, '<span style="display:inline-block;position:static;width:46px;border-top:6px dotted #3c8dff;vertical-align:middle;margin-right:16px"></span>易忘词多练几遍'), el(root, 'figure', { left: 1366, top: 500 }, '差不到 1%'), el(root, 'axis', { left: 1370, top: 590, lineHeight: 1.7 }, '模拟 120 天能想起的词。<br style="position:static">模拟不等于真实学习效果。'), el(root, 'axis', { left: 180, top: 926 }, '第 1 天'), el(root, 'axis', { left: 1210, top: 926 }, '第 120 天')], reject = el(root, 'stamp no', { right: 'auto', bottom: 'auto', left: 1372, top: 740, fontSize: 52, padding: '14px 36px', borderWidth: '6px' }, '不采用');
  return (t) => {
    for (const title of titles) title(t);
    const off = go(t, 77.3, 77.68, 'soft');
    for (const { node, stamp, i } of sheets) { const at = 74.45 + i * .3125, p = go(t, at, at + 1.15, 'out'), slide = (t - 74.45) * -34; show(node, go(t, at, at + .25) * (1 - off)); node.style.transform = `translate(${mix(1500, -560 + i * 300, p) + slide}px,${mix(120, (i % 2 ? 38 : -12), p) + off * 60}px) translateZ(${-i * 6}px) rotateY(${mix(-46, -19, p)}deg) rotateZ(${mix(9, (i % 3 - 1) * 1.6, p)}deg) scale(.93)`; node.style.zIndex = i; const s = go(t, at + .675, at + .86, 'out'); show(stamp, s); stamp.style.transform = `rotate(-7deg) scale(${mix(2.1, 1, s)})`; }
    { const p = go(t, 76.25, 76.95, 'out'), stamped = go(t, 77.0, 77.18, 'out'), fall = go(t, 77.2, 77.72, 'in'); show(wrong, go(t, 76.25, 76.4) * (1 - go(t, 77.55, 77.74))); wrong.style.zIndex = 30; wrong.style.transform = `translate(${mix(1300, 505, p)}px,${mix(200, 20, p) + fall * 1100}px) rotateY(-17deg) rotateZ(${mix(12, 3, p) + fall * 26}deg)`; show(no, stamped); no.style.transform = `rotate(-9deg) scale(${mix(2.3, 1, stamped)})`; }
    const data = go(t, 77.5, 78.0) * (1 - go(t, 80.35, 80.75)); for (const node of [chart, caption]) show(node, data); base.style.transform = `scaleX(${go(t, 77.6, 78.3, 'out')})`; base.style.transformOrigin = '0 0';
    for (const { bar, figure, value, at } of bars) { const p = go(t, at, at + 1.0, 'out'); bar.style.transform = `scaleY(${p})`; figure.textContent = Math.round(value * p) + '%'; figure.style.transform = `translateY(${(1 - p) * value * 6.4}px)`; }
    const typed = go(t, 78.75, 79.3, 'out'); show(code, typed * data); code.style.transform = `translateY(${(1 - typed) * 60}px)`; const roll = go(t, 79.45, 79.95, 'glide'); oldValue.style.transform = `translateY(${-roll * 70}px)`; newValue.style.transform = `translateY(${(1 - roll) * 70}px)`; show(caveat, go(t, 79.7, 80.1) * data);
    const plotOn = go(t, 80.65, 81.0) * (1 - go(t, 82.85, 83.2)); show(plot, plotOn); window4.setAttribute('width', 1220 * go(t, 80.85, 82.0, 'soft')); notes.forEach((node, i) => show(node, plotOn * go(t, [80.9, 81.1, 81.75, 81.95, 80.8, 81.6][i], [81.3, 81.5, 82.05, 82.3, 81.2, 82][i]))); const s = go(t, 82.1, 82.3, 'out'); show(reject, s * plotOn); reject.style.transform = `rotate(-8deg) scale(${mix(2.2, 1, s)})`;
  };
}

/** 85–92.5 s. The learner decides; and it works without a network. */
function yours(root, { light }) {
  const titles = [type(root, '评分，你来点。', { x: 960, y: 250, size: 128, align: 'center', at: 85.2, until: 88.5 }), type(root, '日期，手机来算。', { x: 960, y: 446, size: 128, align: 'center', at: 85.82, until: 88.55 }), type(root, 'AI，<b>改不了</b>。', { x: 960, y: 642, size: 128, align: 'center', at: 86.6, until: 88.6 }), type(root, '没有网，也能背。', { x: 960, y: 560, size: 150, align: 'center', at: 89.2, until: 92.05 }), type(root, '背词和查词都不用联网，没有账号，记录只在你的手机里。AI 功能需要联网。', { x: 960, y: 800, size: 36, weight: 500, align: 'center', name: 'quiet', at: 89.9, until: 92.05, step: .01 })];
  const waves = svg(root, { left: 810, top: 250, width: 300, height: 240 }, [[118, .0], [80, .12], [42, .24]].map(([r]) => `<path d="M${150 - r * .82} ${208 - r * .92} A${r * 1.18} ${r * 1.18} 0 0 1 ${150 + r * .82} ${208 - r * .92}" fill="none" stroke="#eef3fb" stroke-width="17" stroke-linecap="round"/>`).join('') + '<circle cx="150" cy="200" r="15" fill="#eef3fb"/>'), parts = [...waves.children];
  return (t) => {
    for (const title of titles) title(t);
    light.add(960, 560, 1800, .04, .12, .34, .34 * go(t, 85, 86) * (1 - go(t, 92, 92.5))); light.add(960, 720, 1100, .08, .3, .85, .4 * pulse(t, 86.9, .2, 1.5));
    const on = go(t, 88.95, 89.5, 'out') * (1 - go(t, 92.0, 92.45)); show(waves, on); parts.forEach((part, i) => { const at = 89.9 + i * .16; part.style.opacity = i === 3 ? 1 - .82 * go(t, 90.38, 90.6) : 1 - .82 * go(t, at, at + .22); });
  };
}

/** 92.5–100 s. */
function ending(root, { light }) {
  const icon = picture(root, '/icon.svg', 236, { left: 842, top: 196, borderRadius: 54, boxShadow: '0 50px 110px rgb(10 60 160 / 45%), 0 0 0 1.5px rgb(255 255 255 / 12%)' });
  const title = type(root, 'Lexis<c>子期</c>', { x: 960, y: 474, size: 224, weight: 700, align: 'center', at: 94.4, until: 99.5, step: .06, space: '-.045em' }), home = type(root, '<b>开源</b>　github.com/LexisDZ/Lexis', { x: 960, y: 800, size: 40, weight: 500, align: 'center', at: 6 * BEAT - .07, until: 15 * BEAT, step: .02 });
  return (t, beat) => {
    title(t); home(beat * BEAT); const born = go(t, 94.0, 95.0, 'out'), away = go(t, 99.45, 100); light.orb(960, mix(540, 314, go(t, 93.2, 94.2, 'glide')), mix(.35, 1.0, go(t, 92.5, 93.6)), go(t, 92.5, 93.1) * (1 - go(t, 94.05, 94.7)), t);
    light.add(960, 314, 2000, .10, .32, .95, .75 * pulse(t, 94.1, .25, 1.6)); light.add(960, 440, 1900, .05, .15, .42, .30 * go(t, 94, 95) * (1 - away));
    show(icon, born * (1 - away)); icon.style.transform = `scale(${mix(.55, 1, born) + .02 * go(t, 95, 100, 'line')})`;
  };
}

/** 100–107.5 s. Sources, as at the end of a film. */
function credits(root) {
  const sheet = el(root, '', { left: 0, top: 0, width: W, height: H }), head = el(sheet, '', { left: 150, top: 128, fontSize: 40, fontWeight: 600, letterSpacing: '.02em' }, '参考文献');
  const items = REFS.map(([by, year, title, journal], i) => el(sheet, 'credit', { left: 150 + (i % 2) * 850, top: 236 + Math.floor(i / 2) * 122 }, `<b>[${i + 1}]</b>&ensp;${by} (${year})<br>${title}${title.endsWith('?') ? '' : '.'} <em>${journal}</em>`));
  const foot = el(sheet, 'axis', { left: 150, top: 892, fontSize: 23, lineHeight: 1.75, color: '#8f99ab' }, '研究支持的是做法的方向，具体天数和张数由本项目设定。长难句拆解和学习复盘是工程设计，效果还没有真人数据。<br style="position:static">画面里的学习记录、文章和 AI 回答是演示内容，界面取自 Lexis 0.8.0。完整说明见项目里的 METHODOLOGY。<br style="position:static">目前只有安卓版，AI 功能需自备模型 API。配乐和音效由程序合成，没有使用录音。');
  return (t) => { const away = go(t, 106.5, 107.4); show(head, go(t, 100.1, 100.8) * (1 - away)); items.forEach((item, i) => { const p = go(t, 100.25 + i * .09, 101.1 + i * .09, 'out'); show(item, p * (1 - away)); item.style.transform = `translateY(${(1 - p) * 24}px)`; }); show(foot, go(t, 101.4, 102.2) * (1 - away)); };
}

export const late = { sentence, learning, evolving, pair: evolving, evidence, yours, ending, credits };
