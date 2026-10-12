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
 assert.equal((await hub.delayedTasks()).length,2);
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

test('scheduler versioned golden vectors cover rating and objective overrides',()=>{
 const cases=JSON.parse(readFileSync(new URL('./fixtures/scheduler-evidence-v1.json',import.meta.url),'utf8'));
 for(const expected of cases){const actual=scheduler.schedule(undefined,expected.rating,expected.correctness,new Date('2026-10-11T12:00:00Z'));for(const key of ['stability','difficulty','days','lapses'])assert.equal(actual[key],expected[key]);}
});
test('version 1 database upgrades existing attempts to the journal without losing state',async()=>{
 idb=new IDBFactory();loadModules();
 const sample={schema:1,batches:[],progress:{},attempts:[],mistakes:[]};
 await new Promise((resolve,reject)=>{const open=idb.open(store.LOCAL_DB,1);open.onupgradeneeded=()=>open.result.createObjectStore('learning');open.onsuccess=()=>{const db=open.result,tx=db.transaction('learning','readwrite');tx.objectStore('learning').put(sample,'state');tx.oncomplete=()=>{db.close();resolve();};};open.onerror=()=>reject(open.error);});
 const item=(await runtime.getLearningQueue(30)).items[0];await runtime.reviewWord(item.card.word,'good',{recall_response:item.card.word});
 assert.equal((await store.readLocalState()).attempts.length,1);
});

function aiFixture(){return ['journey','ticket','luggage'].map(word=>({word,meaning_zh:'旅行相关释义',example:'We discuss '+word+' today.',collocations:['my '+word],memory_hook:'想象一次出行。',reason:'符合旅行交流目标。'}));}
test('AI vocabulary saves as provenance-tagged candidates, deduplicates, approves and survives backup',async()=>{
 const request={goal:'旅行交流',topic:'机场',level:'初学',count:3},words=vocabulary.parseGeneratedWords(JSON.stringify({words:aiFixture()}),3);
 const entries=vocabulary.generatedCatalog(words,request,{modelId:'main',model:'fixture-v1',apiFormat:'openai_chat'});
 assert.equal((await vocabulary.saveGeneratedCatalog(entries,'')).added,3);
 assert.equal((await vocabulary.saveGeneratedCatalog(entries,'')).duplicates,3);
 assert.equal((await hub.getLearningHub()).words.some(x=>x.word==='journey'),false);
 await hub.approveWord('journey');
 assert.ok((await runtime.getLearningQueue(30)).items.some(x=>x.card.word==='journey'));
 const backup=await runtime.exportLearningBackup();await runtime.restoreLearningBackup(backup);
 const loaded=await hub.getLearningHub();assert.equal(loaded.extension.catalog[0].generation.model,'fixture-v1');assert.equal(loaded.extension.catalog[0].source_url.startsWith('urn:lexis:ai:'),true);
 assert.ok(loaded.words.some(x=>x.word==='journey'));
 await assert.rejects(vocabulary.saveGeneratedCatalog(entries,''),/恢复或合并/);
});
test('AI vocabulary rejects malformed content without mutation and ignores fabricated authority fields',async()=>{
 const before=await store.readLocalState(),fixture=aiFixture();
 for(const words of [[fixture[0]], [fixture[0],fixture[0],fixture[2]], fixture.map(x=>({...x,example:'No target here.'})),fixture.map(x=>({...x,collocations:[]}))])assert.throws(()=>vocabulary.parseGeneratedWords(JSON.stringify({words}),3));
 assert.throws(()=>vocabulary.vocabularyPrompt({goal:'a',topic:'b',level:'c',count:99},[]));
 const clean=vocabulary.parseGeneratedWords(JSON.stringify({words:fixture.map(x=>({...x,source_url:'https://invented.invalid',cefr:'C2',frequency_rank:1}))}),3);
 const entries=vocabulary.generatedCatalog(clean,{goal:'a',topic:'b',level:'c',count:3},{modelId:'main',model:'test',apiFormat:'gemini'});
 assert.ok(entries.every(x=>x.cefr==='未标注'&&x.frequency_rank===0&&!x.source_url.includes('invented')));
 assert.deepEqual(await store.readLocalState(),before);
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
