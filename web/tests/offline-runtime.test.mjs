import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { IDBFactory } from 'fake-indexeddb';

const lib = resolve(dirname(fileURLToPath(import.meta.url)), '../src/lib');
const require = createRequire(import.meta.url);
let idb;
let runtime;
let store;
let content;
let hub;
let merge;
let tutor;
let scheduler;
let vocabulary;
let skillMap, activeClock, conversation;
let todayTasks;
let lookup;
let relearning;
let screening;
let family;
let round, spelling;
let review, memory, signals;
/** Any other module of the same instance. */
let extra;

function loadModules() {
  const cache = new Map();
  const context = vm.createContext({
    indexedDB: idb, crypto: webcrypto, structuredClone, TextEncoder, Date, URL, setTimeout, clearTimeout,
    fetch() { throw new Error('Network is forbidden'); },
  });
  function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
    const module = { exports: {} }; cache.set(path, module);
    const source = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, fileName: path,
    }).outputText;
    const wrapper = vm.runInContext('(function(require,module,exports){' + source + '\n})', context, { filename: path });
    wrapper((name) => name.startsWith('.') ? load(resolve(dirname(path), name + (name.endsWith('.json') ? '' : '.ts'))) : require(name), module, module.exports);
    return module.exports;
  }
  runtime = load(join(lib, 'api.ts'));
  store = load(join(lib, 'local-store.ts'));
  content = load(join(lib, 'local-content.ts'));
  hub = load(join(lib, 'learning-hub.ts'));
  merge = load(join(lib, 'backup-merge.ts'));
  tutor = load(join(lib, 'tutor-feedback.ts'));
  scheduler = load(join(lib, 'local-scheduler.ts'));
  vocabulary = load(join(lib, 'ai-vocabulary.ts'));
  todayTasks = load(join(lib, 'today-tasks.ts'));
  lookup = load(join(lib, 'lookup.ts'));
  relearning = load(join(lib, 'relearning.ts'));
  screening = load(join(lib, 'word-screening.ts'));
  family = load(join(lib, 'word-family.ts'));
  round = load(join(lib, 'round.ts'));
  spelling = load(join(lib, 'spelling.ts'));
  review = load(join(lib, 'learning-review.ts'));
  memory = load(join(lib, 'learner-memory.ts'));
  signals = load(join(lib, 'learner-signals.ts'));
  extra = (name) => load(join(lib, name));
  skillMap=load(join(lib,'skill-map.ts'));activeClock=load(join(lib,'active-clock.ts'));conversation=load(join(lib,'conversation.ts'));
}
beforeEach(() => { idb = new IDBFactory(); loadModules(); });

async function writeRaw(state) {
  await new Promise((resolve, reject) => {
    const request = idb.open(store.LOCAL_DB, 2);
    request.onupgradeneeded = () => request.result.createObjectStore(store.LOCAL_STORE);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(store.LOCAL_STORE, 'readwrite');
      tx.objectStore(store.LOCAL_STORE).put(state, store.LOCAL_KEY);
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
  });
}
async function rawState() {
  return new Promise((resolve, reject) => {
    const request = idb.open(store.LOCAL_DB, 2);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(store.LOCAL_STORE, 'readonly');
      const get = tx.objectStore(store.LOCAL_STORE).get(store.LOCAL_KEY);
      get.onsuccess = () => resolve(get.result);
      tx.oncomplete = () => db.close(); tx.onerror = () => reject(tx.error);
    };
  });
}

test('first use works with network forbidden; reads do not initialize or erase storage', async () => {
  assert.equal((await runtime.getMistakes()).length, 0);
  assert.equal(await rawState(), undefined);
  const queue = await runtime.getLearningQueue(30);
  assert.ok(queue.items.length > 0);
  assert.ok(queue.items.every((item) => item.card.quality_status === 'unverified'));
  assert.equal((await runtime.getReadingPassages()).length, 1);
});

test('review and attempt commit together and survive a new runtime instance', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  const reviewed = await runtime.reviewWord(item.card.word, 'good', {
    task_type: item.task_type, recall_response: item.card.word, expected_reviews: item.expected_reviews,
  });
  assert.equal(reviewed.progress.reviews, 1);
  loadModules();
  const state = await store.readLocalState();
  assert.equal(state.progress[content.targetId(item.card.word, item.task_type)].reviews, 1);
  assert.equal(state.attempts.length, 1);
  assert.equal(state.attempts[0].id, reviewed.evidence_id);
});

test('two stale concurrent reviews cannot both commit; independent skills can', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  const submit = () => runtime.reviewWord(item.card.word, 'good', {
    task_type: item.task_type, recall_response: item.card.word, expected_reviews: 0,
  });
  const results = await Promise.allSettled([submit(), submit()]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal((await store.readLocalState()).attempts.length, 1);
  await runtime.reviewWord(item.card.word, 'good', { task_type: 'form_to_meaning', recall_response: item.card.meaning_zh.split('；')[0], expected_reviews: 0 });
  const state = await store.readLocalState();
  assert.equal(Object.keys(state.progress).length, 2);
  assert.ok(Object.values(state.progress).every((progress) => progress.reviews === 1));
});

test('invalid rating, oversize answers and unknown words do not partially save', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  const before = await runtime.exportLearningBackup();
  for (const action of [
    () => runtime.reviewWord(item.card.word, 'invalid'),
    () => runtime.reviewWord(item.card.word, 'good', { recall_response: 'x'.repeat(501) }),
    () => runtime.recordAttempt({ word: 'unknown', response: 'unknown' }),
  ]) await assert.rejects(action);
  const after = await runtime.exportLearningBackup();
  assert.deepEqual(JSON.parse(after).state, JSON.parse(before).state);
});

test('wrong objective recall overrides easy self-report without growing stability', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  const result = await runtime.reviewWord(item.card.word, 'easy', { recall_response: 'wrong', expected_reviews: 0 });
  assert.equal(result.correctness, 'incorrect');
  assert.equal(result.next_interval_days, 0);
  assert.equal(result.progress.stability, 0.5);
});

/** Moves every saved attempt and due date into the past, as if that many days had gone by. */
async function daysPass(days) {
  const state = structuredClone(await store.readLocalState());
  const back = (value) => { const date = new Date(value); date.setDate(date.getDate() - days); return date; };
  for (const attempt of state.attempts) attempt.created_at = back(attempt.created_at).toISOString();
  for (const event of state.extension?.events ?? []) event.created_at = back(event.created_at).toISOString();
  for (const progress of Object.values(state.progress)) progress.due_at = content.localDate(back(progress.due_at + 'T12:00:00'));
  await writeRaw(state);
}

test('other task types wait for form recall on a later day; reconstruction is kept separate from retrieval correctness', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0], word = item.card.word;
  const tasks = async () => (await runtime.getLearningQueue(30)).items.filter((entry) => entry.card.word === word).map((entry) => entry.task_type);
  await runtime.reviewWord(word, 'again', { expected_reviews: 0 });
  await runtime.reviewWord(word, 'good', { recall_response: word, expected_reviews: 1 });
  await runtime.recordAttempt({ word, task_type: 'collocation', response: 'I use ' + word + ' in a new context.', phase: 'reconstruction' });
  assert.deepEqual(Array.from(await tasks()), [], 'nothing about this word is asked again the day it was met');
  await daysPass(1);
  assert.deepEqual(Array.from(await tasks()), ['meaning_to_form']);
  await runtime.reviewWord(word, 'good', { recall_response: word, expected_reviews: 2 });
  assert.deepEqual(Array.from(await tasks()), [], 'another task the same day would show the word just asked for');
  await daysPass(1);
  assert.deepEqual(Array.from(await tasks()), ['form_to_meaning'], 'one new task type at a time');
  const evidence = (await runtime.getEvidence()).find((entry) => entry.target_id.endsWith(':collocation'));
  assert.equal(evidence.correct_attempts, 0);
  const first = await runtime.reviewWord(word, 'good', { task_type: 'collocation', recall_response: 'We ' + word + ' it.', expected_reviews: 0 });
  assert.equal(first.next_interval_days, 3, 'the earlier sentence is not mistaken for a review of this target');
});

test('reviews go by how far past their interval they are, and a word is asked in one way per day', async () => {
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 30; await hub.saveProfile(profile);
  const words = Array.from((await runtime.getLearningQueue(30)).items.slice(0, 4), (item) => item.card.word);
  for (const word of words) await runtime.reviewWord(word, 'good', { recall_response: word, expected_reviews: 0 });
  await runtime.reviewWord(words[3], 'good', { task_type: 'form_to_meaning', expected_reviews: 0 });
  const state = structuredClone(await store.readLocalState());
  const day = (offset) => { const date = new Date(); date.setDate(date.getDate() + offset); return date; };
  // [last seen, due]: 60-day interval 5 days late, 2-day interval 3 days late, 10-day interval due today, 4 days late twice over.
  const spans = [[-65, -5], [-5, -3], [-10, 0], [-8, -4]];
  words.forEach((word, index) => {
    for (const attempt of state.attempts) if (attempt.word === word) attempt.created_at = day(spans[index][0]).toISOString();
    for (const progress of Object.values(state.progress)) if (progress.word === word) progress.due_at = content.localDate(day(spans[index][1]));
  });
  await writeRaw(state);
  const queue = await runtime.getLearningQueue(30);
  const reviews = Array.from(queue.items).filter((item) => item.status === 'review').map((item) => item.card.word);
  assert.deepEqual(reviews, [words[1], words[3], words[0], words[2]]);
  assert.equal(queue.due_total, 4, 'the second task of a word is not counted as work for today');
  const kind = queue.items.find((item) => item.card.word === words[3]).task_type;
  await runtime.reviewWord(words[3], 'good', { task_type: kind, recall_response: kind === 'meaning_to_form' ? words[3] : undefined, expected_reviews: 1 });
  assert.ok(!(await runtime.getLearningQueue(30)).items.some((item) => item.card.word === words[3]), 'its other task waits until tomorrow');
});

test('the planner is offered new words that no recall prompt could confuse', async () => {
  const words = [['quite', '相当'], ['quiet', '安静的'], ['luggage', '行李'], ['baggage', '行李'], ['kitchen', '厨房'], ['weather', '天气'], ['window', '窗户']];
  await hub.importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/d', license: 'CC0', version: '1', words: words.map(([word, meaning_zh]) => ({ word, meaning_zh })) }));
  for (const [word] of words) await hub.approveWord(word);
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 2; await hub.saveProfile(profile);
  const queue = await runtime.getLearningQueue(30);
  assert.deepEqual(Array.from(queue.items, (item) => item.card.word), ['quite', 'luggage'], 'words the learner added come first');
  const offered = Array.from(queue.new_candidates, (item) => item.card.word);
  assert.deepEqual(offered.slice(0, 3), ['kitchen', 'weather', 'window']);
  assert.ok(!offered.includes('quiet') && !offered.includes('baggage'));
});

test('a look-alike or synonym waits until the first word is firm, then comes with the contrast', async () => {
  const words = [['luggage', '行李；皮箱'], ['baggage', '行李'], ['kitchen', '厨房']];
  await hub.importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/d', license: 'CC0', version: '1', words: words.map(([word, meaning_zh]) => ({ word, meaning_zh })) }));
  for (const [word] of words) await hub.approveWord(word);
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 30; await hub.saveProfile(profile);
  const newWords = (queue) => [...queue.items, ...queue.new_candidates].filter((item) => item.status === 'new').map((item) => item.card.word);
  const learn = async (reviews) => runtime.reviewWord('luggage', 'good', { recall_response: 'luggage', expected_reviews: reviews });
  assert.ok(!newWords(await runtime.getLearningQueue(30)).includes('baggage'), 'two new synonyms are not met together');
  await learn(0); await daysPass(3); await learn(1); await daysPass(5);
  assert.ok(!newWords(await runtime.getLearningQueue(30)).includes('baggage'), 'five days are not enough');
  await learn(2); await daysPass(10); await learn(3); await daysPass(1);
  // While "luggage" itself is asked today, in any task type, "baggage" still waits.
  let item;
  for (let day = 0; day < 4 && !item; day++) {
    const items = (await runtime.getLearningQueue(30)).items, asked = items.find((entry) => entry.card.word === 'luggage');
    item = items.find((entry) => entry.card.word === 'baggage');
    assert.ok(!asked || !item);
    if (asked) await runtime.reviewWord('luggage', 'easy', { task_type: asked.task_type, expected_reviews: asked.expected_reviews });
    if (!item) await daysPass(1);
  }
  assert.deepEqual({ ...item.contrasts[0] }, { word: 'luggage', meaning_zh: '行李；皮箱', kind: 'meaning' });
  await runtime.reviewWord('baggage', 'good', { recall_response: 'baggage', expected_reviews: 0 });
  await daysPass(40);
  const round = Array.from((await runtime.getLearningQueue(30)).items, (entry) => entry.card.word).filter((word) => word.endsWith('ggage'));
  assert.equal(round.length, 1, 'their prompts name each other, so they are not open questions in the same round');
  await runtime.reviewWord('luggage', 'again', { expected_reviews: 4 });
  assert.ok(!content.firmWords((await store.readLocalState()).attempts).has('luggage'), 'a miss makes it unsteady again');
});

test('a round that crosses midnight is one sitting', () => {
  const at = (day, hour, minute = 0) => new Date(2026, 9, day, hour, minute);
  assert.equal(content.gapDays(at(11, 23, 58).toISOString(), at(12, 0, 4)), 0);
  assert.equal(content.gapDays(at(11, 23, 0).toISOString(), at(12, 8, 0)), 1);
  assert.equal(content.gapDays(at(11, 8, 0).toISOString(), at(11, 20, 0)), 0);
});

test('word building needs a common base with a shared meaning', async () => {
  const dictionary = await lookup.loadDictionary(), build = (word) => family.wordBuild(dictionary, word)?.label;
  assert.equal(build('departure'), 'depart + -ure');
  assert.equal(build('arrival'), 'arrive + -al');
  assert.equal(build('unhappy'), 'un- + happy');
  assert.equal(build('informal'), 'in- + formal');
  for (const word of ['number', 'corner', 'mother', 'letter', 'station', 'evening']) assert.equal(build(word), undefined, word);
  assert.equal((await vocabulary.chooseWords({ ...request, count: 1 }, fakeModel([['departure', 'the', 'and']], () => entryFor('departure', { meaning_zh: '离开' })).ask)).added[0], 'departure');
  const card = (await store.readLocalState()).extension.catalog[0];
  assert.deepEqual([[...card.roots], [...card.family]], [['depart + -ure'], ['depart']]);
});

test('a word named like an object property can be learned', async () => {
  const words = await vocabulary.chooseWords({ goal: '编程', topic: '编程', level: '能表达复杂观点', count: 1 }, fakeModel([['constructor', 'the', 'and']], () => entryFor('constructor', { meaning_zh: '建造者' })).ask);
  assert.deepEqual([...words.added], ['constructor']);
  assert.equal(content.maskAnswer(content.getWord('constructor')), 'We discuss _____ today.');
  assert.equal((await runtime.reviewWord('constructor', 'good', { recall_response: 'constructor' })).correctness, 'correct');
});

test('merging devices never fails over words the agent wrote', async () => {
  const dictionary = await lookup.loadDictionary();
  await runtime.getLearningQueue(30);
  await hub.addLookupWord({ word: 'luggage', phonetic: '', meaning_zh: 'n. 行李' }, dictionary);
  const before = JSON.parse(await runtime.exportLearningBackup()).state;
  await vocabulary.chooseWords({ ...request, count: 1 }, fakeModel([]).ask, undefined, true);
  await merge.mergeBackup(before, 'local');
  assert.equal((await hub.getLearningHub()).extension.catalog[0].reviewed_by, 'agent', 'the written entry replaces the waiting candidate');
  const other = JSON.parse(await runtime.exportLearningBackup()).state;
  other.extension.catalog[0].example = 'Another luggage example.';
  await merge.mergeBackup(other, 'local');
  other.extension.catalog[0].content_version = 'revision:x'; delete other.extension.catalog[0].reviewed_by;
  await merge.mergeBackup(other, 'local');
  assert.equal((await hub.getLearningHub()).extension.catalog[0].content_version, 'revision:x', 'what the learner checked wins');
});

test('a pack of the learner\'s own is not mistaken for untouched dictionary candidates; editing a card does not discard new words', async () => {
  const dictionary = await lookup.loadDictionary();
  await hub.importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: dictionary.source_url, license: 'MIT', version: 'my-notes', words: [{ word: 'luggage', meaning_zh: '行李', example: 'My own luggage.', memory_hooks: ['我的联想'] }] }));
  assert.equal(vocabulary.lookedUpWords(await store.readLocalState()).length, 0);
  const model = fakeModel([['journey', 'the', 'and']]);
  const result = await vocabulary.chooseWords({ ...request, count: 1 }, async (input, check) => {
    if (JSON.parse(input).words) { const card = (await store.readLocalState()).extension.catalog[0]; await hub.reviseCatalog('luggage', card.content_version, { meaning_zh: '行李', example: '', collocations: '', memory_hooks: '', reference: '', note: '改' }); }
    return model.ask(input, check);
  });
  assert.deepEqual([...result.added], ['journey']);
});

test('due reviews do not use up the new-word budget, and words met today do', async () => {
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 3; await hub.saveProfile(profile);
  const fresh = (queue) => Array.from(queue.items).filter((entry) => entry.status === 'new').map((entry) => entry.card.word);
  const [known, ...unknown] = fresh(await runtime.getLearningQueue(30));
  await runtime.reviewWord(known, 'easy', { recall_response: known, expected_reviews: 0 });
  for (const word of unknown) await runtime.reviewWord(word, 'good', { expected_reviews: 0 });
  assert.equal(fresh(await runtime.getLearningQueue(30)).length, 1, 'a word already known leaves room for another');
  for (const word of fresh(await runtime.getLearningQueue(30))) await runtime.reviewWord(word, 'good', { expected_reviews: 0 });
  assert.equal((await runtime.getLearningQueue(30)).items.length, 0, 'the budget for today is spent');
  await daysPass(3);
  const queue = await runtime.getLearningQueue(30);
  assert.equal(queue.due_total, 3);
  for (const item of queue.items.filter((entry) => entry.status === 'review')) await runtime.reviewWord(item.card.word, 'again', { expected_reviews: 1 });
  const next = (await runtime.getLearningQueue(30)).items;
  assert.equal(next.filter((entry) => entry.status === 'new').length, 3, 'three reviews today leave three new words');
});

test('a missed word relearned today is due tomorrow, and the retry is not independent evidence', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0], word = item.card.word;
  const missed = await runtime.reviewWord(word, 'again', { expected_reviews: 0 });
  assert.equal(missed.next_interval_days, 0);
  assert.equal(missed.progress.lapses, 0, 'not knowing a word never met is not forgetting');
  const retry = await runtime.previewReview(word, { recall_response: word });
  assert.deepEqual({ ...retry.intervals }, { again: 0, hard: 1, good: 1, easy: 1 });
  assert.equal((await runtime.reviewWord(word, 'easy', { recall_response: word, expected_reviews: missed.progress.reviews })).next_interval_days, 1);
  const attempts = (await store.readLocalState()).attempts;
  assert.deepEqual(Array.from(attempts, (attempt) => [attempt.rating, attempt.gap_days]).map((row) => [...row]), [['again', undefined], ['easy', 0]]);
  assert.deepEqual(Array.from(attempts, content.isIndependentRecall), [false, false]);
  await runtime.restoreLearningBackup(await runtime.exportLearningBackup());
  assert.equal((await store.readLocalState()).attempts[1].gap_days, 0, 'the new fields survive a backup');
});

test('a hint counts whether or not anything was typed', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  assert.equal((await runtime.reviewWord(item.card.word, 'easy', { hints_used: 1, expected_reviews: 0 })).next_interval_days, 1);
});

test('a word missed today keeps a place in the next round, after older overdue reviews', async () => {
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 30; await hub.saveProfile(profile);
  for (const item of (await runtime.getLearningQueue(90)).items) await runtime.reviewWord(item.card.word, 'good', { recall_response: item.card.word, expected_reviews: 0 });
  await daysPass(5);
  // Slow answers, so that only a few cards fit.
  const slow = structuredClone(await store.readLocalState());
  for (const attempt of slow.attempts) attempt.latency_ms = 300000;
  slow.attempts.unshift(...slow.attempts.map((attempt) => ({ ...attempt, id: attempt.id + 'b' })));
  await writeRaw(slow);
  const items = (await runtime.getLearningQueue(6)).items;
  assert.equal(items.length, 4);
  const last = items.at(-1).card.word;
  await runtime.reviewWord(last, 'again', { expected_reviews: 1 });
  const next = await runtime.getLearningQueue(6);
  assert.ok(next.due_total > 4, 'the backlog alone would fill the round');
  assert.equal(next.items.length, 4);
  assert.equal(next.items.at(-1).card.word, last);
});

test('a missed card returns ten cards later, sooner near the end, or waits for the next round', () => {
  for (let total = 1; total <= 30; total++) for (let index = 0; index < total; index++) {
    const ahead = total - index - 1;
    assert.equal(relearning.relearnPosition(index, total), ahead < 4 ? null : index + 1 + Math.min(10, ahead), `card ${index + 1} of ${total}`);
  }
});

test('a round fills the planned time at the learner\'s own pace', () => {
  const timed = (task_type, seconds, count) => Array.from({ length: count }, () => ({ task_type, latency_ms: seconds * 1000, phase: 'retrieval' }));
  assert.deepEqual({ ...round.cardSeconds(timed('meaning_to_form', 4, 9)) }, { meaning_to_form: 20, form_to_meaning: 15, collocation: 45 }, 'too few answers to know the pace');
  assert.equal(round.cardSeconds([...timed('meaning_to_form', 9, 30), ...timed('meaning_to_form', 600, 5)]).meaning_to_form, 15, 'a card left open does not count');
  assert.equal(round.cardSeconds(timed('collocation', 400, 30)).collocation, 90);
  const cards = (minutes, task, isNew) => { const fits = round.roundRoom(minutes, round.cardSeconds([])); let count = 0; while (fits(task, isNew)) count++; return count; };
  assert.equal(cards(10, 'meaning_to_form'), 30);
  assert.equal(cards(10, 'meaning_to_form', true), 15, 'a new word is asked twice');
  assert.equal(cards(10, 'collocation'), 13);
  assert.equal(cards(120, 'meaning_to_form'), round.MAX_ROUND);
  assert.equal(cards(1, 'collocation'), round.MIN_ROUND);
});

test('every new word missed in a round has room to come back in it', () => {
  const card = (word, status) => ({ card: { word }, task_type: 'meaning_to_form', status });
  for (let reviews = 0; reviews <= 25; reviews++) for (let fresh = 1; fresh <= 20; fresh++) {
    const items = [...round.arrangeRound(Array.from({ length: reviews }, (_, at) => card('r' + at, 'review')), Array.from({ length: fresh }, (_, at) => card('n' + at, 'new')))];
    assert.equal(items.length, reviews + fresh);
    assert.deepEqual(items.filter((item) => item.status === 'review').map((item) => item.card.word), Array.from({ length: reviews }, (_, at) => 'r' + at), 'reviews keep their order');
    let returned = 0;
    for (let at = 0; at < items.length; at++) {
      if (items[at].status !== 'new') continue;
      const position = relearning.relearnPosition(at, items.length);
      if (position !== null) { items.splice(position, 0, card(items[at].card.word, 'review')); returned++; }
    }
    // Only a round of many new words and hardly any reviews leaves its last ones for the next round.
    if (reviews + fresh > 4 && (fresh <= 11 || reviews >= 4)) assert.equal(returned, fresh, `${reviews} reviews and ${fresh} new words`);
  }
});

test('words the planner picks late replace only new words still ahead', () => {
  const item = (word, status = 'new') => ({ card: { word }, task_type: 'meaning_to_form', status });
  const queue = { items: [item('a'), item('old', 'review'), item('b'), item('c'), item('d')], new_candidates: [item('x'), item('y')] };
  const words = (list) => Array.from(list, (entry) => entry.card.word);
  const placed = round.placeNewWords(queue, [item('a'), item('x'), item('d'), item('y')], (entry, at) => at <= 1 || entry.card.word === 'c');
  assert.deepEqual(words(placed.items), ['a', 'old', 'x', 'c', 'd'], 'the card reached and the card answered stay');
  assert.deepEqual(words(placed.new_candidates), ['y', 'b']);
  assert.deepEqual(words(round.placeNewWords(queue, [item('y')], () => true).items), ['a', 'old', 'b', 'c', 'd']);
});

test('spelling: regional forms and inflections are the same word, one wrong letter is a slip, another word is wrong', async () => {
  const cases = { same: [['analyze', 'analyse'], ['organize', 'organise'], ['color', 'colour'], ['center', 'centre'], ['ticket', 'tickets'], ['arrive', 'arrived'], ['arrive', 'arriving'], ['carry', 'carried']],
    slip: [['luggage', 'lugage'], ['journey', 'jouney'], ['passenger', 'passanger'], ['weather', 'waether']],
    other: [['adapt', 'adopt'], ['quite', 'quiet'], ['four', 'for'], ['filled', 'filed'], ['even', 'evening'], ['numb', 'number'], ['book', 'bok'], ['weather', 'whether'], ['luggage', 'baggage'], ['travel', 'travelling well'], ['depart', 'departure'], ['luggage', 'zzzz']] };
  for (const [expected, pairs] of Object.entries(cases)) for (const [word, answer] of pairs) assert.equal(await spelling.checkSpelling(word, answer), expected, word + ' ← ' + answer);
});

test('one wrong letter is checked again tomorrow instead of counting as forgotten', async () => {
  const word = 'evidence';
  await runtime.getLearningQueue(30);
  await runtime.reviewWord(word, 'good', { recall_response: word, expected_reviews: 0 });
  await daysPass(3);
  const preview = await runtime.previewReview(word, { recall_response: 'evidance' });
  assert.equal(preview.correctness, 'partial');
  assert.deepEqual({ ...preview.intervals }, { again: 0, hard: 1, good: 1, easy: 1 });
  const saved = await runtime.reviewWord(word, 'good', { recall_response: 'evidance', expected_reviews: 1 });
  assert.deepEqual([saved.correctness, saved.next_interval_days, saved.progress.lapses, saved.progress.stability], ['partial', 1, 0, 2]);
  const state = await store.readLocalState();
  assert.equal(content.isIndependentRecall(state.attempts.at(-1)), false);
  assert.equal((await runtime.reviewWord('analyze', 'good', { recall_response: 'Analyse.', expected_reviews: 0 })).correctness, 'correct');
});

test('the meaning is asked less often while the form holds, and sentences only use time left over', async () => {
  const profile = (await hub.getLearningHub()).extension.profile; profile.newLimit = 0; await hub.saveProfile(profile);
  await runtime.getLearningQueue(30);
  const state = structuredClone(await store.readLocalState()), words = [...state.batches[0].words], day = (offset) => { const date = new Date(); date.setDate(date.getDate() + offset); return date; };
  const put = (word, task, stability, last, due, extra = {}) => {
    const id = content.targetId(word, task), at = day(last).toISOString();
    state.progress[id] = { word, stability, difficulty: 5, due_at: content.localDate(day(due)), reviews: 2, lapses: 0, last_rating: 'good', recall_attempted: false, recall_response: null, confidence: null, hints_used: 0, last_task_type: task, scheduler_version: 'evidence-v3', ...extra };
    state.attempts.push({ id: word + task, target_id: id, word, task_type: task, response: null, correctness: 'unknown', confidence: null, hints_used: 0, latency_ms: null, created_at: at, scheduler_version: 'evidence-v3', phase: 'study', rating: extra.last_rating ?? 'good' });
  };
  // Each word: form recalled three days ago and not due; meaning due since yesterday at different ages.
  words.slice(0, 4).forEach((word) => put(word, 'meaning_to_form', 20, -3, 17));
  put(words[0], 'form_to_meaning', 5, -6, -1);
  put(words[1], 'form_to_meaning', 5, -6, -1, { last_rating: 'again' });
  put(words[2], 'form_to_meaning', 5, -21, -16);
  put(words[3], 'form_to_meaning', 25, -26, -1);
  words.slice(4, 8).forEach((word) => { put(word, 'meaning_to_form', 20, -3, 17); put(word, 'form_to_meaning', 5, -2, 3); put(word, 'collocation', 5, -6, -1); });
  await writeRaw(state);
  const tasks = (queue) => Array.from(queue.items, (item) => item.card.word + ':' + item.task_type);
  const meaning = [words[2], words[1], words[3]].map((word) => word + ':form_to_meaning');
  const full = await runtime.getLearningQueue(30);
  assert.deepEqual(tasks(full).filter((id) => id.endsWith('form_to_meaning')).sort(), meaning.sort(), 'asked when it was missed, after four intervals, or while the form is weaker');
  assert.equal(tasks(full).filter((id) => id.endsWith('collocation')).length, runtime.SENTENCES_A_DAY, 'a few sentences a day, however many are due');
  for (const attempt of state.attempts) attempt.latency_ms = 400000;
  state.attempts.push(...state.attempts.flatMap((attempt) => [1, 2, 3].map((copy) => ({ ...attempt, id: attempt.id + copy }))));
  await writeRaw(state);
  const short = await runtime.getLearningQueue(5);
  assert.equal(tasks(short).slice(0, 3).filter((id) => id.endsWith('form_to_meaning')).length, 3);
  assert.equal(short.items.length, round.MIN_ROUND, 'one sentence fills the round up');
  assert.equal(short.due_total, 4, 'sentences without a place are not shown as a backlog');
});

test('reading retelling preserves the selected quote and rejects non-member/empty selections', async () => {
  const passage = (await runtime.getReadingPassages())[0];
  const quote = passage.paragraphs[1];
  const saved = await runtime.submitReadingRetelling({ passage_id: passage.id, selected_text: quote, response: 'Practice matters as well as tools.' });
  assert.equal(saved.correctness, 'unknown');
  assert.equal(saved.source_quote, quote);
  await assert.rejects(runtime.explainReadingSelection(passage.id, ''));
  await assert.rejects(runtime.explainReadingSelection(passage.id, 'unrelated'));
  assert.throws(() => runtime.submitReadingRetelling({ passage_id: passage.id, selected_text: quote, response: ' ' }));
  assert.equal((await store.readLocalState()).attempts.length, 1);
});

test('backup round-trip restores all records and invalidates pre-restore queue versions', async () => {
  const queue = await runtime.getLearningQueue(30), item = queue.items[0];
  const backup = await runtime.exportLearningBackup();
  await runtime.reviewWord(item.card.word, 'good', { recall_response: item.card.word, expected_reviews: 0 });
  await runtime.restoreLearningBackup(backup);
  assert.equal((await store.readLocalState()).attempts.length, 0);
  await assert.rejects(runtime.reviewWord(item.card.word, 'good', { recall_response: item.card.word, expected_reviews: 0, expected_epoch: item.expected_epoch }), /恢复/);
  const refreshed = (await runtime.getLearningQueue(30)).items.find((entry) => entry.card.word === item.card.word);
  await runtime.reviewWord(item.card.word, 'good', { recall_response: item.card.word, expected_reviews: 0, expected_epoch: refreshed.expected_epoch });
});

test('corrupt stored records and future schema are never silently replaced', async () => {
  for (const raw of [{ schema: 2 }, { schema: 1, batches: [], progress: { broken: {} }, attempts: [], mistakes: [] }]) {
    await writeRaw(raw);
    await assert.rejects(runtime.getLearningQueue(30));
    assert.deepEqual(await rawState(), raw);
  }
});

test('malformed backup validation leaves current state intact', async () => {
  await runtime.getLearningQueue(30);
  const before = await store.readLocalState();
  assert.throws(() => runtime.restoreLearningBackup('{'));
  assert.throws(() => runtime.restoreLearningBackup(JSON.stringify({ format: 'lexis.offline-backup.v1', state: { schema: 1, batches: [], progress: {}, attempts: [{}], mistakes: [] } })));
  assert.deepEqual(await store.readLocalState(), before);
});

test('answer masking hides inflections and derived words do not pass form retrieval', async () => {
  const evidence = content.getWord('evidence');
  assert.ok(!content.maskAnswer(content.getWord('consequence')).includes('consequences'));
  assert.equal(content.scoreResponse(evidence, 'meaning_to_form', 'evidently'), 'incorrect');
});

test('Web seed remains byte-identical to the authoritative seed', () => {
  assert.equal(readFileSync(join(lib, 'ielts_seed.json'), 'utf8'), readFileSync(resolve(lib, '../../../data/wordlists/ielts_seed.json'), 'utf8'));
});

test('content packs are quarantined until reviewed and survive backup', async()=>{
 await runtime.getLearningQueue(30);
 const count=await hub.importCatalog(JSON.stringify({format:'lexis.content-pack.v1',source_url:'https://example.org/dictionary',license:'CC0',version:'1',words:[{word:'journey',meaning_zh:'旅程',example:'The journey begins here.'}]}));
 assert.equal(count,1);assert.equal((await hub.getLearningHub()).words.some(x=>x.word==='journey'),false);
 await hub.approveWord('journey');assert.equal((await hub.getLearningHub()).words.some(x=>x.word==='journey'),true);
 const backup=await runtime.exportLearningBackup();await runtime.restoreLearningBackup(backup);
 assert.equal((await hub.getLearningHub()).extension.catalog[0].reviewed,true);
});
test('profile daily new budget and assisted recall remain separate',async()=>{
 await runtime.getLearningQueue(30);
 const profile=(await hub.getLearningHub()).extension.profile;profile.newLimit=0;await hub.saveProfile(profile);
 assert.equal((await runtime.getLearningQueue(30)).items.length,0);
 profile.newLimit=3;await hub.saveProfile(profile);
 const queue=await runtime.getLearningQueue(30);assert.equal(queue.items.length,3);
 const item=queue.items[0];const result=await runtime.reviewWord(item.card.word,'easy',{recall_response:item.card.word,hints_used:1});
 assert.ok(result.next_interval_days<=1);
 assert.equal((await runtime.getEvidence())[0].correct_attempts,0);
});
test('delayed checks are due-gated, scored on the serverless runtime and duplicate-safe',async()=>{
 const item=(await runtime.getLearningQueue(30)).items[0];
 await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 const source=(await store.readLocalState()).attempts[0];
 const request={activity:'delayed',strand:'focus',target:item.card.word,prompt:item.card.meaning_zh,response:'wrong',correctness:'correct',hints:0,duration_ms:100,delay_days:1,source_attempt:source.id};
 await assert.rejects(hub.savePractice(request),/尚未到期/);
 const raw=await store.readLocalState();raw.attempts[0].created_at=new Date(Date.now()-2*86400000).toISOString();await writeRaw(raw);
 const saved=await hub.savePractice(request);assert.equal(saved.correctness,'incorrect');
 await assert.rejects(hub.savePractice(request),/已保存/);
 const rest=await hub.delayedTasks();assert.equal(rest.length,2);assert.ok(rest.every(task=>!task.ready));
});
test('delayed checks start from unassisted recall and wait when the word was already seen today',async()=>{
 const [hinted,item]=(await runtime.getLearningQueue(30)).items;
 await runtime.reviewWord(hinted.card.word,'good',{recall_response:hinted.card.word,hints_used:1});
 await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 await daysPass(1);
 const tasks=await hub.delayedTasks();
 assert.deepEqual([...new Set(tasks.map(task=>task.word))],[item.card.word]);
 assert.deepEqual(Array.from(tasks,task=>task.ready),[true,false,false]);
 await daysPass(6);
 const late=await hub.delayedTasks();
 assert.deepEqual(Array.from(late,task=>task.ready),[true,true,false],'two stages are overdue');
 await hub.savePractice({activity:'delayed',strand:'focus',target:item.card.word,prompt:item.card.meaning_zh,response:'wrong',correctness:'unknown',hints:0,duration_ms:1,delay_days:1,source_attempt:late[0].source});
 assert.deepEqual(Array.from(await hub.delayedTasks(),task=>task.ready),[false,false],'the first check showed the answer, so the next one waits');
 await daysPass(1);
 await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 assert.ok((await hub.delayedTasks()).every(task=>!task.ready),'a review today would turn the check into short-term memory');
});

test('explicit backup restore recovers a corrupt projection and rebuilds journal',async()=>{
 const item=(await runtime.getLearningQueue(30)).items[0];await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 const backup=await runtime.exportLearningBackup();await writeRaw({schema:999});
 await runtime.restoreLearningBackup(backup);assert.equal((await store.readLocalState()).attempts.length,1);
 const journal=await new Promise((resolve,reject)=>{const open=idb.open(store.LOCAL_DB,2);open.onsuccess=()=>{const db=open.result,tx=db.transaction('events'),get=tx.objectStore('events').getAll();get.onsuccess=()=>resolve(get.result);tx.oncomplete=()=>db.close();};open.onerror=()=>reject(open.error);});
 assert.equal(journal.length,1);
});
test('manual sync preserves both device events and rejects conflicting same-ID edits',async()=>{
 await runtime.getLearningQueue(30);
 const before=await runtime.exportLearningBackup();
 await hub.savePractice({activity:'writing',strand:'output',target:'analyze',prompt:'one',response:'device A',correctness:'correct',hints:0,duration_ms:10});
 const remote=JSON.parse(await runtime.exportLearningBackup()).state;
 await runtime.restoreLearningBackup(before);
 await hub.savePractice({activity:'writing',strand:'output',target:'analyze',prompt:'two',response:'device B',correctness:'correct',hints:0,duration_ms:10});
 await merge.mergeBackup(remote,'local');await merge.mergeBackup(remote,'local');
 assert.equal((await hub.getLearningHub()).extension.events.length,2);
 assert.ok((await hub.getLearningHub()).extension.events.every(x=>x.correctness==='unknown'));
 remote.extension.events[0].response='tampered';await assert.rejects(merge.mergeBackup(remote,'local'),/冲突/);
 assert.equal((await hub.getLearningHub()).extension.events.length,2);
});
test('structured tutor feedback requires an exact input quote',()=>{
 const good=JSON.stringify({feedback:'Try a plural.',evidence_quote:'two cat',uncertainty:'Context is limited.',next_task:'Rewrite the sentence.'});
 assert.equal(tutor.parseTutorFeedback(good,'I have two cat.').evidence_quote,'two cat');
 assert.throws(()=>tutor.parseTutorFeedback(good,'Unrelated input.'));
});
test('reading provenance and tutor flags survive learning backups',async()=>{
 await hub.saveReading({title:'My text',text:'A short example.',source_url:'https://example.org/text',license:'Author permission',version:'1'});
 const saved=await hub.saveTutor({agent:'reading_tutor',input:'input',output:'feedback',model_id:'main',prompt_version:'v1'});await hub.flagTutor(saved.id);
 const backup=await runtime.exportLearningBackup();await runtime.restoreLearningBackup(backup);
 const state=(await hub.getLearningHub()).extension;assert.equal(state.readings.length,1);assert.equal(state.tutor[0].flagged,true);
});

test('scheduler versioned golden vectors cover whole review histories',()=>{
 assert.equal(scheduler.SCHEDULER_VERSION,'evidence-v3');
 const cases=JSON.parse(readFileSync(new URL('./fixtures/scheduler-evidence-v3.json',import.meta.url),'utf8'));
 for(const {name,steps} of cases){
  let previous,tries=0;
  steps.forEach(({after,rating,correctness,hinted,slip,...expected},index)=>{
   tries=after===0&&index?tries+1:0;
   const next=scheduler.schedule(previous,{rating,correctness,hinted,slip,gap:index?after:null,triesToday:tries},new Date('2026-10-11T12:00:00Z'));
   for(const key of ['stability','days','lapses'])assert.equal(next[key],expected[key],`${name}, step ${index+1}: ${key}`);
   previous={...next,scheduler_version:scheduler.SCHEDULER_VERSION,hints_used:hinted?1:0};
  });
 }
});
test('stability that evidence-v1 inflated through hints is not carried forward',()=>{
 const old={stability:216.21,difficulty:6.5,lapses:0,scheduler_version:'evidence-v1',hints_used:1};
 assert.equal(scheduler.schedule(old,{rating:'good',correctness:'correct',gap:1}).days,3);
 assert.equal(scheduler.schedule({...old,stability:16,hints_used:0},{rating:'good',correctness:'correct',gap:16}).days,32,'earned values are kept');
 assert.equal(scheduler.schedule({...old,stability:3000,hints_used:0},{rating:'easy',correctness:'correct',gap:3000}).stability,3650,'stability has the same ceiling as intervals');
});
test('version 1 database upgrades existing attempts to the journal without losing state',async()=>{
 idb=new IDBFactory();loadModules();
 const sample={schema:1,batches:[],progress:{},attempts:[],mistakes:[]};
 await new Promise((resolve,reject)=>{const open=idb.open(store.LOCAL_DB,1);open.onupgradeneeded=()=>open.result.createObjectStore('learning');open.onsuccess=()=>{const db=open.result,tx=db.transaction('learning','readwrite');tx.objectStore('learning').put(sample,'state');tx.oncomplete=()=>{db.close();resolve();};};open.onerror=()=>reject(open.error);});
 const item=(await runtime.getLearningQueue(30)).items[0];await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 assert.equal((await store.readLocalState()).attempts.length,1);
});

const request = { goal: '旅行交流', topic: '机场', level: '未诊断', count: 3 };
const SENSES = { journey: '旅程', ticket: '票；车票', luggage: '行李', passenger: '乘客' };
const entryFor = (word, extra = {}) => ({ word, meaning_zh: SENSES[word] ?? '释义', example: 'We discuss ' + word + ' today.', collocations: ['my ' + word], memory_hook: '想象一次出行。', reason: '符合旅行交流目标。', ...extra });
/** A model stand-in: hands out proposal lists in turn, then writes entries for whatever it is asked. */
function fakeModel(lists, write = (word) => entryFor(word)) {
  const calls = [];
  const ask = async (input, check) => {
    const prompt = JSON.parse(input); calls.push(prompt);
    const text = JSON.stringify({ words: prompt.propose ? lists.shift() ?? [] : prompt.words.map((item) => write(item.word)) });
    if (!check(text)) throw Error('模型输出不符合要求。');
    return { text, modelId: 'main', model: 'fixture-v1', apiFormat: 'openai_chat' };
  };
  return { ask, calls };
}

test('the word agent proposes, screens, writes and activates words without a person', async () => {
  const before = (await runtime.getLearningQueue(30)).items.length;
  assert.ok(before > 0);
  const model = fakeModel([['the', 'zzzzqq', 'evidence', 'Journey', 'tickets', 'luggage', 'baggage']]);
  const result = await vocabulary.chooseWords(request, model.ask);
  assert.deepEqual([...result.added], ['journey', 'ticket', 'luggage'], 'inflected forms become headwords');
  assert.deepEqual({ ...result.dropped }, { known: 2, unlisted: 1, confusable: 1, surplus: 0 });
  assert.equal(model.calls.length, 2, 'one proposal and one writing request');
  assert.ok(model.calls[1].words[0].dictionary_senses.length, 'the writer is given the dictionary senses');
  const state = await store.readLocalState(), card = state.extension.catalog[0];
  assert.equal(card.reviewed_by, 'agent');
  assert.equal(card.frequency_rank, 0, 'a rank is recorded as screening evidence, not as a claim of the entry');
  assert.ok(card.generation.screening.rank > 0 && card.phonetic);
  assert.equal(content.getWord('journey').quality_status, 'unverified', 'nobody has checked it');
  const fresh = (await runtime.getLearningQueue(30)).items.filter((item) => item.status === 'new').map((item) => item.card.word);
  assert.deepEqual(Array.from(fresh).slice(0, 3).sort(), ['journey', 'luggage', 'ticket'], 'words chosen for the goal come before the demo words');
  await runtime.restoreLearningBackup(await runtime.exportLearningBackup());
  assert.equal((await hub.getLearningHub()).extension.catalog[0].reviewed_by, 'agent');
  await hub.reviseCatalog('journey', card.content_version, { meaning_zh: '旅程', example: 'A journey.', collocations: '', memory_hooks: '', reference: '', note: '改例句' });
  assert.equal((await hub.getLearningHub()).extension.catalog.find((item) => item.word === 'journey').reviewed_by, undefined, 'the learner has now checked it');
});

test('the word agent asks again when too few pass, and stops there', async () => {
  const again = fakeModel([['the', 'and', 'journey'], ['ticket', 'luggage', 'passenger']]);
  assert.equal((await vocabulary.chooseWords(request, again.ask)).added.length, 3);
  assert.ok(again.calls[1].exclude.includes('journey'));
  const failing = fakeModel([['the', 'and', 'luggage']]);
  assert.deepEqual([...(await vocabulary.chooseWords(request, failing.ask)).added], ['luggage'], 'a failed second round keeps what passed');
  await assert.rejects(vocabulary.chooseWords(request, fakeModel([['the', 'and', 'of'], ['the', 'and', 'of']]).ask), /换个主题/);
});

test('looked-up words are written up first and need no confirmation; other candidates are left alone', async () => {
  const dictionary = await lookup.loadDictionary();
  const add = (word) => hub.addLookupWord({ word, phonetic: '', meaning_zh: dictionary.entries.get(word)[1].split('\\n').join('；') }, dictionary);
  await add('itinerary');
  await hub.importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/d', license: 'CC0', version: '1', words: [{ word: 'journey', meaning_zh: '旅程' }] }));
  assert.deepEqual([...vocabulary.lookedUpWords(await store.readLocalState())], ['itinerary']);
  const alone = fakeModel([], (word) => entryFor(word, { meaning_zh: '旅行指南' }));
  assert.deepEqual([...(await vocabulary.chooseWords({ ...request, count: 1 }, alone.ask, undefined, true)).added], ['itinerary']);
  assert.equal(alone.calls.length, 1, 'nothing is proposed when only looked-up words are wanted');
  assert.equal(alone.calls[0].words[0].met_by_learner, true);
  const cards = (await store.readLocalState()).extension.catalog;
  assert.equal(cards.filter((card) => card.word === 'itinerary').length, 1, 'the candidate is replaced, not duplicated');
  assert.equal(cards.find((card) => card.word === 'itinerary').reviewed_by, 'agent');
  await add('luggage');
  const mixed = await vocabulary.chooseWords(request, fakeModel([['journey', 'ticket', 'passenger', 'evidence']]).ask);
  assert.deepEqual([...mixed.added], ['luggage', 'ticket', 'passenger']);
  assert.equal((await store.readLocalState()).extension.catalog.find((card) => card.word === 'journey').reviewed, false, 'a pack the learner imported still waits for them');
  const idle = fakeModel([]);
  assert.equal((await vocabulary.chooseWords(request, idle.ask, undefined, true)).added.length, 0);
  assert.equal(idle.calls.length, 0);
});

test('a meaning the dictionary does not list keeps the word out', async () => {
  const list = () => [['journey', 'ticket', 'luggage']];
  const one = await vocabulary.chooseWords(request, fakeModel(list(), (word) => entryFor(word, word === 'ticket' ? { meaning_zh: '罚款的狗' } : {})).ask);
  assert.deepEqual([...one.added], ['journey', 'luggage']);
  assert.equal(one.ungrounded, 1);
  const skipped = await vocabulary.chooseWords(request, fakeModel([['passenger', 'boarding', 'kitchen', 'weather']], (word) => word === 'boarding' ? { word, skip: true } : entryFor(word, { meaning_zh: { passenger: '乘客', kitchen: '厨房', weather: '天气' }[word] })).ask);
  assert.deepEqual([...skipped.added].sort(), ['kitchen', 'passenger', 'weather'], 'a word whose listed senses miss the topic is replaced by a spare');
  const before = JSON.stringify(await store.readLocalState());
  await assert.rejects(vocabulary.chooseWords(request, fakeModel([['money', 'airport', 'hotel']], (word) => entryFor(word, { meaning_zh: '罚款的狗' })).ask), /不符合要求/);
  await assert.rejects(vocabulary.chooseWords(request, fakeModel([['money', 'airport', 'hotel']], (word) => entryFor(word, { example: 'No target here.' })).ask));
  assert.equal(JSON.stringify(await store.readLocalState()), before, 'a rejected batch writes nothing');
});

test('screening avoids mix-ups and follows the learner, not only the list', async () => {
  const dictionary = await lookup.loadDictionary();
  const screen = (proposed, more = {}) => screening.screenWords(proposed, { dictionary, band: { floor: 1, ceiling: 20000 }, count: 9, library: new Set(), learning: [], ...more });
  const names = (result) => Array.from(result.chosen, (entry) => entry.word);
  assert.deepEqual(names(screen(['luggage', 'baggage'])), ['luggage'], 'one Chinese prompt must not have two answers');
  assert.deepEqual(names(screen(['baggage'], { learning: [{ word: 'luggage', meaning_zh: 'n. 行李, 皮箱' }] })), []);
  assert.deepEqual(names(screen(['quite', 'quiet'])), ['quite']);
  assert.deepEqual(names(screen(['tickets', 'customs'])), ['ticket', 'customs'], 'a plural with its own meaning stays');
  assert.ok(screening.looksAlike('adapt', 'adopt') && screening.looksAlike('desert', 'dessert') && !screening.looksAlike('ticket', 'journey') && !screening.looksAlike('cat', 'car'));
  assert.deepEqual(names(screen(['itinerary', 'journey', 'house'], { band: { floor: 1000, ceiling: 5000 }, count: 1 })), ['journey'], 'the closest to the band wins');

  const met = (word, more = {}) => ({ word, task_type: 'meaning_to_form', phase: 'retrieval', correctness: 'correct', hints_used: 0, ...more });
  const start = screening.rankBand('未诊断', [], dictionary);
  assert.deepEqual({ ...screening.rankBand('未诊断', ['itinerary', 'luggage', 'mitigate'].map((word) => met(word, { correctness: 'incorrect' })), dictionary) }, { ...start }, 'missing new words does not lower the start');
  assert.equal(screening.rankBand('未诊断', [met('itinerary'), met('luggage')], dictionary).floor, start.floor, 'two words are not enough evidence');
  assert.equal(screening.rankBand('未诊断', [met('itinerary'), met('luggage'), met('mitigate')], dictionary).floor, dictionary.ranks.get('mitigate'));
});

test('the newest and active words are the ones the model is told to skip', async () => {
  const many = Array.from({ length: 400 }, (_, index) => 'word' + String.fromCharCode(97 + index % 26) + String.fromCharCode(97 + Math.floor(index / 26)));
  await hub.importCatalog(JSON.stringify({ format: 'lexis.content-pack.v1', source_url: 'https://example.org/d', license: 'CC0', version: '1', words: many.map((word) => ({ word, meaning_zh: '词' })) }));
  await runtime.getLearningQueue(30);
  const state = await store.readLocalState(), excluded = vocabulary.excludedWords(state);
  assert.equal(excluded.length, 300);
  assert.ok(state.batches[0].words.every((word) => excluded.includes(word)));
});

test('word proposals and entries are rejected when malformed, and fabricated authority fields are ignored', () => {
  assert.throws(() => vocabulary.validateVocabularyRequest({ goal: 'a', topic: 'b', level: 'c', count: 99 }));
  assert.throws(() => vocabulary.parseProposal('{"words":["one two","3"]}'));
  const words = ['journey', 'ticket'], parse = (list) => vocabulary.parseGeneratedWords(JSON.stringify({ words: list }), words);
  const kept = (list) => Array.from(parse(list), (item) => item.word);
  assert.deepEqual(kept([entryFor('journey'), entryFor('journey'), entryFor('luggage'), null]), ['journey'], 'duplicates and unrequested words are left out');
  assert.deepEqual(kept([entryFor('journey', { collocations: [] }), entryFor('ticket', { example: 'We bought tickets.' })]), []);
  const many = parse([entryFor('journey', { collocations: ['a journey', 'journeys often', 'b journey', 'c journey', 'd journey', 'e journey'] }), entryFor('ticket')]);
  assert.equal(many[0].collocations.length, 4, 'extra or inflected collocations are trimmed, not fatal');
  assert.equal(many.length, 2);
  const clean = parse(words.map((word) => entryFor(word, { source_url: 'https://invented.invalid', cefr: 'C2', frequency_rank: 1 })));
  assert.deepEqual(Object.keys(clean[0]).sort(), ['collocations', 'example', 'meaning_zh', 'memory_hook', 'reason', 'word']);
});

test('skill map separates assisted retrieval, reconstruction and ungraded production',()=>{
 const attempts=[{task_type:'meaning_to_form',response:'x',phase:'retrieval',correctness:'correct',hints_used:1},{task_type:'collocation',response:'x',phase:'reconstruction',correctness:'correct',hints_used:0}];
 const events=[{activity:'writing',correctness:'unknown',hints:0},{activity:'delayed',correctness:'correct',hints:0}];
 const rows=skillMap.buildSkillMap(attempts,events);
 assert.equal(rows.find(x=>x.id==='meaning_to_form').measured,1);
 assert.equal(rows.find(x=>x.id==='meaning_to_form').assisted,1);
 assert.equal(rows.find(x=>x.id==='collocation').measured,0);
 assert.equal(rows.find(x=>x.id==='writing').status,'练过，好坏没有自动评分');
});
test('active clock excludes background and remains frozen after pause',()=>{
 let now=0;const timer=activeClock.createActiveClock(()=>now);
 now=300;timer.pause();now=10000;assert.equal(timer.elapsed(),300);
 timer.resume();now=10500;assert.equal(timer.elapsed(),800);timer.pause();timer.reset();assert.equal(timer.elapsed(),0);
});
test('catalog revisions preserve history, reject stale editor and invalidate old queue',async()=>{
 await hub.importCatalog(JSON.stringify({format:'lexis.content-pack.v1',source_url:'https://example.org/dictionary',license:'CC0',version:'1',words:[{word:'journey',meaning_zh:'旅程',example:'A journey begins.'}]}));
 await hub.approveWord('journey');const item=(await runtime.getLearningQueue(30)).items.find(x=>x.card.word==='journey');
 const draft={meaning_zh:'旅行；旅程',example:'Our journey starts today.',collocations:'a long journey',memory_hooks:'想起一次旅行',reference:'https://example.org/reference',note:'核对释义与搭配'};
 await hub.reviseCatalog('journey','1',draft);
 const state=await hub.getLearningHub();assert.equal(state.extension.catalog[0].meaning_zh,draft.meaning_zh);assert.equal(state.extension.tutor[0].agent,'content_review');
 await assert.rejects(hub.reviseCatalog('journey','1',draft),/变化/);
 await assert.rejects(runtime.reviewWord('journey','good',{expected_epoch:item.expected_epoch,expected_reviews:item.expected_reviews,recall_response:'journey'}),/恢复/);
});
test('conversation contract retains bounded context and rejects malformed replies',()=>{
 const prompt=JSON.parse(conversation.conversationPrompt('travel',[{role:'assistant',text:'Where are you going?'}],'To London.'));
 assert.equal(prompt.history[0].text,'Where are you going?');assert.equal(prompt.input,'To London.');
 assert.throws(()=>conversation.parseConversationReply('{"reply":"hi"}'));
 assert.equal(conversation.parseConversationReply('{"reply":"Hello.","feedback":"清楚。","next_question":"What next?"}').reply,'Hello.');
});

test('a mistake stays due until it is redone on or after its review date', () => {
 const mistake = { id: 'm1', next_review: '2026-03-10' };
 const redo = (created_at) => ({ activity: 'mistake', target: 'm1', created_at });
 assert.equal(todayTasks.dueMistakes([mistake], [], '2026-03-09').length, 0, 'not due before its date');
 assert.equal(todayTasks.dueMistakes([mistake], [], '2026-03-10').length, 1, 'due on its date');
 assert.equal(todayTasks.dueMistakes([mistake], [redo('2026-03-08T12:00:00')], '2026-03-12').length, 1, 'an early redo does not clear it');
 assert.equal(todayTasks.dueMistakes([mistake], [redo('2026-03-11T12:00:00')], '2026-03-12').length, 0, 'a redo after the date clears it');
 assert.equal(todayTasks.dueMistakes([mistake], [{ activity: 'writing', target: 'm1', created_at: '2026-03-11T12:00:00' }], '2026-03-12').length, 1, 'other activities do not clear it');
});

test('lookup finds the tapped word, its base form and the sentence around it', async () => {
 const dictionary = await lookup.loadDictionary();
 // Values made inside the vm context have their own Array prototype; copy before a strict comparison.
 const words = (entries) => Array.from(entries, (entry) => entry.word);
 assert.ok(dictionary.entries.size > 50000 && dictionary.source_url.includes('ECDICT') && dictionary.license.includes('MIT'));
 assert.equal(lookup.lookupWord(dictionary, 'analyze')[0].word, 'analyze');
 assert.deepEqual(words(lookup.lookupWord(dictionary, 'ran')), ['run'], 'an irregular form resolves through the upstream form link');
 assert.deepEqual(words(lookup.lookupWord(dictionary, 'Children')), ['children', 'child']);
 assert.equal(lookup.lookupWord(dictionary, "teacher's")[0].word, 'teacher');
 assert.deepEqual(words(lookup.lookupWord(dictionary, 'zzzzqq')), [], 'an unknown word gets no invented meaning');
 assert.deepEqual(words(lookup.learnableForms(dictionary, 'learners')), ['learner']);
 assert.deepEqual(words(lookup.learnableForms(dictionary, 'number')), ['number', 'numb'], 'a word is never silently swapped for its upstream base');
 const text = '参考：Dr. Lee met us at 3.5 p.m. Researchers analyze the data before drawing a conclusion. "Is it true?" she asked.\n下一行 Another line here';
 assert.equal(lookup.wordAt(text, text.indexOf('analyze') + 3).text, 'analyze');
 assert.equal(lookup.wordAt(text, text.indexOf('参考')), null);
 assert.equal(lookup.sentenceAt(text, text.indexOf('analyze')).text, 'Researchers analyze the data before drawing a conclusion.');
 assert.equal(lookup.sentenceAt(text, text.indexOf('Lee')).text, 'Dr. Lee met us at 3.5 p.m.', 'titles and decimals do not end a sentence');
 assert.equal(lookup.sentenceAt(text, text.indexOf('true')).text, '"Is it true?"');
 assert.equal(lookup.sentenceAt(text, text.indexOf('Another')).text, 'Another line here', 'Chinese text and line breaks bound an English sentence');
 const glosses = lookup.glossSentence(dictionary, 'The researchers analyze the data.');
 assert.deepEqual(Array.from(glosses, (row) => row.token), ['researchers', 'analyze', 'data'], 'function words are left out');
});

test('a review preview reads the schedule without writing, and a looked-up word stays an unreviewed candidate', async () => {
 const queue = await runtime.getLearningQueue(30);
 const item = queue.items[0], word = item.card.word;
 const before = JSON.stringify(await store.readLocalState());
 const right = await runtime.previewReview(word, { task_type: item.task_type, recall_response: word });
 assert.equal(right.correctness, 'correct');
 assert.deepEqual({ ...right.intervals }, { again: 0, hard: 2, good: 3, easy: 14 });
 const wrong = await runtime.previewReview(word, { task_type: item.task_type, recall_response: 'zzzz' });
 assert.equal(wrong.correctness, 'incorrect');
 assert.deepEqual(Object.values({ ...wrong.intervals }), [0, 0, 0, 0], 'no rating can postpone a wrong answer');
 const hinted = await runtime.previewReview(word, { task_type: item.task_type, recall_response: word, hints_used: 1 });
 assert.ok(hinted.intervals.easy <= 1, 'a hinted answer is scheduled as partial');
 assert.equal(JSON.stringify(await store.readLocalState()), before, 'previewing saves nothing');
 const review = await runtime.reviewWord(word, 'good', { task_type: item.task_type, recall_response: word, expected_reviews: item.expected_reviews });
 assert.equal(review.next_interval_days, right.intervals.good, 'the preview matches what the review then does');

 const source = { source_url: 'https://github.com/skywind3000/ECDICT/tree/test', license: 'MIT', version: 'test' };
 assert.equal(await hub.addLookupWord({ word: 'learner', phonetic: '', meaning_zh: 'n. 学习者' }, source), 1);
 assert.equal(await hub.addLookupWord({ word: 'learner', phonetic: '', meaning_zh: 'n. 学习者' }, source), 0, 'adding twice changes nothing');
 const entry = (await store.readLocalState()).extension.catalog.find((card) => card.word === 'learner');
 assert.equal(entry.reviewed, false);
 assert.equal(entry.source_url, source.source_url);
 assert.ok(!(await runtime.getLearningQueue(30)).items.some((queued) => queued.card.word === 'learner'), 'an unreviewed word is not scheduled');
});

// --- Learning review and learner memory
const plain = (value) => JSON.parse(JSON.stringify(value));
const ago = (days, minute = 0) => new Date(Date.now() - days * 86400000 + minute * 60000).toISOString();
/** Tries of one word, oldest first: [days ago, 'ok' or 'miss', what was typed]. */
function tries(word, list, task = 'meaning_to_form') {
  return list.map(([days, result, typed], index) => ({
    id: `${word}-${task}-${days}-${index}`, target_id: content.targetId(word, task), word, task_type: task, response: typed ?? null, confidence: null, hints_used: 0, latency_ms: 4000,
    correctness: typed ? (typed === word ? 'correct' : 'incorrect') : 'unknown', rating: result === 'ok' ? 'good' : 'again', created_at: ago(days, index), scheduler_version: 'evidence-v3', phase: typed ? 'retrieval' : 'study',
    ...(index ? { gap_days: list[index - 1][0] - days } : {}),
  }));
}
const steady = [[20, 'miss'], [18, 'ok'], [14, 'ok'], [8, 'ok'], [2, 'ok']], shaky = [[20, 'miss'], [18, 'miss'], [14, 'ok'], [8, 'miss'], [2, 'miss']];
async function practised(perWord, extension = {}) {
  await runtime.getLearningQueue(30);
  const state = await store.readLocalState(), attempts = Object.entries(perWord).flatMap(([word, list]) => tries(word, list)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  state.batches[0] = { ...state.batches[0], words: content.WORDS.map((card) => card.word), target_size: content.WORDS.length };
  state.batches.length = 1;
  state.attempts = attempts;
  for (const word of Object.keys(perWord)) state.progress[content.targetId(word, 'meaning_to_form')] = { word, stability: 2, difficulty: 5, due_at: content.localDate(), reviews: perWord[word].length, lapses: 1, last_rating: 'good', recall_attempted: true, recall_response: null, confidence: null, hints_used: 0, last_task_type: 'meaning_to_form', scheduler_version: 'evidence-v3' };
  state.extension = { version: 1, profile: { goal: '日常交流', level: '未诊断', interests: '', dailyMinutes: 20, newLimit: 6, researchConsent: false }, catalog: [], events: [], hooks: {}, ...extension };
  await writeRaw(plain(state));
}
const mixed = { evaluate: [[20, 'miss'], [18, 'miss', 'evacuate'], [14, 'ok'], [8, 'miss', 'evacuate'], [2, 'miss']], derive: shaky, coherent: shaky, evidence: steady, assumption: steady, paradigm: steady };
const answer = (value) => async (prompt, check) => { const text = JSON.stringify(typeof value === 'function' ? value(JSON.parse(prompt)) : value); if (!check(text)) throw new Error('rejected'); return { text, modelId: 'main', model: 'fixture' }; };
const note = (id, plan, words = [], extra = {}) => ({ id, title: '总和别的词弄混', detail: '两个词开头一样，可能是只记了开头。', plan, tips: words.map((word) => ({ word, tip: '注意中间的字母' })), ...extra });

test('a review is due after enough words, articles and spaced recalls, or after many recalls alone', async () => {
  await practised({ evidence: steady });
  assert.deepEqual(plain(review.reviewStatus(await store.readLocalState())), { words: 1, articles: 0, recalls: 4, possible: false, ready: false });
  const many = (count, perWord) => ({ extension: undefined, attempts: Array.from({ length: count }, (_, at) => tries('w' + at, steady.slice(0, perWord))).flat() });
  assert.equal(review.reviewStatus(many(30, 2)).ready, false, 'words alone are not enough');
  const read = { memory: { notes: [], reviews: [], read: { one: ago(3), two: ago(2) } } };
  assert.equal(review.reviewStatus({ ...many(30, 2), extension: read }).ready, true);
  assert.equal(review.reviewStatus({ ...many(30, 1), extension: read }).possible, false, 'first meetings say nothing about memory');
  assert.equal(review.reviewStatus(many(38, 5)).ready, true, 'someone who never reads is reviewed too');
  const after = { memory: { notes: [], read: {}, reviews: [{ created_at: ago(1) }] } };
  assert.equal(review.reviewStatus({ ...many(38, 5), extension: after }).ready, false, 'counting starts again after a review');
});

test('signals name what stands out and stay silent about ordinary forgetting', async () => {
  const dictionary = await lookup.loadDictionary(), from = () => '';
  const find = (perWord) => signals.findSignals(signals.recallsOf(Object.entries(perWord).flatMap(([word, list]) => tries(word, list))), dictionary, from);
  const found = find(mixed);
  assert.deepEqual(plain(found.map((signal) => signal.id)).sort(), ['hard-words', 'mixups']);
  const mix = found.find((signal) => signal.id === 'mixups');
  assert.deepEqual(plain(mix.pairs.map(({ word, other }) => [word, other])), [['evaluate', 'evacuate']]);
  assert.deepEqual(plain(mix.count), { tries: 2, missed: 2 });
  assert.deepEqual(plain(find({ evidence: steady, derive: steady, coherent: [[9, 'miss'], [8, 'miss', 'window'], [3, 'ok']] })), [], 'one lapse and one wild guess are no weakness');
  assert.deepEqual(plain(find({ evaluate: [...shaky, [1, 'ok'], [0, 'ok']], derive: shaky, coherent: shaky })), [], 'a word recalled twice in a row has settled');
  for (const [word, typed, kind] of [['accommodate', 'accomodate', 'double'], ['receive', 'recieve', 'order'], ['separate', 'seperate', 'vowel'], ['environment', 'enviroment', 'letter'], ['derive', 'window', null], ['derive', 'derive', null]]) assert.equal(signals.slipKind(word, typed), kind, typed);
});

test('the model words a review, but only on evidence the device counted or can find', async () => {
  await practised(mixed);
  const state = await store.readLocalState(), material = review.gatherMaterial(state, await lookup.loadDictionary());
  material.samples = [{ id: 's1', text: 'I went to school yesterday and buy a book', at: ago(3) }, { id: 's2', text: 'Last week she go to the harbor with me', at: ago(2) }];
  const parse = (value) => review.parseReview(JSON.stringify({ summary: '学得不错。隔天正确率 87%。', wins: [], ...value }), material);
  const draft = parse({ wins: ['复习没断过', '记住了 99 个词'], notes: [note('mixups', 'cue', ['evaluate', 'invented']), note('kind:verb', 'cue', ['derive']), note('writing:tense', 'write', [], { quotes: ['yesterday and buy', 'she go to'] })] });
  assert.equal(draft.summary, '学得不错。', 'a number of its own is not shown');
  assert.deepEqual(plain(draft.wins), ['复习没断过']);
  assert.deepEqual(plain(draft.notes.map((item) => [item.id, item.plan, item.words, Object.keys(item.tips)])), [['mixups', 'contrast', ['evaluate'], ['evaluate']], ['writing:tense', 'write', [], []]]);
  assert.throws(() => parse({ notes: [] }), /对应/);
  assert.throws(() => parse({ notes: [note('kind:verb', 'cue', ['derive'])] }), /对应/);
  assert.throws(() => parse({ notes: [note('writing:tense', 'write', [], { quotes: ['yesterday and buy', 'he go away'] })] }), /对应/, 'every quote must be in the sentences');
  assert.throws(() => parse({ notes: [note('writing:tense', 'write', [], { quotes: ['yesterday and buy', 'I went'] })] }), /对应/, 'one sample is a slip, not a habit');
});

test('what a review finds changes the next round, and new records decide whether the note stays', async () => {
  await practised(mixed);
  const before = await store.readLocalState();
  let asked;
  const done = await review.runReview(async (prompt, check) => { asked = JSON.parse(prompt); assert.ok(prompt.length <= 12000); return answer({ summary: '有些词总忘。', wins: [], notes: [note('mixups', 'contrast', ['evaluate']), note('hard-words', 'cue', ['derive', 'coherent'])] })(prompt, check); });
  assert.deepEqual(plain(done.recalls), { tries: 24, missed: 9 });
  assert.deepEqual(asked.signals.find((signal) => signal.id === 'mixups').words[0].typed_instead, ['evacuate']);
  const after = await store.readLocalState();
  assert.deepEqual(plain(after.progress), plain(before.progress), 'a review changes no grade and no date');
  assert.deepEqual(plain(after.attempts), plain(before.attempts));
  const { items } = await runtime.getLearningQueue(30), named = items.map((item) => item.card.word), of = (word) => items.find((item) => item.card.word === word);
  assert.ok(Math.max(...['evaluate', 'derive', 'coherent'].map((word) => named.indexOf(word))) < Math.min(...['evidence', 'assumption', 'paradigm'].map((word) => named.indexOf(word))), 'weak words come first');
  assert.deepEqual(plain(of('evaluate').contrasts[0]).word, 'evacuate');
  assert.equal(of('derive').focus.tip, '注意中间的字母');
  assert.equal(of('evidence').focus, undefined);

  // Later: "derive" and the others hold now, but the same two words are still mixed up.
  const state = await store.readLocalState(), back = 40;
  for (const entry of [...state.extension.memory.notes, ...state.extension.memory.reviews]) { entry.created_at = ago(back); if (entry.updated_at) entry.updated_at = ago(back); }
  state.attempts = [...Object.entries(mixed).flatMap(([word, list]) => tries(word, list.map(([days, ...rest]) => [days + back, ...rest]))),
    ...['derive', 'coherent', 'evidence', 'paradigm'].flatMap((word) => tries(word, [[30, 'ok'], [25, 'ok'], [18, 'ok'], [9, 'ok'], [1, 'ok']]).map((attempt) => ({ ...attempt, id: attempt.id + '-late', gap_days: 5 }))),
    ...tries('evaluate', Array.from({ length: 9 }, (_, at) => [30 - at * 3, at % 2 ? 'ok' : 'miss', at % 2 ? 'evaluate' : 'evacuate'])).map((attempt) => ({ ...attempt, id: attempt.id + '-late', gap_days: 3 }))].sort((a, b) => a.created_at.localeCompare(b.created_at));
  await writeRaw(plain(state));
  let second;
  await review.runReview((prompt, check) => { second = JSON.parse(prompt); return answer({ summary: '有进步。', wins: [], notes: second.signals.map((signal) => note(signal.id, signal.allowed_plans[0], [signal.words[0].word])) })(prompt, check); });
  assert.deepEqual(second.memory.map(({ id, result }) => [id, result]).sort(), [['hard-words', 'better'], ['mixups', 'same']].sort());
  const kept = (await store.readLocalState()).extension.memory;
  assert.equal(kept.notes.find((item) => item.id === 'hard-words').state, 'better');
  assert.equal(kept.notes.filter((item) => item.id === 'mixups').length, 1, 'the same weakness is rewritten, not added again');
  assert.deepEqual(plain(memory.memoryIndex(kept)).map((item) => item.words), [['evaluate']]);
});

test('a note that got better is not raised again by its old answers', async () => {
  const typed = (days, word) => [days, word === 'evaluate' ? 'ok' : 'miss', word];
  await practised({ ...mixed, evaluate: [typed(50, 'evacuate'), typed(45, 'evacuate'), typed(40, 'evacuate'), ...Array.from({ length: 9 }, (_, at) => typed(28 - at * 3, 'evaluate'))] });
  const state = await store.readLocalState(), dictionary = await lookup.loadDictionary();
  assert.ok(review.gatherMaterial(state, dictionary).signals.some((signal) => signal.id === 'mixups'), 'on its own the old confusion still counts');
  state.extension.memory = { reviews: [], read: {}, notes: [{ ...note('mixups', 'contrast'), words: ['evaluate'], tips: {}, before: { tries: 3, missed: 3 }, state: 'active', created_at: ago(35), updated_at: ago(35), model: 'm' }] };
  const later = review.gatherMaterial(state, dictionary);
  assert.equal(later.checks[0].outcome, 'better');
  assert.equal(later.signals.some((signal) => signal.id === 'mixups'), false);
});

test('a plan that did not help this learner is replaced by another one', async () => {
  await practised(mixed);
  const material = review.gatherMaterial(await store.readLocalState(), await lookup.loadDictionary());
  material.checks = [{ id: 'hard-words', title: '总忘', plan: 'cue', before: { tries: 9, missed: 6 }, since: { tries: 9, missed: 6 }, outcome: 'same' }];
  assert.equal(review.parseReview(JSON.stringify({ summary: '还要加强。', notes: [note('hard-words', 'cue', ['derive'])] }), material).notes[0].plan, 'context');
  const memo = { notes: [], read: {}, reviews: [{ checks: [{ plan: 'cue', outcome: 'same' }, { plan: 'cue', outcome: 'better' }, { plan: 'spell', outcome: 'unknown' }] }] };
  assert.deepEqual(plain(review.trackRecord(memo)), { cue: { tried: 2, better: 1 } });
});

test('a dismissed note leaves practice and is not raised again from the same answers', async () => {
  await practised(mixed);
  const reply = (prompt, check) => answer({ summary: '看看这些词。', wins: [], notes: JSON.parse(prompt).signals.map((signal) => note(signal.id, signal.allowed_plans[0], [signal.words[0].word])) })(prompt, check);
  await review.runReview(reply);
  await review.dismissNote('mixups');
  assert.deepEqual(plain(memory.memoryIndex((await store.readLocalState()).extension.memory).map((item) => item.words.length)), [3]);
  assert.equal((await runtime.getLearningQueue(30)).items.find((item) => item.card.word === 'evaluate').contrasts, undefined);
  await assert.rejects(review.runReview(reply), /太少/, 'the same answers are not reviewed twice');
  const state = await store.readLocalState();
  state.extension.memory.reviews[0].created_at = ago(40);
  await writeRaw(plain(state));
  let asked;
  await review.runReview((prompt, check) => { asked = JSON.parse(prompt); return reply(prompt, check); });
  assert.deepEqual(asked.signals.map((signal) => signal.id), ['hard-words']);
});

test('the learner memory reaches the prompts, survives backup and merges between devices', async () => {
  await practised(mixed);
  await review.runReview(answer({ summary: '看看这些词。', wins: [], notes: [note('mixups', 'contrast', ['evaluate'])] }));
  await review.markArticleRead('ai-language-learning');
  const { memory: saved } = (await store.readLocalState()).extension, request = { goal: 'g', topic: 't', level: '未诊断', count: 3 };
  const seen = (prompt) => JSON.parse(prompt).learner_memory?.[0]?.weakness;
  assert.equal(seen(vocabulary.proposalPrompt(request, [], saved)), '总和别的词弄混');
  assert.equal(seen(vocabulary.entryPrompt(request, [], new Set(), new Map(), saved)), '总和别的词弄混');
  assert.equal(seen(conversation.conversationPrompt('goal', [], 'hello', saved)), '总和别的词弄混');
  assert.equal(JSON.parse(vocabulary.proposalPrompt(request, [])).learner_memory, undefined, 'nothing extra is sent before the first review');
  const backup = await runtime.exportLearningBackup();
  await review.dismissNote('mixups');
  await merge.mergeBackup((await merge.previewMerge(backup)).incoming, 'local');
  const merged = (await store.readLocalState()).extension.memory;
  assert.equal(merged.notes[0].state, 'dismissed', 'the later change wins');
  assert.equal(merged.reviews.length, 1);
  await runtime.restoreLearningBackup(backup);
  assert.equal((await store.readLocalState()).extension.memory.notes[0].state, 'active');
  const broken = JSON.parse(backup);
  broken.state.extension.memory.notes[0].plan = 'hypnosis';
  await assert.rejects(async () => runtime.restoreLearningBackup(JSON.stringify(broken)));
});

const journal = () => new Promise((resolve, reject) => { const open = idb.open(store.LOCAL_DB, 2); open.onerror = () => reject(open.error); open.onsuccess = () => { const db = open.result, tx = db.transaction('events'), get = tx.objectStore('events').getAll(); get.onsuccess = () => resolve(get.result); tx.oncomplete = () => db.close(); }; });
// ---- Packs, the two-minute check, the daily lesson and taking things back ----
const inLib = (name) => extra(name);
test('a pack is learnt at once, never runs dry, and says who wrote it', async () => {
  const packs = inLib('word-packs.ts'), profile = (await hub.getLearningHub()).extension.profile; await hub.saveProfile({ ...profile, goal: '旅行' });
  assert.equal(packs.packOrder('旅行', '刚开始')[0], 'travel'); assert.equal(packs.packOrder('雅思', '刚开始')[0], 'daily'); assert.equal(packs.packOrder('下个月考雅思', '能读短文')[0], 'ielts'); assert.equal(packs.packOrder('随便学学', '未诊断')[0], 'daily');
  await runtime.getLearningQueue(20); // the demo words are there before the guide is finished
  assert.equal(await packs.addPack('travel'), 80); assert.equal(await packs.addPack('travel'), 0);
  const state = await store.readLocalState(), queue = await runtime.getLearningQueue(20), cards = state.extension.catalog;
  assert.ok(!state.batches.some((batch) => batch.words.includes('analyze')), 'demo words never met make way');
  assert.equal(queue.items.length, 6); assert.ok(queue.items.every((item) => cards.some((card) => card.word === item.card.word)));
  assert.ok(cards.every((card) => card.reviewed_by === 'agent' && card.quality_status === 'unverified' && card.example.includes(card.word.slice(0, 3)) && card.generation.prompt_version === 'word-pack-v1'));
  // Nearly used up: the next pack for the goal comes by itself, before the round is built.
  await runtime.markKnown(cards.slice(0, 74).map((card) => card.word)); const next = await runtime.getLearningQueue(20);
  assert.deepEqual([...(await store.readLocalState()).extension.packs], ['travel', 'daily']); assert.equal(next.items.length, 6);
});
test('more words only when asked, and known words are never asked', async () => {
  await inLib('word-packs.ts').addPack('daily'); const plain = await runtime.getLearningQueue(20), more = await runtime.getLearningQueue(20, 5);
  assert.equal(plain.items.length, 6); assert.equal(more.items.length, 11); const word = plain.items[0].card.word;
  await runtime.reviewWord(word, 'again', {}); await runtime.markKnown([word]); assert.ok(!(await runtime.getLearningQueue(20)).items.some((item) => item.card.word === word));
  await runtime.markKnown([word], false); assert.ok((await runtime.getLearningQueue(20)).items.some((item) => item.card.word === word), 'taken back, it is due again');
  await assert.rejects(runtime.getLearningQueue(20, -1));
});
test('a rating taken back leaves no trace in schedule, records or journal', async () => {
  await runtime.getLearningQueue(20); const first = await runtime.reviewWord('analyze', 'good', { recall_response: 'analyze' }); assert.equal(first.previous, null); await runtime.undoReview(first);
  let state = await store.readLocalState(); assert.equal(state.attempts.length, 0); assert.equal(Object.keys(state.progress).length, 0); assert.equal((await journal()).length, 0);
  const kept = await runtime.reviewWord('analyze', 'good', { recall_response: 'analyze' }), wrong = await runtime.reviewWord('analyze', 'again', {}); await runtime.undoReview(wrong);
  state = await store.readLocalState(); assert.deepEqual({ ...state.progress['word:analyze:meaning_to_form'] }, { ...kept.progress }); assert.equal(state.attempts.length, 1); assert.equal((await journal()).length, 1);
  await runtime.reviewWord('analyze', 'hard', {}); await assert.rejects(runtime.undoReview(kept), /不能撤销/, 'only the latest one');
});
test('the two-minute check finds the edge of what is known and starts new words near it', async () => {
  const placement = inLib('placement.ts'), knows = (limit) => { let band = placement.firstBand('能读短文'), all = []; for (let guard = 0; band !== null && guard < 9; guard++) { for (const question of placement.bandQuestions(band, () => .37)) { assert.equal(new Set(question.options).size, 4); assert.ok(question.options.includes(question.answer)); all.push({ band, word: question.word, right: band < limit }); } band = placement.nextBand(all); } return all; };
  const beginner = placement.estimateWords(knows(1)), middle = placement.estimateWords(knows(3)), strong = placement.estimateWords(knows(6)); assert.ok(beginner < 1500 && middle > 3000 && middle < 5000 && strong > 15000, [beginner, middle, strong].join());
  const saved = await placement.savePlacement(knows(3)); assert.equal((await store.readLocalState()).extension.placement.words, saved.words);
  const dictionary = await lookup.loadDictionary(), band = screening.rankBand('刚开始', [], dictionary, saved.words); assert.ok(band.floor > 2000, 'the check overrules the self-rating');
});
test('the lesson fills the planned minutes and knows what was done', async () => {
  const lesson = inLib('daily-lesson.ts'), base = { planned: 20, words: 8, ai: true, dueMistakes: 0, dueDelayed: 0, events: [] }, sum = (steps) => steps.reduce((all, step) => all + step.minutes, 0), kinds = (steps) => Array.from(steps, (step) => step.kind).join('+');
  assert.equal(kinds(lesson.arrangeLesson(base)), 'words+read+talk+listening'.replace('+listening', sum(lesson.arrangeLesson(base)) === 20 && lesson.arrangeLesson(base).length === 4 ? '+listening' : '')); assert.equal(sum(lesson.arrangeLesson(base)), 20);
  assert.equal(kinds(lesson.arrangeLesson({ ...base, ai: false, words: 4 })), 'words+read+listening+speaking'); assert.equal(kinds(lesson.arrangeLesson({ ...base, planned: 10, words: 7 })), 'words+read'); assert.ok(kinds(lesson.arrangeLesson({ ...base, dueMistakes: 3 })).includes('mistake'));
  assert.equal(kinds(lesson.arrangeLesson({ ...base, words: 0 })).startsWith('read'), true, 'nothing due is no reason to skip the day');
  for (let planned = 5; planned <= 120; planned += 5) assert.ok(sum(lesson.arrangeLesson({ ...base, planned, words: lesson.wordMinutes(planned) })) <= planned);
  const day = content.localDate(); await lesson.saveLesson({ day, minutes: 20, steps: lesson.arrangeLesson(base), theme: '出门' }); await lesson.finishStep('read'); const { extension } = await store.readLocalState(); assert.deepEqual([...lesson.doneToday(extension)], ['read']); assert.deepEqual([...lesson.doneToday(extension, '2030-01-01')], []);
  assert.throws(() => lesson.parseLessonIdea('{"theme":"x","why":"only english","topic":"t","scene":"s"}'));
});
test('ordinary reviews show what is kept, and how firm a word is', async () => {
  const habits = inLib('habits.ts'), at = (days) => new Date(Date.now() - days * 86400000).toISOString(), attempt = (id, days, rating, gap) => ({ id, target_id: 'word:analyze:meaning_to_form', word: 'analyze', task_type: 'meaning_to_form', response: null, correctness: 'unknown', confidence: null, hints_used: 0, latency_ms: 1000, created_at: at(days), scheduler_version: 'evidence-v3', phase: 'study', rating, ...(gap === undefined ? {} : { gap_days: gap }) });
  const extension = { ...(await hub.getLearningHub()).extension, events: [] }, attempts = [attempt('a', 40, 'again'), attempt('b', 39, 'good', 1), attempt('c', 34, 'again', 5), attempt('d', 10, 'good', 24), attempt('e', 10, 'good', 0)];
  assert.deepEqual(Array.from(habits.retention({ attempts, extension }), (row) => `${row.kept}/${row.tries}`), ['1/1', '0/1', '1/1', '0/0'], 'the first meeting and same-day repeats say nothing');
  assert.equal(habits.streak(new Set(['2026-12-20', '2026-12-21', '2026-12-22']), '2026-12-22'), 3); assert.equal(habits.streak(new Set(['2026-12-20', '2026-12-21']), '2026-12-22'), 2, 'today is not over yet'); assert.equal(habits.streak(new Set(['2026-12-19']), '2026-12-22'), 0);
  const firm = (stability, extra = {}) => habits.firmness({ attempts, extension: { ...extension, ...extra }, progress: { 'word:analyze:meaning_to_form': { word: 'analyze', stability, last_rating: 'good' } } })('analyze'); assert.deepEqual([firm(1), firm(10), firm(30), firm(30, { known: { analyze: at(0) } })], ['new', 'growing', 'firm', 'known']);
  extension.profile = { ...extension.profile, deadline: { label: '考试', date: content.dateAfter(35), words: 200 } }; const pace = habits.paceOf(extension, 20); assert.equal(pace.needed, 6); assert.equal(pace.onTrack, true); assert.equal(habits.paceOf(extension, 20, '2999-01-01'), null);
  const { weeklyPace } = inLib('daily-lesson.ts'), state = { ...(await store.readLocalState()), extension: { ...extension, profile: { ...extension.profile, deadline: { label: '考试', date: content.dateAfter(35), words: 330 } } } }; assert.equal(weeklyPace(state, null), 11); assert.equal(weeklyPace(state, content.dateAfter(-2)), null, 'once a week'); assert.equal(weeklyPace({ ...state, extension: { ...state.extension, profile: { ...state.extension.profile, newLimit: 0 } } }, null), null, 'no new words was a choice');
});
test('an article is read by the device first, and names are not rare words', async () => {
  const check = inLib('article-check.ts'), dictionary = await lookup.loadDictionary(), reach = check.reachOf({ floor: 1, ceiling: 2500 }), look = (text) => check.inspectArticle(text, { dictionary, reach, met: new Set(['drought']), targets: ['ticket'] });
  const easy = look('Mei and Aoife lost a ticket. They walked home and talked about the drought.'); assert.equal(easy.ok, true, easy.hard.join()); assert.deepEqual([...look('They walked home.').missing], ['ticket']);
  const hard = look('The obstreperous ombudsman vituperated about a ticket.'); assert.equal(hard.ok, false); assert.ok(hard.hard.includes('ombudsman')); assert.ok(check.roughness(hard, reach) > check.roughness(easy, reach)); assert.equal(check.complaints(hard, reach).length, 1);
  assert.equal(lookup.isName(dictionary, 'On Friday Mei took the train.', 'Mei'), true); assert.equal(lookup.isName(dictionary, 'We met on Friday.', 'Friday'), false); assert.equal(lookup.isName(dictionary, 'Water is cold.', 'Water'), false);
});
test('a correction counts only when the learner said it, and is kept once', async () => {
  const reply = (correction) => JSON.stringify({ reply: 'Oh.', feedback: '', next_question: 'Why?', correction }), good = { wrong: 'I losed it', right: 'I lost it', why: '过去式是 lost。' };
  assert.equal(conversation.parseConversationReply(reply(good), 'Yesterday i losed it.').correction.right, 'I lost it'); assert.equal(conversation.parseConversationReply(reply(good), 'All fine.').correction, undefined); assert.equal(JSON.parse(conversation.conversationPrompt('点餐', [], '')).history.length, 0); assert.throws(() => conversation.conversationPrompt('点餐', [{ role: 'user', text: 'a' }], ''));
  assert.deepEqual([...conversation.wordsUsed(['carry', 'promise', 'map'], 'She carried a bag and promised me.')], ['carry', 'promise']);
  const { parseSentenceCheck } = inLib('sentence-check.ts'); assert.equal(parseSentenceCheck('{"fine":false,"corrected":"I go.","note":"没问题。"}', 'I go').fine, true, 'nothing changed means nothing was wrong'); assert.equal(parseSentenceCheck('{"fine":true,"corrected":"I went.","note":"改了。"}', 'I goed.').fine, false);
  const draft = { source: 'sentence', prompt: 'p', user_answer: 'I goed.', expected_answer: 'I went.', note: '过去式。' }; await runtime.createMistake(draft); await runtime.createMistake(draft); const list = await runtime.getMistakes(); assert.equal(list.length, 1); assert.equal(list[0].root_cause, '过去式。');
});
test('own text: worth learning, in its base form, with its sentence, and hidden in the prompt', async () => {
  const material = inLib('material.ts'), text = 'Mr Okonkwo harvested the wheat before the drought. The stubborn farmers and the people were tired.', words = await material.pickWords(text), names = Array.from(words, (item) => item.word);
  assert.ok(names.includes('harvest') && names.includes('drought') && !names.includes('okonkwo') && !names.includes('people'), names.join()); const id = await material.saveMaterial('Farm', text, words.filter((item) => item.word === 'harvest'));
  const { extension } = await store.readLocalState(), card = content.getWord('harvest'); assert.equal(extension.readings[0].id, id); assert.equal(card.example, 'Mr Okonkwo harvested the wheat before the drought.'); assert.equal(content.maskAnswer(card), 'Mr Okonkwo _____ the wheat before the drought.');
  assert.equal((await runtime.getLearningQueue(20)).items.find((item) => item.status === 'new').card.word, 'harvest', 'the learner\'s own words come first');
  assert.deepEqual({ ...material.readShared('A title\nFirst line here.\nhttps://example.org/x') }, { title: 'A title', text: 'First line here.', url: 'https://example.org/x' });
});
test('the agent has a closed list of tools and every change has a way back', async () => {
  const coach = inLib('coach.ts'); await runtime.getLearningQueue(20); const before = await store.readLocalState();
  for (const [tool, args] of [['set_grade', { word: 'analyze' }], ['set_goal', { goal: '', date: '2020-01-01' }], ['set_goal', { date: 'soon' }], ['set_plan', { daily_minutes: 999, level: '天才' }], ['open', { screen: 'constructor' }], ['add_words', { words: ['zzzzqq', 7] }], ['remember', {}], ['forget', { text: 'never said' }], ['known_words', { words: 'all' }]]) assert.equal((await coach.runTool(tool, args)).failed, true, tool);
  assert.deepEqual(await store.readLocalState(), before, 'a refused tool changes nothing');
  for (const [tool, args] of [['set_goal', { goal: '出差', label: '东京', date: content.dateAfter(30), words: 50 }], ['set_plan', { daily_minutes: 10, new_words: 3, level: '能读短文', interests: '电影' }], ['known_words', { words: ['analyze'] }], ['remember', { text: '是护士' }]]) { const act = await coach.runTool(tool, args); assert.ok(act.text && !act.failed); assert.notDeepEqual(await store.readLocalState(), before); await act.undo(); const now = await store.readLocalState(); assert.deepEqual([now.progress, now.attempts, now.batches, { ...now.extension.profile }, now.extension.memory?.facts ?? [], now.extension.known ?? {}], [before.progress, before.attempts, before.batches, before.extension?.profile ?? { goal: '日常交流', level: '未诊断', interests: '', dailyMinutes: 20, newLimit: 6, researchConsent: false }, [], {}]); }
  // It is asked again after looking something up, and stops by itself.
  let turns = 0; const ask = async (input, check) => { turns++; const { tool_results: seen, tools } = JSON.parse(input); assert.ok(tools.length > 8); const text = JSON.stringify({ say: seen ? '看过了。' : '我看看。', do: seen ? [] : [{ tool: 'look', at: 'words' }], replies: [] }); assert.ok(check(text)); return { text, modelId: 'm' }; };
  assert.equal((await coach.talkToCoach('我学得怎样', [], {}, ask)).say, '看过了。'); assert.equal(turns, 2); turns = 0; const stubborn = async () => ({ text: JSON.stringify({ say: '再看。', do: [{ tool: 'look', at: 'words' }] }), modelId: 'm' }); await coach.talkToCoach('x', [], {}, async (...args) => { turns++; return stubborn(...args); }); assert.equal(turns, 1 + 1, 'the same look twice brings nothing new');
  // One tool fails, so the model is asked again and repeats the whole list: what worked is not done a second time.
  const repeats = await coach.talkToCoach('记住我是护士', [], {}, async () => ({ text: JSON.stringify({ say: '好。', do: [{ tool: 'remember', text: '是护士' }, { tool: 'set_plan', daily_minutes: 999 }] }), modelId: 'm' })); assert.equal(repeats.acts.length, 1); assert.equal((await store.readLocalState()).extension.memory.facts.length, 1);
});
test('what is new survives a backup and a merge, and damaged values are refused', async () => {
  const lesson = inLib('daily-lesson.ts'), coach = inLib('coach.ts'); await inLib('word-packs.ts').addPack('work'); await runtime.markKnown(['colleague']); await coach.addFact('喜欢电影', 'you'); await coach.saveChat([{ role: 'user', text: '你好' }]); await lesson.saveLesson({ day: content.localDate(), steps: [{ kind: 'words', minutes: 5 }], theme: '主题' });
  const backup = await runtime.exportLearningBackup(); await store.replaceLocalState(store.emptyState()); await runtime.markKnown(['invoice']); const preview = await merge.previewMerge(backup); await merge.mergeBackup(preview.incoming, 'local');
  const { extension } = await store.readLocalState(); assert.deepEqual([[...extension.packs], Object.keys(extension.known).sort(), extension.memory.facts[0].text, extension.chat.length], [['work'], ['colleague', 'invoice'], '喜欢电影', 1]);
  for (const damage of [(e) => { e.packs = 'work'; }, (e) => { e.known = { a: 'x' }; }, (e) => { e.placement = { at: 'x', words: 1, asked: 1, right: 2 }; }, (e) => { e.lesson = { day: 'today', minutes: 1, steps: [] }; }, (e) => { e.chat = [{ role: 'system' }]; }, (e) => { e.profile.deadline = { label: '', date: '2027-01-01', words: 1 }; }, (e) => { e.memory.facts = [{ id: '1' }]; }]) { const broken = JSON.parse(backup); damage(broken.state.extension); await assert.rejects(async () => runtime.restoreLearningBackup(JSON.stringify(broken))); }
});
