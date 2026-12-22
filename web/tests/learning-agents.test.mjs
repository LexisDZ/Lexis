import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import ts from 'typescript';
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/agent-learning-contracts.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports});
const {parseQueuePlan,parseGeneratedReading,parseReadingExplanation}=module.exports;
const queue={items:[{card:{word:'review'},task_type:'meaning_to_form',status:'review'},{card:{word:'ticket'},task_type:'meaning_to_form',status:'new'}]};
test('planner covers exact activities, preserves due priority and rejects invented or duplicated targets',()=>{
 const row=id=>({id,reason:'Retrieval before related new words',connection:'A different context'});
 const valid={summary:'先复习，再迁移',order:[row('review:meaning_to_form'),row('ticket:meaning_to_form')]};
 assert.equal(parseQueuePlan(JSON.stringify(valid),queue).order.length,2);
 for(const order of [[valid.order[1],valid.order[0]],[valid.order[0],valid.order[0]],[row('invented'),valid.order[1]],[]])assert.throws(()=>parseQueuePlan(JSON.stringify({...valid,order}),queue));
});
test('planner chooses which new words to meet, but cannot drop reviews or change how many',()=>{
 const item=(word,status,task_type='meaning_to_form')=>({card:{word},task_type,status});
 const round={items:[item('review','review'),item('old','new','form_to_meaning'),item('ticket','new')],new_candidates:[item('luggage','new'),item('visa','new')]};
 const plan=(...ids)=>JSON.stringify({summary:'按用途选新词',order:ids.map(id=>({id,reason:'更常用',connection:'机场场景'}))});
 const review='review:meaning_to_form',other='old:form_to_meaning';
 assert.equal(parseQueuePlan(plan(review,other,'visa:meaning_to_form'),round).order[2].id,'visa:meaning_to_form');
 assert.equal(parseQueuePlan(plan(review,'luggage:meaning_to_form',other),round).order.length,3);
 for(const ids of [[review,'ticket:meaning_to_form','visa:meaning_to_form'],[review,other],[review,other,'ticket:meaning_to_form','visa:meaning_to_form'],['visa:meaning_to_form',review,other],[review,other,'invented:meaning_to_form']])assert.throws(()=>parseQueuePlan(plan(...ids),round));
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
