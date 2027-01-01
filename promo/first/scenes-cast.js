/**
 * The characters. For half a minute the film has been black, quiet and careful; here it stops being that. Eight of them
 * come on like fighters on a selection screen, one every four beats, each with a joke of her own and an English word in it.
 * Then what they are for, in the real app: her colours everywhere, a figure that lives on the screen, one question answered
 * in three tempers, and a persona somebody writes. Seconds of its own, B(4) is its fourth beat.
 * The pictures are fan art under CC BY-NC-SA 4.0 (web/public/companions/LICENSE.md); their makers stand on the last bar.
 */
import { clamp, el, go, H, mix, picture, pulse, put, random, show, tap, type, W } from './kit.js';
import { BEAT } from './timeline.js';

const B = (beat) => beat * BEAT, TEX = '/tex/phone-cast-', CAP = '/cap/phone-cast-', ART = '/cast/';
export const IDS = ['deepseek', 'claude', 'gpt', 'qwen', 'kimi', 'glm', 'gemini', 'grok'];
/** Whole phones, and pieces of the same screens that are shown large. */
const PETS = [['qwen', 'pat', 'pat', '按住，摸摸头。', '她会不好意思。'], ['grok', 'dizzy', 'dizzy', '晃一晃，晕了。', '王冠歪了。'], ['gemini', 'sleep', 'sleeping', '不理她，就睡着。', '两分钟。'], ['kimi', 'peek', 'edge_right_peek', '你做题，她探头。', '只露半边，不挡字。']];
const TALKS = [['deepseek', 'proud', ['吃得多，', '肚子圆。'], 54], ['gpt', 'idle', ['是动词。', '不代表总是。'], 57.4], ['grok', 'sass', ['又搞混？', '看好了！'], 60.7]];
const NOTES = [...Array.from({ length: 10 }, (_, i) => 'note-' + i), 'note-end'], SCREENS = [...IDS, ...PETS.map(([, name]) => name)], PIECES = [...TALKS.flatMap(([id]) => [id + '-ask-20', id + '-answer']), 'note-old', ...NOTES, 'changed-ask-20', 'changed-answer'];
const POSES = { deepseek: ['slack', 'feast', 'happy'], claude: ['proud', 'sorry', 'happy-2'], gpt: ['idle', 'proud', 'happy'], qwen: ['idle', 'gift', 'happy'], kimi: ['idle', 'conduct', 'happy'], glm: ['idle', 'pricetag', 'happy'], gemini: ['float', 'happy', 'surprised'], grok: ['factcheck', 'sass', 'happy'] };
const ALL_POSES = (id) => [...new Set([...POSES[id], 'idle', id === 'claude' ? 'happy-2' : 'happy', ...PETS.filter(([who]) => who === id).map(([, , pose]) => pose), ...TALKS.filter(([who]) => who === id).map(([, pose]) => pose), ...(id === 'deepseek' ? ['puffed'] : [])])];
export const CAST_PICTURES = [...SCREENS.map((name) => TEX + name + '.png'), ...PIECES.map((name) => CAP + name + '.png'), ...IDS.flatMap((id) => [ART + id + '.webp', `/launcher/icon_${id}.webp`, ...ALL_POSES(id).map((pose) => `${ART}${id}-${pose}.webp`)])];

/** ground: two colours; ink: the plate; side: where she stands; call: the nickname that runs behind her; line: what she says, `hit` its second half, in beats. */
const WHO = {
  deepseek: { name: 'DeepSeek 娘', call: '蓝色大肥鱼', ground: ['#2f6bff', '#0c2fa6'], ink: '#0b1f6b', side: 1, tall: 1500, top: 40, line: ['我先去吃饭，', '背完叫我！'], hit: 1.7 },
  claude: { name: 'Claude 娘', call: '抱书大小姐', ground: ['#ff8a4a', '#c23d10'], ink: '#6a1f05', side: -1, tall: 1560, top: 30, line: ['You\'re', 'absolutely right!'], hit: 1.1 },
  gpt: { name: 'GPT 娘', call: '人称防御龙', ground: ['#cfc4f7', '#7d6fb8'], ink: '#372d63', side: 1, tall: 1540, top: 20, line: ['接住你，', '不代表喜欢你。'], hit: 1.2 },
  qwen: { name: '千问大小姐', call: '本小姐买单', ground: ['#8f86ff', '#3d2fc4'], ink: '#231a7c', side: -1, tall: 1500, top: 30, line: ['来人，看茶！', '本小姐买单。'], hit: 1.6 },
  kimi: { name: 'Kimi', call: '月之暗面', ground: ['#5fa8e8', '#123a6e'], ink: '#0a274e', side: 1, tall: 1520, top: 30, line: ['长文？', '交给我！'], hit: 1.4 },
  glm: { name: 'GLM', call: '涨价小狐狸', ground: ['#ffd84a', '#f29a00'], ink: '#3a2a00', side: -1, tall: 1480, top: 40, line: ['今天不涨价，', '快背！'], hit: 1.8 },
  gemini: { name: '哈基米', call: '赛博皇帝', ground: ['#ff7be0', '#7a35ff'], ink: '#48108c', side: 1, tall: 1500, top: 60, line: ['陛下，', '极其英明喵！'], hit: 1.0 },
  grok: { name: 'Grok', call: '查证小魔王', ground: ['#c22a48', '#2c0812'], ink: '#2c0812', side: -1, tall: 1560, top: -40, line: ['真的假的？', '我查了，假的！'], hit: 1.45, size: 118 },
};
/** Where each letter of a word stands when they are set one by one. */
function places(word, font) { const c = document.createElement('canvas').getContext('2d'); c.font = font; return [...word].map((_, i) => c.measureText(word.slice(0, i)).width); }
const LETTERS = '700 168px "Noto Serif SC"';
const slam = (t, at, time = .16) => go(t, at - time, at, 'in');
const spring = (t, at, much = .16) => t < at ? 0 : much * Math.exp(-(t - at) * 10) * Math.cos((t - at) * 30);

/** Words in a thick outline, tilted, thrown at the picture. */
function shout(root, text, style) { const { tilt = -4, ink, ...place } = style, node = el(root, 'shout', place, text); node.style.setProperty('--ink', ink); return (t, at, until = 1e9) => { const p = slam(t, at, .13); show(node, t < at - .13 || t > until ? 0 : clamp(p * 3)); node.style.transform = `rotate(${tilt}deg) scale(${mix(2.6, 1, p) + spring(t, at)})`; }; }
/** An English word on a card, with its meaning. */
function wordcard(root, word, zh, x, y, ink) { const node = el(root, 'wordcard', { left: x, top: y, color: ink }, `<b>${word}</b><i>${zh}</i>`); return (t, at) => { const p = slam(t, at, .14); show(node, t < at - .14 ? 0 : 1); node.style.transform = `translateY(${(1 - p) * -220}px) rotate(${mix(-14, 3, p) + spring(t, at, 40) * .3}deg)`; }; }

/* What each of them does while she says it. Returns a function of her own seconds. */
const JOKES = {
  deepseek(root, left) {
    const pill = el(root, 'pill', { left, top: 610 }, '<u></u><span></span>'), out = wordcard(root, 'feast', '大吃一顿', left + 20, 760, '#0b1f6b');
    return (t) => { const n = Math.min(3, Math.floor(clamp((t - .15) / .6) * 4)); pill.lastChild.textContent = t < B(1.9) ? `深度思考中… ${n} 秒` : '已深度思考 3 秒，结论：饿了'; show(pill, go(t, .05, .2)); pill.style.transform = `scale(${1 + spring(t, B(1.9), .12)})`; out(t, B(2.5)); };
  },
  claude(root, left) {
    const row = el(root, 'spell', { left, top: 590 }), wrong = places('recieve', LETTERS), right = places('receive', LETTERS), letters = [...'recieve'].map((c, i) => el(row, 'c', { left: 0 }, c)), mark = el(root, 'strike', { left: left + wrong[3] - 10, top: 688, width: wrong[5] - wrong[3] + 20 }), note = el(root, 'smalltag', { left: left + 4, top: 800 }, '（然后，改了你两个字母）');
    return (t) => { show(row, go(t, .05, .2)); const swap = go(t, B(2.2), B(2.7), 'spring'); for (const [i, node] of letters.entries()) { const to = i === 3 ? right[4] : i === 4 ? right[3] : right[i]; node.style.transform = `translate(${mix(wrong[i], to, swap)}px,${i === 3 || i === 4 ? Math.sin(clamp(swap) * Math.PI) * (i === 3 ? -90 : 90) : 0}px)`; node.style.color = (i === 3 || i === 4) ? t < B(1.6) ? '' : t < B(2.45) ? '#ffe04a' : '#b8ffcf' : ''; } mark.style.transform = `scaleX(${go(t, B(1.5), B(1.9), 'out')}) rotate(-5deg)`; show(mark, t < B(2.2) ? 1 : 1 - go(t, B(2.2), B(2.4))); show(note, go(t, B(2.8), B(3))); };
  },
  gpt(root, left) {
    // One disclaimer on top of the other, until there is no room for what was said.
    const clauses = ['以上，仅供参考。', '不构成表白。', '解释权归本龙所有。'].map((text, i) => el(root, 'clause', { left: left + i * 26, top: 566 + i * 96 }, `<b>叠甲 +${i + 1}</b>${text}`)), out = wordcard(root, 'disclaimer', '免责声明', left + 96, 866, '#372d63');
    return (t) => { clauses.forEach((node, i) => { const at = B(1.75 + i * .45), p = slam(t, at, .14); show(node, t < at - .14 ? 0 : clamp(p * 3)); node.style.transform = `rotate(${[-2, 1.4, -1][i]}deg) scale(${mix(2.2, 1, p) + spring(t, at, .1)})`; }); out(t, B(3)); };
  },
  qwen(root, left) {
    const bill = el(root, 'bill', { left, top: 560 }, '<b>奶茶铺小票</b><p>奶茶　× 999</p><p>珍珠　加满</p><p class="sum">实付　<s>¥ 9,990</s></p><em>已由千问大小姐买单</em>'), out = wordcard(root, 'my treat', '我请客', left + 330, 836, '#231a7c');
    return (t) => { const p = go(t, .1, .55, 'out'); show(bill, clamp(p * 4)); bill.style.transform = `rotate(-4deg) translateY(${(1 - p) * 60}px)`; bill.style.clipPath = `inset(0 0 ${(1 - p) * 100}% 0)`; const paid = slam(t, B(2.2)); bill.lastChild.style.opacity = clamp(paid * 3); bill.lastChild.style.transform = `rotate(-9deg) scale(${mix(2.4, 1, paid) + spring(t, B(2.2))})`; out(t, B(2.9)); };
  },
  kimi(root, left) {
    const box = el(root, 'scroll', { left, top: 560 }), inner = el(box, 'lines', {}), next = random(8); inner.innerHTML = Array.from({ length: 150 }, () => `<i style="width:${40 + next() * 58}%"></i>`).join(''); const count = el(root, 'pill', { left: left + 400, top: 600 }, '<span></span>'), out = wordcard(root, 'in no time', '一眨眼', left + 96, 820, '#0a274e');
    return (t) => { const p = go(t, B(.5), B(2.7), 'glide'); show(box, go(t, .05, .2)); inner.style.transform = `translateY(${-3300 * p}px)`; inner.style.filter = `blur(${Math.sin(p * Math.PI) * 5}px)`; count.lastChild.textContent = p < 1 ? `${Math.round(128000 * p).toLocaleString('en')} 字` : '读完了。就这？'; show(count, go(t, .1, .25)); count.style.transform = `scale(${1 + spring(t, B(2.7), .14)})`; out(t, B(3.1)); };
  },
  glm(root, left) {
    const card = el(root, 'price', { left: left + 30, top: 560 }, '<small>原价</small><s>1 词</s><small>限时价</small><b>1 词</b>'), left2 = el(root, 'pill dark', { left: left + 440, top: 610 }, '<span></span>'), out = wordcard(root, 'bargain', '划算', left + 370, 800, '#3a2a00');
    return (t) => { const p = slam(t, B(.6)); show(card, clamp(p * 3)); card.style.transform = `rotate(${8 * Math.sin(t * 7) * Math.exp(-t * .8)}deg) scale(${mix(2, 1, p)})`; left2.lastChild.textContent = `仅剩 ${Math.max(3, 10 - Math.floor(t * 5))} 个`; show(left2, go(t, B(1.2), B(1.4))); left2.style.transform = `scale(${1 + .04 * Math.sin(t * 20)})`; out(t, B(2.7)); };
  },
  gemini(root, left) {
    // A report to the throne that cannot stop praising.
    const text = '启禀陛下：今日背词 1 个。极其勤勉，极其刻苦，' + '极其'.repeat(60), page = el(root, 'memorial', { left, top: 560 }, '<b>奏折</b><p></p>'), count = el(root, 'pill', { left: left + 420, top: 522 }, '<span></span>'), out = wordcard(root, 'extremely', '极其', left + 60, 846, '#48108c');
    return (t) => { const p = go(t, .05, .35, 'spring'), n = Math.floor(clamp((t - .2) / B(2.9)) ** 2 * text.length); show(page, clamp(p * 3)); page.style.transform = `translateY(${(1 - p) * 90}px) rotate(-2deg)`; page.lastChild.textContent = text.slice(0, n); const much = Math.max(1, Math.floor((n - 14) / 2)); count.lastChild.textContent = `极其 × ${much}`; show(count, go(t, B(1.1), B(1.2))); count.style.transform = `scale(${1 + .05 * Math.sin(t * 40) * (t < B(2.9) ? 1 : 0)})`; out(t, B(3)); };
  },
  grok(root, left) {
    const post = el(root, 'post', { left, top: 560 }, '<b>单词书　第 1 页</b><p>背完 abandon，<br>就等于背完一本。</p><u>@grok 这是真的吗？</u>'), stamp = el(root, 'verdict', { left: left + 330, top: 600 }, '假的！'), out = wordcard(root, 'debunk', '拆穿', left + 250, 836, '#2c0812');
    return (t) => { const p = go(t, .05, .4, 'spring'); show(post, clamp(p * 3)); post.style.transform = `translateY(${(1 - p) * 90}px) rotate(-2deg)`; show(post.lastChild, go(t, B(.7), B(.9))); const hit = slam(t, B(2.3), .12); show(stamp, clamp(hit * 3)); stamp.style.transform = `rotate(-12deg) scale(${mix(2.8, 1, hit) + spring(t, B(2.3))})`; out(t, B(2.9)); };
  },
};

function panel(root, id, index) {
  const { name, call, ground, ink, side, tall, top, line, hit, size } = WHO[id], box = el(root, 'panel ' + id, { inset: 0, background: `linear-gradient(${side > 0 ? 115 : 245}deg, ${ground[0]}, ${ground[1]})` });
  const dots = el(box, 'dots', {}), rays = el(box, 'rays', { left: side > 0 ? 1330 : 590, top: 560 }), band = el(box, 'call', { top: 330, color: ground[0] }, `<span>${`${call}　`.repeat(6)}</span>`);
  const cut = el(box, 'cut', { background: '#fff', left: side > 0 ? 1010 : 640 }), art = picture(box, ART + id + '.webp', tall * ({ deepseek: 1108 / 2006, claude: 1612 / 2973, gpt: 1611 / 2953, qwen: 1494 / 2879, kimi: 1059 / 1964, glm: 1017 / 1881, gemini: 1654 / 2776, grok: 1652 / 2781 }[id]), { top, filter: 'drop-shadow(0 0 0 #fff) drop-shadow(18px 26px 0 rgb(0 0 0 / 28%))' }), wide = parseFloat(art.style.width), stand = side > 0 ? 1370 - wide / 2 : 550 - wide / 2;
  const left = side > 0 ? 120 : 1010, plate = el(box, 'plate2', { left, top: 86, background: ink }, `<small>No.${index + 1}</small>${name}`), figure = { at: null };
  const says = line.map((part, i) => shout(box, part, { left: left + (i ? 26 : 0), top: (id === 'claude' ? 226 : 214) + i * (id === 'claude' ? 126 : 168), fontSize: id === 'claude' ? 106 : part.length > 6 ? size ?? 130 : 148, ...(id === 'claude' ? { fontFamily: 'Montserrat, "Segoe UI Black", "Arial Black", sans-serif' } : {}), tilt: -3, ink }));
  const joke = JOKES[id](box, left, figure), minis = POSES[id].map((pose) => picture(box, `${ART}${id}-${pose}.webp`, 250, { left: side > 0 ? 900 : 700, top: 780 }));
  return (t) => {
    // Her own seconds: she is on for four beats.
    const on = t >= -.12 && t < B(4); show(box, on ? 1 : 0); if (!on) return; const p = go(t, -.12, .16, 'out'), leave = go(t, B(3.72), B(4), 'in');
    box.style.clipPath = side > 0 ? `polygon(${(1 - p) * 118 - 18}% 0, 100% 0, 100% 100%, ${(1 - p) * 118}% 100%)` : `polygon(0 0, ${p * 118}% 0, ${p * 118 - 18}% 100%, 0 100%)`;
    dots.style.backgroundPosition = `${t * 60 * side}px ${t * 40}px`; rays.style.transform = `translate(-50%,-50%) rotate(${t * 14}deg)`; band.firstChild.style.transform = `translateX(${-200 - t * 210}px)`; cut.style.transform = `skewX(${-11 * side}deg) scaleY(1)`; show(cut, .16);
    const come = go(t, -.06, .3, 'spring'); art.style.left = stand + side * (1 - come) * 900 - side * t * 14 + 'px'; art.style.transform = `scale(${1 + .03 * go(t, .2, 2, 'line') + spring(t, B(hit), .05)})`;
    const nail = slam(t, .22); plate.style.transform = `translateX(${(1 - nail) * -300}px) skewX(-9deg)`; show(plate, clamp(nail * 3)); says[0](t, .16); says[1](t, B(hit)); joke(t);
    const pose = t < B(2.2) ? 0 : t < B(3.3) ? 1 : 2, hop = Math.abs(Math.sin((t / BEAT) * Math.PI)) * 26; for (const [i, mini] of minis.entries()) { show(mini, i === pose ? go(t, .1, .2) : 0); const [x, y] = figure.at ?? [side > 0 ? 1015 : 815, 905]; put(mini, { left: x - 125, top: y - parseFloat(mini.style.height) / 2 - hop + leave * 300 }); }
  };
}

export async function cast(root, { light }) {
  root.style.perspective = '1600px';
  const plain = type(root, '以上，很严肃。', { x: 960, y: 470, size: 74, weight: 500, align: 'center', name: 'serif', at: B(.7), until: B(2.6), out: .12 }), enough = el(root, 'enough', { left: 0, top: 380, width: W }, '不装了。'), crack = el(root, 'crack', {});
  const panels = IDS.map((id, i) => panel(root, id, i)), white = el(root, 'white', {});

  // The app in the colours of whoever is chosen, one a beat. She stands behind the phone.
  const height = 1010, width = height * 1234 / 2548, handset = (parent, left, names) => { const phone = el(parent, 'handset', { left, top: 34, width, height, borderRadius: width * .158 }), glass = el(phone, 'glass', { left: 0, top: 0, width, height, borderRadius: width * .15 }); return { phone, screens: names.map((name) => picture(glass, TEX + name + '.png', width, { left: 0, top: 0 })) }; };
  const shop = el(root, 'shop', {}), wall = el(shop, 'dots', {}), behind = IDS.map((id) => picture(shop, ART + id + '.webp', 660, { filter: 'drop-shadow(16px 22px 0 rgb(0 0 0 / 26%))' })), wear = handset(shop, 1330, IDS);
  const icon = el(shop, 'homeicon', { left: 128, top: 640 }), faces = IDS.map((id) => picture(icon, `/launcher/icon_${id}.webp`, 236, { left: 0, top: 0 })), label = el(shop, 'homename', { left: 128, top: 888, width: 236 }, 'Lexis'), own = el(shop, 'smalltag', { left: 400, top: 740, fontSize: 46, lineHeight: 1.45, textShadow: '0 4px 14px rgb(0 0 0 / 55%)' }, '图标，也能换成<br>你自己的图片。');
  const wears = [['选谁，', 36, 39.8, 150, 150], ['就换谁的主题。', 36.8, 39.8, 330, 126], ['配色、图标、', 40, 43.9, 150, 126], ['连手机桌面，都跟着变。', 41, 43.9, 310, 92]].map(([text, at, until, top, fontSize]) => [shout(shop, text, { left: 110, top, fontSize, tilt: -3, ink: '#10131c' }), at, until]);

  // She lives on the screen: four things that happen when somebody plays with her, or does not.
  const home = PETS.map(([id, name, pose, text, more], i) => {
    const [a, b] = WHO[id].ground, box = el(root, 'shop', { background: `linear-gradient(${i % 2 ? 245 : 115}deg, ${a}, ${b})` }), dots = el(box, 'dots', {}), edge = pose.startsWith('edge'), set = handset(box, edge ? 1010 : 1280, [name]), figure = picture(box, `${ART}${id}-${pose}.webp`, edge ? 560 : 610, edge ? { left: 1360, top: 330 } : { left: 440, top: 420 });
    const says = shout(box, text, { left: 110, top: 150, fontSize: text.length > 7 ? 116 : 130, tilt: -3, ink: WHO[id].ink }), tag = el(box, 'smalltag', { left: 124, top: 330, fontSize: 46 }, more); return { box, dots, set, figure, says, tag, edge, pose };
  });

  // One question, three tempers.
  const trio = el(root, 'shop', {}), title = shout(trio, '同一个问题，三种脾气。', { left: 0, top: 48, width: W, fontSize: 118, tilt: -1.5, textAlign: 'center', zIndex: 5, ink: '#10131c' }), only = shout(trio, '人设只管语气。', { left: 0, top: 48, width: W, fontSize: 118, tilt: -1.5, textAlign: 'center', zIndex: 5, ink: '#10131c' });
  const columns = TALKS.map(([id, pose, words, at], i) => {
    const [a, b] = id === 'gpt' ? ['#a99ae8', '#574894'] : WHO[id].ground, box = el(trio, 'column', { left: i * 640, background: `linear-gradient(180deg, ${a}, ${b})`, boxShadow: `0 300px 0 ${b}, 0 -300px 0 ${a}` }), dots = el(box, 'dots', {}), card = el(box, 'piece', { left: 24, top: 232, width: 592, height: 530 }), asked = picture(card, CAP + id + '-ask-20.png', 592, { left: 0, top: -4 }), answer = picture(card, CAP + id + '-answer.png', 592, { left: 0, top: -4 }), bubble = el(card, 'asked', {}, 'affect 和 effect 怎么分？');
    const mini = picture(box, `${ART}${id}-${pose}.webp`, 330, { left: -6, top: 770 }), quote = words.map((text, n) => shout(box, text, { left: 300, top: 806 + n * 104, fontSize: text.length > 5 ? 57 : 74, tilt: -3, ink: WHO[id].ink })); return { box, dots, card, asked, answer, bubble, mini, quote, at };
  });

  // Her words are the learner's to write.
  const desk = el(root, 'shop', { background: `linear-gradient(115deg, ${WHO.deepseek.ground[0]}, ${WHO.deepseek.ground[1]})` }), deskdots = el(desk, 'dots', {}), sheet = el(desk, 'piece', { left: 1050, top: 190, width: 800, height: 660 }), K = 800 / 390, old = picture(sheet, CAP + 'note-old.png', 800, { left: 0, top: -62 * K }), notes = NOTES.map((name) => picture(sheet, CAP + name + '.png', 800, { left: 0, top: -346 * K })), again = ['changed-ask-20', 'changed-answer'].map((name) => picture(sheet, CAP + name + '.png', 800, { left: 0, top: -6 * K })), reply = el(sheet, 'asked wide', {}, 'affect 和 effect 怎么分？'), saved = tap(sheet, 275 * K, (596 - 346) * K, B(69.9));
  const cat = ['happy', 'puffed'].map((pose) => picture(desk, `${ART}deepseek-${pose}.webp`, 430, { left: 420 })), mine = [['人设，', 64, 70.6, 130, 150], ['你来写。', 64.7, 70.6, 306, 150], ['哼，', 71.2, 74.1, 130, 150], ['才不是特意教你的。', 71.9, 74.1, 306, 100], ['改一句，', 74.4, 75.95, 130, 150], ['换个人。', 75, 75.95, 306, 150]].map(([text, at, until, top, fontSize]) => [shout(desk, text, { left: 110, top, fontSize, tilt: -3, ink: '#0b1f6b' }), at, until]), hint = el(desk, 'smalltag', { left: 126, top: 486, fontSize: 44 }, '性格、口头禅、怎么称呼你，都行。');

  // All of them.
  const stage = el(root, 'crowd', {}), beams = el(stage, 'rays', { left: 960, top: 640 }), back = [0, 7, 2, 5, 1, 6, 3, 4].map((i) => ({ i, node: picture(stage, ART + IDS[i] + '.webp', 338, { filter: 'drop-shadow(10px 14px 0 rgb(0 0 0 / 22%))' }) })), crowd = IDS.map((id, i) => ({ a: picture(stage, `${ART}${id}-idle.webp`, 200, { top: 0 }), b: picture(stage, `${ART}${id}-${id === 'claude' ? 'happy-2' : 'happy'}.webp`, 200, { top: 0 }), x: 960 + (i - 3.5) * 232, from: i < 4 ? -400 - i * 200 : 2100 + i * 160 })), last = shout(stage, '选一个，陪你背。', { left: 0, top: 44, width: W, fontSize: 158, tilt: -2, textAlign: 'center', ink: '#10131c' });
  const credit = el(stage, 'credit2', { left: 0, top: 1000, width: W }, '社区同人形象，非各公司官方。图：ZipZipPipe、上善无形、CrossPet、lmy414（CC BY-NC-SA 4.0，非商用）。声音由 AI 合成，不模仿真人。');
  return (t) => {
    plain(t); { const p = slam(t, B(3), .1); show(enough, t < B(3) - .1 || t > B(4) ? 0 : 1); enough.style.transform = `scale(${mix(3.4, 1, p) + spring(t, B(3), .2)}) rotate(${mix(9, -4, p)}deg)`; show(crack, t < B(3) ? 0 : t > B(4) ? 0 : 1); crack.style.transform = `scale(${1 + .06 * go(t, B(3), B(4), 'line')})`; }
    for (const [i, one] of panels.entries()) one(t - B(4 + 4 * i));
    // Every entrance is a blow: one white frame, and the picture shakes.
    let hit = 0; for (const beat of [3, ...IDS.map((_, i) => 4 + 4 * i), ...IDS.map((_, i) => 36 + i), 44, 46, 48, 50, 52, ...TALKS.map(([, , , at]) => at), 64, 71.2, 76]) hit = Math.max(hit, t >= B(beat) ? Math.exp(-(t - B(beat)) * 16) : 0); show(white, hit > .75 && !(t >= B(37) && t < B(44)) ? .85 : 0); const n = random(Math.round(t * 60) * 5 + 3); root.style.transform = hit > .04 ? `translate(${((n() - .5) * 60 * hit).toFixed(1)}px,${((n() - .5) * 44 * hit).toFixed(1)}px)` : 'none';

    const beat = t / BEAT, hop = Math.abs(Math.sin(beat * Math.PI)), dots = `${t * 60}px ${t * 40}px`;
    const wearing = beat >= 36 && beat < 44; show(shop, wearing ? 1 : 0);
    if (wearing) {
      const i = Math.min(7, Math.floor(beat - 36)), since = (beat - 36 - i) * BEAT, id = IDS[i], [a, b] = WHO[id].ground, flick = spring(since, 0, .05); shop.style.background = `linear-gradient(120deg, ${a}, ${b})`; wall.style.backgroundPosition = dots;
      wear.screens.forEach((node, n) => show(node, n === i ? 1 : 0)); faces.forEach((node, n) => show(node, n === i ? 1 : 0)); wear.phone.style.transform = `rotateY(${-9 + 4 * Math.sin(t * 1.3)}deg) rotateX(3deg) scale(${1 + flick})`;
      const come = go(since, -.02, .2, 'out'); behind.forEach((node, n) => { show(node, n === i ? 1 : 0); if (n === i) put(node, { left: 760 + (1 - come) * 260 - since * 18, top: id === 'grok' ? 10 : 60 }); });
      for (const [say, at, until] of wears) say(t, B(at), B(until)); const seen = beat >= 40; show(icon, seen ? 1 : 0); show(label, seen ? 1 : 0); icon.style.transform = `scale(${mix(.2, 1, go(t, B(40), B(40.6), 'spring')) + flick * 1.6})`; show(own, go(t, B(41.6), B(41.8)));
    }
    home.forEach(({ box, dots: wall2, set, figure, says, tag, edge, pose }, i) => {
      const from = 44 + 2 * i, on = beat >= from && beat < from + 2, own = t - B(from); show(box, on ? 1 : 0); if (!on) return; wall2.style.backgroundPosition = dots; const come = go(own, -.04, .3, 'spring');
      set.phone.style.transform = `rotateY(${(i % 2 ? 9 : -9) + 3 * Math.sin(own * 2)}deg) rotateX(3deg) translateY(${(1 - come) * 240}px)`; says(t, B(from) + .05); show(tag, go(own, .42, .52));
      figure.style.transformOrigin = '50% 100%'; figure.style.transform = edge ? `translateX(${(1 - come) * 620 + 14 * Math.sin(own * 5)}px)` : pose === 'pat' ? `translateY(${(1 - come) * 500}px) rotate(${4 * Math.sin(own * 12)}deg) scale(${1 + .02 * Math.sin(own * 24)},${1 - .03 * Math.sin(own * 24)})` : pose === 'dizzy' ? `translateY(${(1 - come) * 500}px) rotate(${13 * Math.sin(own * 9)}deg)` : `translateY(${(1 - come) * 500}px) scale(${1 + .012 * Math.sin(own * 3)},${1 - .02 * Math.sin(own * 3)})`;
    });
    const asking = beat >= 52 && beat < 64; show(trio, asking ? 1 : 0);
    if (asking) {
      title(t, B(52.1), B(62.2)); only(t, B(62.4));
      columns.forEach(({ box, dots: wall2, card, asked, answer, bubble, mini, quote, at }, i) => {
        const come = go(t, B(52 + i * .22) - .06, B(52.7 + i * .22), 'spring'), now = t >= B(at), since = t - B(at), next = columns[i + 1]?.at ?? 63.2, lit = now && beat < next ? 1 : beat >= 62.4 ? .92 : now ? .66 : .6; box.style.transform = `translateY(${(1 - come) * (i % 2 ? -1100 : 1100)}px)`; box.style.filter = `brightness(${mix(lit, 1, beat < 54 ? .7 : 0)})`; wall2.style.backgroundPosition = dots;
        show(asked, now ? 0 : 1); show(bubble, now ? 0 : 1); show(answer, now ? 1 : 0); card.style.transform = `rotate(${[-1.2, .8, -.8][i]}deg) scale(${1 + (now ? spring(since, 0, .1) : 0)})`; quote.forEach((say, n) => say(t, B(at) + .1 + n * .62));
        show(mini, now ? go(since, 0, .06) : 0); mini.style.transformOrigin = '50% 100%'; mini.style.transform = `translateY(${(1 - go(since, 0, .35, 'spring')) * 260 - (now && beat < next ? hop * 26 : 0)}px)`;
      });
    }
    const writing = beat >= 64 && beat < 76; show(desk, writing ? 1 : 0);
    if (writing) {
      deskdots.style.backgroundPosition = dots; const other = beat >= 71.2, typed = Math.min(9, Math.floor((beat - 66) / 3.4 * 10)), name = beat < 65.6 ? 'old' : beat < 70.1 ? Math.max(0, typed) : beat < 70.7 ? 10 : 'talk';
      show(old, name === 'old' ? 1 : 0); notes.forEach((node, n) => show(node, name === n ? 1 : 0)); show(again[0], name === 'talk' && !other ? 1 : 0); show(reply, name === 'talk' && !other ? 1 : 0); show(again[1], other ? 1 : 0); saved(t);
      const flick = [64, 65.6, 70.1, 70.7, 71.2].reduce((most, at) => most + spring(t, B(at), .04), 0); sheet.style.transform = `translateX(${(1 - go(t, B(64) - .04, B(64.6), 'spring')) * 900}px) rotate(${1.4 + .5 * Math.sin(t * 1.4)}deg) scale(${1 + flick})`;
      cat.forEach((node, n) => { show(node, (n === 1) === other ? 1 : 0); node.style.top = 1050 - parseFloat(node.style.height) - (other ? 0 : hop * 30) + (1 - go(t, B(64), B(64.5), 'spring')) * 620 + 'px'; node.style.transformOrigin = '50% 100%'; node.style.transform = n ? `scale(${1 + spring(t, B(71.2), .16)}) rotate(${beat < 74.4 ? -3 : 0}deg)` : 'none'; });
      for (const [say, at, until] of mine) say(t, B(at), B(until)); show(hint, go(t, B(66), B(66.3)) * (1 - go(t, B(70.4), B(70.6))));
    }

    const all = t >= B(76); show(stage, all ? 1 : 0); if (!all) return; last(t, B(77)); show(credit, go(t, B(76.6), B(77)));
    beams.style.transform = `translate(-50%,-50%) rotate(${t * 9}deg)`;
    for (const { i, node } of back) { const p = go(t, B(76) - .08 + Math.abs(i - 3.5) * .05, B(77) + Math.abs(i - 3.5) * .05, 'spring'); put(node, { left: 960 + (i - 3.5) * 229 - 169, top: mix(1150, 268 + Math.abs(i - 3.5) * 14 - (IDS[i] === 'grok' ? 22 : 0), p) }); }
    for (const [i, { a, b, x, from }] of crowd.entries()) { const p = go(t, B(76) - .1 + i * .02, B(77) - .04 + i * .02, 'out'), up = t > B(77) ? Math.abs(Math.sin((t / BEAT + (i % 2) * .5) * Math.PI)) * 44 : Math.abs(Math.sin((t * 6 + i) * Math.PI)) * 24, cheer = t > B(77); for (const node of [a, b]) { show(node, (node === b) === cheer ? 1 : 0); put(node, { left: mix(from, x, p) - 100, top: 984 - parseFloat(node.style.height) - up }); } }
  };
}
