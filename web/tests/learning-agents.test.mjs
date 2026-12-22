import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import ts from 'typescript';
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/agent-learning-contracts.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports});
const {parseQueuePlan,parseGeneratedReading,parseReadingExplanation,parseSentenceBreakdown}=module.exports;
test('planner chooses which new words to meet: the exact number, only from the offer, each once',()=>{
 const item=(word,status,task_type='meaning_to_form')=>({card:{word},task_type,status});
 const round={items:[item('review','review'),item('ticket','new'),item('old','new','form_to_meaning'),item('journey','new')],new_candidates:[item('luggage','new'),item('visa','new')]};
 const plan=(...words)=>JSON.stringify({summary:'按用途选新词',order:words.map(word=>({id:word+':meaning_to_form',reason:'更常用',connection:'机场场景'}))});
 assert.deepEqual(Array.from(parseQueuePlan(plan('visa','ticket'),round).order,x=>x.id),['visa:meaning_to_form','ticket:meaning_to_form']);
 for(const words of [[],['visa'],['visa','ticket','luggage'],['visa','visa'],['visa','invented'],['visa','review'],['visa','old']])assert.throws(()=>parseQueuePlan(plan(...words),round),words.join());
 assert.throws(()=>parseQueuePlan(JSON.stringify({...JSON.parse(plan('visa','ticket')),summary:''}),round));
});
test('reading author needs target coverage and exact comprehension evidence',()=>{
 const paragraph='A traveler checks a ticket before a journey. She puts her luggage near the door and waits for a friend. They talk about their plans and decide to leave early because the station may be busy. The friend brings water and a small map for the trip.';
 const r={title:'A small journey',paragraphs:[paragraph,paragraph],target_words:['journey','ticket','luggage'],questions:[{question:'What does she check?',answer:'A ticket',evidence_quote:'A traveler checks a ticket'},{question:'What does the friend bring?',answer:'Water and a map',evidence_quote:'The friend brings water'}],retell_task:'Retell the plan.',transfer_task:'Plan a trip with a friend.',difficulty_note:'Mostly short sentences; level is an estimate.'};
 assert.equal(parseGeneratedReading(JSON.stringify(r),r.target_words,120).title,r.title);
 assert.throws(()=>parseGeneratedReading(JSON.stringify({...r,target_words:['unknown']}),r.target_words,120));
 r.questions[0].evidence_quote='fabricated quote';assert.throws(()=>parseGeneratedReading(JSON.stringify(r),r.target_words,120));
});
test('context explanation must match the exact selected word or sentence',()=>{
 const r={quote:'ticket',translation:'票',explanation:'名词，指这次旅程的票',usage:'buy a ticket',uncertainty:'具体类型取决于上下文',practice:'用 ticket 写一句话'};
 assert.equal(parseReadingExplanation(JSON.stringify(r),'ticket').translation,'票');
 assert.throws(()=>parseReadingExplanation(JSON.stringify(r),'journey'));
});
test('a sentence breakdown must be this sentence, whole and in order',()=>{
 const sentence='However, evidence from cognitive science suggests that technology alone is not enough.';
 const r={core:{text:'evidence suggests',zh:'证据表明'},parts:[{text:'However,',role:'转折',zh:'不过'},{text:'evidence from cognitive science',role:'说的是谁',zh:'认知科学的证据'},{text:'suggests',role:'做了什么',zh:'表明'},{text:'that technology alone is not enough',role:'表明的内容',zh:'光靠技术不够'}],whole:'先看证据表明，再看表明了什么：光靠技术是不够的。',tricky:''};
 const parse=(change={})=>parseSentenceBreakdown(JSON.stringify({...r,...change}),sentence);
 assert.equal(parse().parts.length,4);
 assert.equal(parse({tricky:undefined}).tricky,'');
 assert.throws(()=>parse({core:{text:'evidence proves',zh:'证据证明'}}),/主干/);
 assert.throws(()=>parse({parts:r.parts.slice(0,3)}),/对不上/,'a dropped clause is what the learner needed');
 assert.throws(()=>parse({parts:[r.parts[1],r.parts[0],...r.parts.slice(2)]}),/对不上/,'order');
 assert.throws(()=>parse({parts:[...r.parts.slice(0,3),{...r.parts[3],text:'that technology by itself is not enough'}]}),/对不上/,'reworded');
 assert.throws(()=>parse({parts:[...r.parts.slice(0,3),{...r.parts[3],zh:'not enough'}]}),/拆完整/,'explained in English');
 assert.throws(()=>parse({whole:''}),/整句/);
 assert.equal(parseSentenceBreakdown(JSON.stringify({core:{text:"It's the word",zh:'是这个词'},parts:[{text:'It\u2019s the word',role:'主干',zh:'是这个词'},{text:'that matters.',role:'强调哪个词',zh:'要紧的'}],whole:'要紧的是这个词。'}),'It\u2019s the word that matters.').parts.length,2,'curly quotes');
});
