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

function loadModules() {
  const cache = new Map();
  const context = vm.createContext({
    indexedDB: idb, crypto: webcrypto, structuredClone, TextEncoder, Date, setTimeout, clearTimeout,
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
}
beforeEach(() => { idb = new IDBFactory(); loadModules(); });

async function writeRaw(state) {
  await new Promise((resolve, reject) => {
    const request = idb.open(store.LOCAL_DB, 1);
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
    const request = idb.open(store.LOCAL_DB, 1);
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

test('follow-up skills are queued; reconstruction is kept separate from retrieval correctness', async () => {
  const item = (await runtime.getLearningQueue(30)).items[0];
  await runtime.reviewWord(item.card.word, 'good', { recall_response: item.card.word, expected_reviews: 0 });
  await runtime.recordAttempt({ word: item.card.word, task_type: 'collocation', response: 'I use ' + item.card.word + ' in a new context.', phase: 'reconstruction' });
  const tasks = (await runtime.getLearningQueue(30)).items.filter((entry) => entry.card.word === item.card.word).map((entry) => entry.task_type);
  assert.ok(tasks.includes('form_to_meaning') && tasks.includes('collocation'));
  const evidence = (await runtime.getEvidence()).find((entry) => entry.target_id.endsWith(':collocation'));
  assert.equal(evidence.correct_attempts, 0);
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
