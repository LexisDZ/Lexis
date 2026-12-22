// Compares scheduling and round-building rules on a simulated learner. Not evidence about real people:
// the "true" memory below is FSRS-6 with its published default parameters, scaled up and down.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const lib = resolve(dirname(fileURLToPath(import.meta.url)), '../src/lib');
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
  const module = { exports: {} }; cache.set(path, module);
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInThisContext('(function(require,module,exports){' + source + '\n})')((name) => load(resolve(dirname(path), name + (name.endsWith('.json') ? '' : '.ts'))), module, module.exports);
  return module.exports;
}
export const { schedule } = load(join(lib, 'local-scheduler.ts'));

const w = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const FACTOR = 0.9 ** (-1 / w[20]) - 1;
const clampD = (d) => Math.min(10, Math.max(1, d));
const D0 = (g) => clampD(w[4] - Math.exp(w[5] * (g - 1)) + 1);
export const recallChance = (memory, day) => memory ? (1 + FACTOR * Math.max(0, day - memory.day) / memory.s) ** -w[20] : 0;
/** Grade 1 = missed, 3 = recalled. `strength` scales how long this learner keeps things. */
export function remember(memory, grade, day, strength = 1) {
  if (!memory) return { s: w[grade - 1] * strength, d: D0(grade), day };
  let { s, d } = memory;
  if (day === memory.day) s *= Math.max(grade >= 3 ? 1 : 0, Math.exp(w[17] * (grade - 3 + w[18])) * s ** -w[19]);
  else {
    const r = recallChance(memory, day);
    s = grade === 1 ? Math.min(s, w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - r)) * strength)
      : s * (1 + Math.exp(w[8]) * (11 - d) * s ** -w[9] * (Math.exp(w[10] * (1 - r)) - 1));
  }
  const next = d - w[6] * (grade - 3) * (10 - d) / 9;
  return { s: Math.max(0.01, s), d: clampD(w[7] * D0(4) + (1 - w[7]) * next), day };
}
export function randomFrom(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Seconds per card, tap to tap. Assumptions, not measurements. */
const PASS = { form: 15, meaning: 10, sentence: 45 }, MISS = 10;
const LAG = 10, MIN_LAG = 4;
/**
 * One learner practising every day. Each word has a form target and, once its form was recalled on a later day,
 * a meaning target and a sentence target. Options:
 * tasks    - 'separate': every target keeps its own full schedule; 'covered': the meaning is asked again only while
 *            the form is weaker or was missed, or after `stretch` times its interval; sentences only use time that is left;
 * transfer - share of the benefit a form recall gives to the memory of the meaning (0 to 1): the unknown that matters;
 * cards    - a fixed round size, once a day, as before; otherwise the round is as long as `minutes` allows;
 * extra    - how many words not yet due are asked early in time left over; `extraPick` says which: the often missed
 *            ones ('weak', what a learning review strengthens) or any ('any').
 */
export function simulate({ days = 120, seed = 1, strength = 1, newLimit = 6, minutes = 20, cards = Infinity, tasks = 'covered', stretch = 4, transfer = 0.5, step = 0, order = 'overdue', pause = [], knownOdds = 0.1, plan = schedule, extra = 0, extraPick = 'weak' }) {
  const random = randomFrom(seed), words = [];
  const spent = { form: 0, meaning: 0, sentence: 0 };
  const late = (x, day) => (day - x.last) / Math.max(1, x.due - x.last);
  const by = { overdue: (day) => (a, b) => late(b, day) - late(a, day) || a.p.stability - b.p.stability, likely: (day) => (a, b) => late(a, day) - late(b, day), stable: () => (a, b) => b.p.stability - a.p.stability }[order];
  let reviews = 0, passed = 0;
  for (let day = 0; day < days; day++) {
    if (pause.length && day >= pause[0] && day < pause[1]) continue;
    let left = minutes * 60, count = 0;
    const fits = (kind, twice) => { const cost = (PASS[kind] + step) * (twice ? 2 : 1); if (count >= cards || cost > left) return false; left -= cost; count++; return true; };
    const covered = (word) => tasks === 'covered' && word.meaning.passed && word.form.passed && word.form.p.stability >= word.meaning.p.stability && late(word.meaning, day) < stretch;
    const used = new Set(), queue = [];
    const due = words.flatMap((word) => ['form', 'meaning', 'sentence'].filter((kind) => word[kind]?.p && word[kind].due <= day).map((kind) => word[kind])).sort(by(day));
    const take = (x, twice) => { if (used.has(x.word) || !fits(x.kind, twice)) return; used.add(x.word); queue.push(x); };
    const later = (x) => tasks === 'covered' && x.kind === 'sentence';
    for (const x of due) if (!later(x) && !(x.kind === 'meaning' && covered(x.word))) take(x);
    const follow = (kind) => { for (const word of words) if (word.spaced && !word[kind] && (kind === 'meaning' || word.meaning)) { const x = { word, kind }; if (used.has(word) || !fits(kind)) continue; word[kind] = x; used.add(word); queue.push(x); } };
    follow('meaning');
    if (tasks === 'separate') follow('sentence');
    const reviewCards = queue.splice(0);
    const fresh = [];
    while (fresh.length < newLimit && fits('form', true)) { const word = { known: random() < knownOdds }; word.form = { word, kind: 'form' }; words.push(word); fresh.push(word.form); }
    if (tasks === 'covered') { for (const x of due) if (later(x)) take(x); follow('sentence'); }
    if (extra) {
      const early = words.map((word) => word.form).filter((x) => x.p && x.due > day && day - x.last >= 1 && !used.has(x.word) && (extraPick === 'any' || x.p.lapses >= 2));
      for (const x of early.sort((a, b) => extraPick === 'any' ? late(b, day) - late(a, day) : b.p.lapses - a.p.lapses || late(b, day) - late(a, day)).slice(0, extra)) take(x);
    }
    const rest = [...reviewCards, ...queue.splice(0)], behind = Math.min(rest.length, Math.max(0, LAG + 1 - fresh.length));
    queue.push(...rest.slice(0, rest.length - behind), ...fresh, ...rest.slice(rest.length - behind));
    for (let at = 0; at < queue.length; at++) {
      const x = queue[at], { word, kind } = x;
      const chance = x.m ? recallChance(x.m, day) * (x.m.day === day ? 0.85 : 1) : kind === 'form' ? Number(word.known) : kind === 'meaning' ? recallChance(word.form.m, day) ** (1 - transfer / 2) : 0.95;
      const ok = random() < chance, sameDay = x.on === day, tries = sameDay ? x.tries : 0;
      const next = plan(x.p, { rating: ok ? 'good' : 'again', correctness: ok ? 'correct' : 'incorrect', gap: x.p ? day - x.last : null, triesToday: tries });
      if (kind === 'form') { if (x.p && !sameDay) { reviews++; if (ok) { passed++; word.spaced = true; } } }
      x.m = remember(x.m, ok ? 3 : 1, day, strength);
      // Recalling the form also exercises the link from word to meaning, to an unknown degree.
      if (kind === 'form' && ok && word.meaning?.m && !sameDay) { const full = remember(word.meaning.m, 3, day, strength); word.meaning.m = { ...full, s: word.meaning.m.s + transfer * (full.s - word.meaning.m.s), day: transfer ? day : word.meaning.m.day }; }
      Object.assign(x, { p: next, passed: ok, tries: tries + 1, on: day, last: day, due: day + next.days });
      spent[kind] += PASS[kind] + step + (ok ? 0 : MISS);
      const ahead = queue.length - at - 1;
      if (next.days <= 0 && ahead >= MIN_LAG) queue.splice(at + 1 + Math.min(LAG, ahead), 0, x);
    }
  }
  const total = spent.form + spent.meaning + spent.sentence;
  const form = words.reduce((sum, word) => sum + recallChance(word.form.m, days), 0);
  const meaning = words.reduce((sum, word) => sum + (word.meaning?.m ? recallChance(word.meaning.m, days) : recallChance(word.form.m, days)), 0);
  const waits = words.filter((word) => word.form.p && word.form.due < days).map((word) => days - word.form.last);
  return { met: words.length, form, meaning, perDay: total / 60 / days, formPerHour: form / (total / 3600), pass: passed / Math.max(1, reviews), sentenceShare: spent.sentence / total, longestWait: Math.max(0, ...waits) };
}
export function average(options, seeds = 20) {
  const runs = Array.from({ length: seeds }, (_, index) => simulate({ ...options, seed: index + 1 }));
  return Object.fromEntries(Object.keys(runs[0]).map((key) => [key, runs.reduce((sum, run) => sum + run[key], 0) / seeds]));
}
const CASES = {
  'before: 6 cards a day': { cards: 6, tasks: 'separate', step: 3 },
  'time budget, all targets separate': { tasks: 'separate' },
  'time budget, meaning covered, sentences last': { tasks: 'covered' },
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = [];
  for (const strength of [0.5, 1, 2]) for (const transfer of [0, 0.5, 1]) for (const [name, options] of Object.entries(CASES)) {
    const r = average({ strength, transfer, ...options });
    rows.push({ strength, transfer, name, met: Math.round(r.met), form: Math.round(r.form), meaning: Math.round(r.meaning), 'min/day': r.perDay.toFixed(1), 'form/h': r.formPerHour.toFixed(1), pass: r.pass.toFixed(2), sentences: Math.round(r.sentenceShare * 100) + '%', wait: Math.round(r.longestWait) });
  }
  console.table(rows);
}
