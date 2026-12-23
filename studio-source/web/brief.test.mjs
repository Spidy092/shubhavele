import {test} from 'node:test';import assert from 'node:assert/strict';import {recordBrief,decideBrief,makeContext} from './store.js';
const base={id:'p1',partnerOne:'A',partnerTwo:'B',date:'2030-03-01',venue:'Old hall',clientId:'c',stage:'Planning'};
test('record against original suggestions leaves current values intact; decisions only touch chosen fields',()=>{
 const current={...base,venue:'Designer hall'},p=recordBrief(current,base,{venue:'Garden',date:'2030-04-03',partnerOne:'',clientId:'not allowed'});
 assert.equal(p.clientId,'c');assert.equal(p.venue,'Designer hall');assert.equal(p.date,base.date);
 const r=p.briefRevisions[0];assert.equal(r.source,'local-staff-transcription');assert.deepEqual(r.fields.map(f=>[f.key,f.baseline]),[['date',base.date],['venue','Old hall']]);
 const next=decideBrief(p,p,r.id,{date:'use',venue:'later'});assert.equal(next.date,'2030-04-03');assert.equal(next.venue,'Designer hall');
 const done=decideBrief(next,next,r.id,{venue:'keep'});assert.deepEqual(done.briefRevisions[0].fields.map(f=>f.decision.action),['use','keep']);assert.equal(done.date,'2030-04-03');assert.equal(done.venue,'Designer hall');assert.deepEqual(r.fields.map(f=>f.decision),[undefined,undefined]);
 assert.equal(recordBrief(done,done,{venue:'Temple'}).briefRevisions.length,2);assert.equal(Object.hasOwn(makeContext(done,()=>{}).project,'briefRevisions'),false);
});
test('reject blank, invalid, wrong project, duplicate open revision and stale field/multi-field conflicts atomically',()=>{
 for(const vals of [{},{venue:''},{date:'2030-02-30'},{venue:'A'.repeat(181)},{partnerOne:{}}])assert.throws(()=>recordBrief(base,base,vals));
 assert.throws(()=>recordBrief(base,{...base,id:'p2'},{venue:'x'}));const p=recordBrief(base,base,{venue:'Garden',partnerOne:'C'}),id=p.briefRevisions[0].id;
 assert.throws(()=>recordBrief(p,p,{venue:'Another'}),/open brief/);assert.throws(()=>decideBrief({...p,venue:'changed'},p,id,{partnerOne:'use',venue:'use'}),/Nothing was applied/);
 assert.equal(p.partnerOne,'A');assert.throws(()=>decideBrief(p,p,'wrong',{venue:'use'}),/not in this project/);
 assert.throws(()=>decideBrief(p,p,id,{venue:'later'}),/at least one/);assert.throws(()=>decideBrief(p,{...p,id:'other'},id,{venue:'use'}));
});
