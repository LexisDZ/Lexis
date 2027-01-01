/**
 * The voice's pronunciation data, one set per accent in web/public/voice:
 *   gb.txt, us.txt                 word<TAB>phonemes, sorted; a word with several readings adds |VERB=…, the plain one first
 *   gb-letters.txt, us-letters.txt what each letter sounds like among its neighbours, counted from those words
 * usage: node web/scripts/build-pronunciation.mjs <misaki-0.9.4-py3-none-any.whl unpacked> [--test [gb|us]]
 * misaki (Apache-2.0) gives the words; the bundled ECDICT subset (MIT) adds those it lacks, from their phonetics.
 * --test keeps 1.5% of the words back and reports how many of them the letters alone get right; it writes nothing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const [source, flag] = process.argv.slice(2);
if (!source) throw new Error('用法：node web/scripts/build-pronunciation.mjs <解开的 misaki 0.9.4> [--test]');
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = join(web, 'public/voice');
const load = (path) => import('data:text/javascript,' + encodeURIComponent(ts.transpileModule(readFileSync(join(web, path), 'utf8'), { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText));
const { contexts, find, fits, guess } = await load('src/voice/spelling.ts'), { fromIpa } = await load('src/voice/ipa.ts'), { modernPhonetic } = await load('src/lib/lookup.ts');
const read = (name) => JSON.parse(readFileSync(join(source, 'misaki/data', name + '.json'), 'utf8'));

function dictionary(accent) {
  // Checked entries win over the machine-made ones.
  const words = { ...read(accent + '_silver'), ...read(accent + '_gold') }, lines = new Map();
  for (const [word, entry] of Object.entries(words)) {
    if (/[\t\n|]/.test(word)) throw new Error('unexpected sign in ' + word);
    const { DEFAULT, ...others } = typeof entry === 'string' ? { DEFAULT: entry } : entry;
    lines.set(word, [DEFAULT, ...Object.entries(others).map(([tag, sounds]) => tag + '=' + (sounds ?? ''))].join('|'));
  }
  return lines;
}

const plain = (sounds) => sounds.replace(/[ˈˌ]/g, ''), isVowel = (sounds) => /[AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻᵊ]/.test(sounds);
/** One unit is a sound with its stress in front and its length behind; every letter takes none, one or two. */
const units = (sounds) => sounds.match(/[ˈˌ]?.ː?/gu) ?? [];
function align(word, sounds, chance) {
  const wide = sounds.length + 1, best = new Float64Array((word.length + 1) * wide).fill(-Infinity), took = new Int8Array(best.length);
  best[0] = 0;
  for (let at = 0; at < word.length; at++) for (let used = 0; used < wide; used++) {
    const so = best[at * wide + used];
    if (so > -Infinity) for (let take = 0; take <= 2 && used + take < wide; take++) {
      const score = so + chance(word[at], sounds.slice(used, used + take)), to = (at + 1) * wide + used + take;
      if (score > best[to]) { best[to] = score; took[to] = take; }
    }
  }
  if (best.at(-1) === -Infinity) return null;
  const parts = [];
  for (let at = word.length, used = sounds.length; at; at--) { const take = took[at * wide + used]; parts.unshift(sounds.slice(used - take, used).join('')); used -= take; }
  return parts;
}
/** Expectation–maximisation: a rough first alignment, then three better ones, each from the counts of the one before. */
function aligned(words) {
  let chance = (letter, taken) => taken.length !== 1 ? -3 - taken.length / 4 : isVowel(taken[0]) === 'aeiouy'.includes(letter) ? 0 : -3;
  for (let round = 0; ; round++) {
    const result = (round < 3 ? words.filter((_, at) => at % 4 === 0) : words).map(([word, sounds]) => [word, align(word, units(sounds), chance)]).filter(([, parts]) => parts);
    if (round === 3) return result;
    const count = new Map(), total = new Map();
    for (const [word, parts] of result) for (let at = 0; at < word.length; at++) { const key = word[at] + plain(parts[at]); count.set(key, (count.get(key) ?? 0) + 1); total.set(word[at], (total.get(word[at]) ?? 0) + 1); }
    chance = (letter, taken) => { const seen = count.get(letter + plain(taken.join(''))); return seen ? Math.log(seen / total.get(letter)) : -16; };
  }
}
const LEAST = 5, KINDS = 5;
function letters(words) {
  const nodes = new Map();
  for (const [word, parts] of aligned(words)) {
    let last = '', set = false;
    for (let at = 0; at < word.length; at++) {
      for (const key of contexts(word, at, last, set)) { let node = nodes.get(key); if (!node) nodes.set(key, node = new Map()); node.set(parts[at], (node.get(parts[at]) ?? 0) + 1); }
      last = parts[at];
      set ||= last.includes('ˈ');
    }
  }
  const lines = [];
  for (const [key, node] of nodes) {
    const total = [...node.values()].reduce((sum, count) => sum + count, 0), wider = nodes.get(key.slice(0, key.lastIndexOf(',')));
    // Too rare to say anything, or nothing the wider surroundings had not settled already.
    if (key.includes(',') && (total < LEAST || (node.size === 1 && wider?.size === 1))) continue;
    lines.push(key + '\t' + [...node].sort((a, b) => b[1] - a[1]).slice(0, key.includes(',') ? KINDS : 40).map(([sounds, count]) => sounds + '=' + count).join(' '));
  }
  return lines;
}
/** People in the bundled articles and other common names that neither source has, by hand. */
const NAMES = Object.entries({ Mia: 'ˈmiːə', Omar: 'ˈəʊmɑː(r)', Nadia: 'ˈnɑːdiə', Okoro: 'əˈkɔːrəʊ', Ivan: 'ˈaɪvən', Emil: 'eˈmiːl', Theo: 'ˈθiːəʊ', Marta: 'ˈmɑːtə', Sorel: 'səˈrel', Dana: 'ˈdeɪnə', Lin: 'lɪn', Adeyemi: 'ˌædeɪˈjemi', Neil: 'niːl', Joan: 'dʒəʊn', Geoffrey: 'ˈdʒefri', Geoff: 'dʒef', Liz: 'lɪz', Harriet: 'ˈhæriət', Kenneth: 'ˈkenɪθ', Julie: 'ˈdʒuːli', Kim: 'kɪm', Linda: 'ˈlɪndə', Reagan: 'ˈreɪɡən', Katherine: 'ˈkæθrɪn', Jacques: 'ʒæk', Jamie: 'ˈdʒeɪmi', Robbie: 'ˈrɒbi', Frederick: 'ˈfredrɪk', Maureen: 'ˈmɔːriːn', Doug: 'dʌɡ', Elaine: 'ɪˈleɪn', Nicola: 'ˈnɪkələ', Carolyn: 'ˈkærəlɪn', Gavin: 'ˈɡævɪn', Erika: 'ˈerɪkə', Clarke: 'klɑːk', Jo: 'dʒəʊ', Li: 'liː', Wang: 'wæŋ', Zhang: 'dʒæŋ', Chen: 'tʃen', Liu: 'ljuː', Xiaoming: 'ʃaʊˈmɪŋ', Xiaohong: 'ʃaʊˈhɒŋ', Mei: 'meɪ', Ming: 'mɪŋ', Priya: 'ˈpriːə', Aisha: 'aɪˈiːʃə', Fatima: 'ˈfætɪmə', Yuki: 'ˈjuːki', Hiro: 'ˈhɪərəʊ', Zoe: 'ˈzəʊi', Chloe: 'ˈkləʊi', Liam: 'ˈliːəm', Noah: 'ˈnəʊə', Ethan: 'ˈiːθən', Olivia: 'əˈlɪviə', Sofia: 'səˈfiːə', Leo: 'ˈliːəʊ', Maya: 'ˈmaɪə', Lena: 'ˈleɪnə', Nina: 'ˈniːnə', Ravi: 'ˈrɑːvi', Diego: 'diˈeɪɡəʊ', Luca: 'ˈluːkə', Hana: 'ˈhɑːnə', Elena: 'eˈleɪnə', Carlos: 'ˈkɑːlɒs', Lexis: 'ˈleksɪs' });
const sorted = (lines) => lines.sort((a, b) => { const x = a.slice(0, a.indexOf('\t')), y = b.slice(0, b.indexOf('\t')); return x < y ? -1 : x > y ? 1 : 0; }).join('\n');

/** The dictionary's phonetics are British; an American r is heard where one is written. */
function american(ipa, word) {
  const r = /r/.test(word);
  return ipa.replace(/ɪə(?!r)/g, r ? 'ɪr' : 'iə').replace(/ʊə(?!r)/g, r ? 'ʊr' : 'uə').replace(/eə(?!r)/g, 'er').replace(/ɑː(?!r)/g, /ar/.test(word) ? 'ɑr' : /a(?:ss|st|sk|sp|th|ff|ft|nc|nt)/.test(word) ? 'æ' : 'ɑ').replace(/ɔː(?!r)/g, /or|oar|our|oor|war|quar/.test(word) ? 'ɔr' : 'ɔ').replace(/ə$/, /(?:r|re)$/.test(word) ? 'ər' : 'ə');
}
const heads = JSON.parse(readFileSync(join(web, 'src/lib/ecdict-lookup.json'), 'utf8')).entries.split('\n').map((line) => line.split('\t')).filter(([word, phonetic]) => phonetic && /^[A-Za-z][a-z]{2,}$/.test(word));

for (const accent of flag === '--test' && process.argv[4] ? [process.argv[4]] : ['gb', 'us']) {
  const british = accent === 'gb', lines = dictionary(accent), simple = [...lines].filter(([word, sounds]) => /^[a-z]{2,}$/.test(word) && !sounds.includes('|'));
  const signs = ([word, phonetic]) => { const ipa = modernPhonetic(phonetic, word); return ipa ? fromIpa(british ? ipa : american(ipa, word), british) : null; };
  if (flag === '--test') {
    let seed = 7;
    const held = [], rest = [];
    for (const word of simple) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; (seed / 0x7fffffff < .015 ? held : rest).push(word); }
    const table = sorted(letters(rest)), share = (test) => (held.filter(([word, sounds]) => test(guess(table, word) ?? '', sounds)).length / held.length * 100).toFixed(1) + '%';
    console.log(accent, held.length, 'words kept back: exactly right', share((a, b) => a === b), ', right but for the stress', share((a, b) => plain(a) === plain(b)));
    console.log('  their true sounds pass as possible', (held.filter(([word, sounds]) => fits(table, word, sounds)).length / held.length * 100).toFixed(1) + '%', ', those of another word', (held.filter(([word], at) => fits(table, word, held[(at + 7) % held.length][1])).length / held.length * 100).toFixed(1) + '%');
    const both = heads.filter(([word]) => lines.has(word) && !lines.get(word).includes('|')).map((head) => [head[0], signs(head), lines.get(head[0])]).filter(([, a]) => a);
    const loose = (text) => plain(text).replace(/ᵊ|ə|ᵻ|ɪ(?=ə|ʤ|t|d|s|z)|ɪ/g, '').replace(/ː/g, '').replace(/T|ɾ/g, 't');
    console.log('  ECDICT phonetics against misaki', both.length, 'words: same', (both.filter(([, a, b]) => a === b).length / both.length * 100).toFixed(1) + '%', ', same but for stress and weak vowels', (both.filter(([, a, b]) => loose(a) === loose(b)).length / both.length * 100).toFixed(1) + '%');
    console.log('  ' + both.filter(([, a, b]) => loose(a) !== loose(b)).filter((_, at) => at % 601 === 0).map((row) => row.join(' ')).join(' | '));
    continue;
  }
  const table = sorted(letters(simple)), known = (word) => lines.has(word) || lines.has(word[0].toUpperCase() + word.slice(1)) || lines.has(word.toLowerCase());
  let added = 0;
  for (const [name, ipa] of NAMES) if (!lines.has(name)) { const sounds = fromIpa(british ? ipa : american(ipa, name.toLowerCase()), british); if (!sounds) throw new Error('signs: ' + name); lines.set(name, sounds); }
  for (const head of heads) {
    const [word] = head;
    if (known(word) || ['s', 'es', 'd', 'ed', 'ing'].some((end) => word.endsWith(end) && known(word.slice(0, -end.length) || '-'))) continue;
    const sounds = signs(head);
    if (sounds && fits(table, word, sounds)) { lines.set(word, sounds); added++; }
  }
  writeFileSync(join(out, accent + '.txt'), sorted([...lines].map(([word, sounds]) => word + '\t' + sounds)));
  writeFileSync(join(out, accent + '-letters.txt'), table);
  console.log(accent, lines.size, 'words,', added, 'of them from ECDICT;', table.split('\n').length, 'letter surroundings,', (table.length / 1e6).toFixed(1), 'MB');
}
