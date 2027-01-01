// Turns web/content/ into the JSON the app bundles, and refuses anything the dictionary does not back.
// usage: node web/scripts/build-word-packs.mjs [path/to/ecdict.csv]   (the csv is only needed to check the exam tags)
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'), lib = join(web, 'src/lib'), content = join(web, 'content');
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
  const module = { exports: {} }; cache.set(path, module);
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInThisContext('(function(require,module,exports){' + source + '\n})')((name) => load(resolve(dirname(path), name + (name.endsWith('.json') ? '' : '.ts'))), module, module.exports);
  return module.exports;
}
const dictionary = load(join(lib, 'lookup.ts')).parseDictionary(load(join(lib, 'ecdict-lookup.json')));
const { isGrounded, contrast } = load(join(lib, 'word-screening.ts'));
const problems = [], notes = [];
const has = (text, word) => new RegExp('(^|[^a-z])' + word + '([^a-z]|$)', 'i').test(text);
/** The dictionary writes 帐单 where everybody now writes 账单. */
const modern = (text) => text.replaceAll('帐', '账');
const lines = (file) => readFileSync(join(content, file), 'utf8').split('\n').map((line) => line.trimEnd());

const TAGS = { cet4: (tags) => tags.has('cet4'), cet6: (tags) => tags.has('cet6') && !tags.has('cet4'), ielts: (tags) => tags.has('ielts') };
const tagged = new Map();
const showNotes = process.argv.includes('--notes'), csv = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
process.argv[2] = csv;
if (process.argv[2]) for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  const found = line.match(/^([a-z'-]+),.*?,(?:[^,]*,)?((?:(?:zk|gk|cet4|cet6|ky|toefl|ielts|gre) ?)+),/);
  if (found) tagged.set(found[1], new Set(found[2].split(' ')));
}

const ORDER = ['starter', 'daily', 'travel', 'work', 'cet4', 'cet6', 'ielts', 'paper'];
/** Every word once, whatever packs it is in. */
const entries = new Map(), rowsOf = (file) => lines(file).filter((line) => line && !line.startsWith('#'));
function read(row, at, tag) {
  const [word, meaning, example, phrases = '', task = ''] = row.split('|'), collocations = phrases.split(';').map((text) => text.trim()).filter(Boolean), where = `${at}/${word}`, senses = dictionary.entries.get(word)?.[1].split('\\n');
  if (!senses) problems.push(`${where}: not in the dictionary`);
  else if (!isGrounded(modern(meaning), { word, phonetic: '', senses: senses.map(modern) })) problems.push(`${where}: "${meaning}" is not a listed sense: ${senses.join(' ').slice(0, 90)}`);
  if (!example || !has(example, word)) problems.push(`${where}: the example lacks the word`);
  if (!collocations.length || collocations.some((text) => !has(text, word))) problems.push(`${where}: a collocation lacks the word: ${collocations.filter((text) => !has(text, word))}`);
  if (!/[㐀-鿿]/.test(task) || task.length > 26) problems.push(`${where}: no writing situation, or one that is too long: ${task}`);
  if (tag && process.argv[2] && !TAGS[tag](tagged.get(word) ?? new Set())) problems.push(`${where}: tags are ${[...tagged.get(word) ?? []]}`);
  if (!entries.has(word)) entries.set(word, [word, meaning, example, collocations.join('; '), task].join('\t'));
  return { word, meaning_zh: meaning };
}
const examLists = Object.fromEntries(rowsOf('exam-lists.txt').map((line) => { const [id, words] = line.split(': '); return [id, words.split(' ')]; }));
const heads = readdirSync(join(content, 'packs')).map((file) => file.replace('.txt', '')).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((id) => {
  const [head, ...rows] = lines(`packs/${id}.txt`).filter(Boolean), [title, goal, detail] = head.replace(/^#\s*/, '').split('|'), seen = [];
  for (const row of rows) {
    const item = read(row, id, TAGS[id] && id);
    if (seen.some((other) => other.word === item.word)) problems.push(`${id}/${item.word}: twice in this pack`);
    for (const other of seen) { const kind = contrast(item, other); if (kind) notes.push(`${id}: ${item.word} ~ ${other.word} (${kind})`); }
    seen.push(item);
  }
  return { id, title, goal, detail, words: seen.map((item) => item.word) };
});
for (const row of rowsOf('exam.txt')) { const { word } = read(row, 'exam'); if (heads.some((pack) => pack.words.includes(word))) problems.push(`exam/${word}: already in a pack`); }
const packs = heads.map(({ words, ...pack }) => {
  const all = [...new Set([...words, ...(examLists[pack.id] ?? [])])];
  for (const word of all) if (!entries.has(word)) problems.push(`${pack.id}/${word}: listed without an entry`);
  if (process.argv[2] && TAGS[pack.id]) for (const word of all) if (!TAGS[pack.id](tagged.get(word) ?? new Set())) problems.push(`${pack.id}/${word}: tags are ${[...tagged.get(word) ?? []]}`);
  return { ...pack, count: all.length, words: all.join(' ') };
});

const articles = readFileSync(join(content, 'articles.txt'), 'utf8').split(/^## /m).slice(1).map((block) => {
  const [head, ...rest] = block.trim().split('\n'), [id, pack, title, level, focus] = head.split('|').map((text) => text.trim());
  const focus_words = focus.split(',').map((word) => word.trim()), body = rest.filter((line) => line.trim()), paragraphs = body.filter((line) => !/^[?>]/.test(line)), translation = body.filter((line) => line.startsWith('>')).map((line) => line.slice(1).trim());
  const questions = body.filter((line) => line.startsWith('?')).map((line) => { const [question, answer, evidence_quote, ...wrong] = line.slice(1).split('|').map((text) => text.trim()); return { question, answer, evidence_quote, wrong }; });
  const text = paragraphs.join('\n');
  if (translation.length !== paragraphs.length) problems.push(`${id}: ${paragraphs.length} paragraphs, ${translation.length} translations`);
  for (const word of focus_words) { if (!has(text, word)) problems.push(`${id}: focus word "${word}" is not in the text`); if (!entries.has(word)) notes.push(`${id}: focus word "${word}" is in no pack`); }
  for (const { evidence_quote, wrong, question } of questions) { if (!text.includes(evidence_quote)) problems.push(`${id}: quote not in the text: ${evidence_quote}`); if (wrong.length !== 2) problems.push(`${id}: two wrong answers are needed: ${question}`); }
  if (!packs.some((entry) => entry.id === pack)) problems.push(`${id}: unknown pack ${pack}`);
  return { id, pack, title, level, focus_words, paragraphs, translation, questions };
});

/** Short meanings for the thousand most frequent words, whose dictionary lines are too long to ask. */
const common = {};
for (const line of rowsOf('common.txt')) { const [word, meaning] = line.split('|'), senses = dictionary.entries.get(word)?.[1].split('\\n'); if (!senses || !isGrounded(modern(meaning), { word, phonetic: '', senses: senses.map(modern) })) problems.push(`common/${word}: "${meaning}" is not a listed sense`); common[word] = meaning; }

const BANDS = [[1, 1000], [1001, 2000], [2001, 4000], [4001, 7000], [7001, 11000], [11001, 20000]];
const bank = BANDS.map(([from, to]) => ({ from, to, words: [] }));
for (const line of lines('placement.txt').filter((row) => row && !row.startsWith('#'))) {
  const [word, meaning] = line.split('|'), rank = dictionary.ranks.get(word), band = bank.find((entry) => rank >= entry.from && rank <= entry.to), senses = dictionary.entries.get(word)?.[1].split('\\n');
  if (!senses || !band) { problems.push(`placement/${word}: rank ${rank}`); continue; }
  if (!isGrounded(modern(meaning), { word, phonetic: '', senses: senses.map(modern) })) problems.push(`placement/${word}: "${meaning}" is not a listed sense: ${senses.join(' ').slice(0, 90)}`);
  band.words.push([word, meaning]);
}
for (const band of bank) if (band.words.length < 10) problems.push(`placement ${band.from}-${band.to}: only ${band.words.length} words`);

if (showNotes && notes.length) console.log(notes.join('\n'));
console.log(`${notes.length} notes (look-alikes that wait for each other, focus words outside the packs): --notes shows them`);
if (problems.length) { console.error('Problems:\n  ' + problems.join('\n  ')); process.exit(1); }
const write = (name, value) => writeFileSync(join(lib, name), JSON.stringify(value, null, 1) + '\n');
write('word-packs.json', { format: 'lexis.word-packs.v2', author: 'Claude（离线编写）', written_at: '2026-12-25T00:00:00.000Z', dictionary: { source_url: dictionary.source_url, version: dictionary.version }, packs, entries: [...entries.values()].join('\n') });
write('common-meanings.json', { format: 'lexis.short-meanings.v1', author: 'Claude（离线编写）', source_url: dictionary.source_url, version: dictionary.version, meanings: common });
write('articles.json', { format: 'lexis.articles.v1', author: 'Claude（离线编写）', written_at: '2026-12-25T00:00:00.000Z', articles });
write('placement.json', { format: 'lexis.placement.v1', bands: bank });
console.log(`${entries.size} words;`, packs.map((pack) => `${pack.id} ${pack.count}`).join(', '), `| ${articles.length} articles | placement ${bank.map((band) => band.words.length).join('/')}`);
if (!process.argv[2]) console.log('Exam tags were not checked: pass the path of ecdict.csv.');
if (!existsSync(join(lib, 'word-packs.json'))) process.exit(1);
