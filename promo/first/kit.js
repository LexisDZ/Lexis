/** Small helpers for a film drawn from the clock alone: the same second always gives the same picture. */
export const W = 1920, H = 1080;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, x) => a + (b - a) * x;
const EASE = {
  line: (x) => x,
  out: (x) => x >= 1 ? 1 : (1 - 2 ** (-9 * x)) / (1 - 2 ** -9),
  in: (x) => x ** 3,
  soft: (x) => x * x * x * (x * (x * 6 - 15) + 10),
  glide: (x) => x < .5 ? 16 * x ** 5 : 1 - (-2 * x + 2) ** 5 / 2,
  spring: (x) => x >= 1 ? 1 : 1 - Math.exp(-6.2 * x) * Math.cos(8.6 * x),
};
/** How far between two moments, 0 to 1. */
export const go = (t, from, to, ease = 'soft') => EASE[ease](clamp((t - from) / (to - from)));
/** Up and down again. */
export const pulse = (t, at, rise = .08, fall = .5) => t < at ? go(t, at - rise, at, 'soft') : 1 - go(t, at, at + fall, 'out');
export function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function el(parent, name = '', style = {}, html) {
  const node = document.createElement('div');
  if (name) node.className = name;
  put(node, style);
  if (html !== undefined) node.innerHTML = html;
  parent.append(node);
  return node;
}
const PX = new Set(['left', 'top', 'right', 'bottom', 'width', 'height', 'fontSize', 'borderRadius']);
export function put(node, style) { for (const [key, value] of Object.entries(style)) node.style[key] = typeof value === 'number' && PX.has(key) ? value + 'px' : value; }
export function show(node, opacity) { node.style.opacity = opacity; node.style.visibility = opacity > .002 ? 'visible' : 'hidden'; }

const pictures = new Map();
export async function preload(urls) { await Promise.all(urls.map(async (url) => { const image = new Image(); image.src = url; await image.decode(); pictures.set(url, image); })); }
/** A captured piece of the app, `width` pixels wide, sharp at any size because it was taken at three times its own. */
export function picture(parent, url, width, style = {}) {
  const image = pictures.get(url), node = image.cloneNode(); node.className = 'picture'; node.style.width = width + 'px'; node.style.height = width * image.naturalHeight / image.naturalWidth + 'px'; put(node, style); parent.append(node); return node;
}

/** Type that comes into focus letter by letter and leaves the same way. `in` and `out` are seconds of the film. */
/** What the name means. The wording is the owner's: keep it as it is. */
export const SLOGAN = '你是<a>伯牙</a>，它是<b>子期</b>，真正<b>懂你</b>的 Agent';
/** `clauses`: a time for each part of a sentence, so that every part up to a comma arrives on a beat of its own. */
export function type(parent, text, { x = 0, y = 0, size = 96, weight = 600, align = 'left', name = '', at = 0, clauses, until = 1e9, step = .032, rise = .32, time = .95, width, line = 1.22, space = '-.02em', out = .42 }) {
  const box = el(parent, 'type ' + name, { left: x, top: y, fontSize: size, fontWeight: weight, textAlign: align, lineHeight: line, letterSpacing: space, ...(width ? { width } : {}) });
  if (align === 'center') box.style.transform = 'translateX(-50%)'; if (align === 'right') box.style.transform = 'translateX(-100%)';
  const letters = []; let clause = 0, first = 0;
  for (const [index, row] of text.split('\n').entries()) {
    const rowBox = document.createElement('div'); rowBox.className = 'row'; box.append(rowBox);
    // Latin words stay in one piece, so that they are never broken or oddly spaced.
    for (const part of row.match(/<[^>]+>[^<]*<\/[^>]+>|[A-Za-z0-9.,%'’&()\-]+|\s+|./gu) ?? []) {
      const tagged = /^<(\w+)>([^<]*)<\/\w+>$/.exec(part), span = document.createElement('span'); span.className = tagged ? 'letter ' + tagged[1] : 'letter'; span.textContent = tagged ? tagged[2] : part; rowBox.append(span); const order = letters.length + index * 3; letters.push({ span, order, from: clauses ? clauses[clause] + (letters.length - first) * step : at + order * step }); if (clauses && part.endsWith('，')) { clause++; first = letters.length; }
    }
  }
  return (t) => {
    const last = letters.length ? letters.at(-1).order : 0;
    if (t < (clauses?.[0] ?? at) || t > until + out + .08 + last * .008) { box.style.visibility = 'hidden'; return; }
    box.style.visibility = 'visible';
    for (const { span, order, from } of letters) {
      const p = go(t, from, from + time, 'out'), q = go(t, until + order * .008, until + order * .008 + out, 'soft'), blur = (1 - p) * size * .16 + q * size * .13;
      span.style.opacity = p * (1 - q); span.style.transform = `translateY(${((1 - p) * rise - q * .16).toFixed(4)}em)`; span.style.filter = blur > .15 ? `blur(${blur.toFixed(2)}px)` : 'none';
    }
  };
}
/** A dimple of light where a finger lands. */
export function tap(parent, x, y, at) {
  const ring = el(parent, 'tap', { left: x, top: y }), dot = el(parent, 'tap dot', { left: x, top: y });
  return (t) => { const d = go(t, at - .22, at, 'soft'), p = go(t, at, at + .7, 'out'); show(dot, d * (1 - go(t, at + .06, at + .34))); dot.style.transform = `translate(-50%,-50%) scale(${mix(1.7, 1, d)})`; show(ring, t < at ? 0 : (1 - p) * .9); ring.style.transform = `translate(-50%,-50%) scale(${mix(.5, 2.6, p)})`; };
}
export const px = (n) => n.toFixed(2) + 'px';
