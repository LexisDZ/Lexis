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
let skillMap, activeClock, conversation, humanReview, readingFeatures;
let experiment;
let todayTasks;
let lookup;
let relearning;
let screening;
let family;
let round, spelling;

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
  experiment=load(join(lib,'learning-experiment.ts'));
  skillMap=load(join(lib,'skill-map.ts'));activeClock=load(join(lib,'active-clock.ts'));conversation=load(join(lib,'conversation.ts'));humanReview=load(join(lib,'human-review.ts'));readingFeatures=load(join(lib,'reading-features.ts'));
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
  assert.ok((await runtime.getAgentPlan()).roles.length > 0);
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
  assert.equal(tasks(full).filter((id) => id.endsWith('collocation')).length, 4);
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
test('research export requires consent and excludes raw responses and targets',async()=>{
 await runtime.getLearningQueue(30);
 await hub.savePractice({activity:'writing',strand:'output',target:'analyze',prompt:'private prompt',response:'private answer',correctness:'unknown',hints:0,duration_ms:20});
 await assert.rejects(hub.exportResearch(),/同意/);
 const profile=(await hub.getLearningHub()).extension.profile;profile.researchConsent=true;await hub.saveProfile(profile);
 const exported=await hub.exportResearch();assert.ok(!exported.includes('private')&&!exported.includes('analyze'));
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
 assert.equal(rows.find(x=>x.id==='writing').status,'已有产出，质量待核对');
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
test('human rubric is independent from original production and survives backup',async()=>{
 const event=await hub.savePractice({activity:'writing',strand:'output',target:'journey',prompt:'Write',response:'My original answer.',correctness:'unknown',hints:0,duration_ms:200});
 await humanReview.saveHumanReview(event.id,{task:2,clarity:1,accuracy:2,note:'The main idea is clear; check the tense.'});
 const backup=await runtime.exportLearningBackup();await runtime.restoreLearningBackup(backup);
 const state=(await hub.getLearningHub()).extension;assert.equal(state.events[0].correctness,'unknown');assert.equal(state.events[0].response,'My original answer.');assert.equal(state.tutor[0].agent,'human_review');
 assert.throws(()=>humanReview.saveHumanReview(event.id,{task:9,clarity:1,accuracy:2,note:'invalid'}));
});
test('conversation contract retains bounded context and rejects malformed replies',()=>{
 const prompt=JSON.parse(conversation.conversationPrompt('travel',[{role:'assistant',text:'Where are you going?'}],'To London.'));
 assert.equal(prompt.history[0].text,'Where are you going?');assert.equal(prompt.input,'To London.');
 assert.throws(()=>conversation.parseConversationReply('{"reply":"hi"}'));
 assert.equal(conversation.parseConversationReply('{"reply":"Hello.","feedback":"清楚。","next_question":"What next?"}').reply,'Hello.');
 const features=readingFeatures.readingFeatures('I travel because I learn.',new Set(['i','travel']));
 assert.equal(features.evidencedCoverage,60);assert.equal(features.connectors,1);
});
test('personal comparison fixes balanced assignments and prevents early or duplicate tests',async()=>{
 await runtime.getLearningQueue(30);
 assert.throws(()=>experiment.startExperiment(false),/确认/);
 const plan=await experiment.startExperiment(true);
 assert.equal(plan.assignments.filter(x=>x.condition==='retrieve').length,3);
 assert.equal(new Set(plan.assignments.map(x=>x.word)).size,6);
 await assert.rejects(experiment.startExperiment(true),/当前比较/);
 const word=plan.assignments[0].word;
 await experiment.recordExperimentTrial(plan.id,word,'training','');
 await assert.rejects(experiment.recordExperimentTrial(plan.id,word,'training','again'),/已经保存/);
 await assert.rejects(experiment.recordExperimentTrial(plan.id,word,'delayed',word),/次日/);
 assert.equal((await experiment.getExperiment()).trials.length,1);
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
