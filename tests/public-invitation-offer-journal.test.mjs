import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicOfferJournal as create,reducePublicOfferPublication as reduce,currentPublicOfferPointer as pointer,readCurrentPublicOffer as read} from '../tools/rehearsal/public-invitation-offer-journal.mjs';
import {projectPublicInvitationOffer as project} from '../tools/rehearsal/public-invitation-offer-projection.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';

// Synthetic numbers independent of any actual offer, and deterministic local IDs.
const id='fixture-invitation';
const operation=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const terms=()=>({currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,
 hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
const publish=(expectedVersion,n,overrides={})=>({action:'publish',expectedVersion,operationId:operation(n),terms:{...terms(),...overrides}});
const withdraw=(expectedVersion,n)=>({action:'withdraw',expectedVersion,operationId:operation(n)});
const unavailable={state:'unavailable'};
function denied(j,c,error){
 const result=reduce(j,c);assert.equal(result.ok,false);assert.equal(result.error,error);assert.equal(result.journal,j);assert.ok(Object.isFrozen(result));
}
test('explicit publish builds a separate immutable current public snapshot, not a draft or checkout operation',()=>{
 const original=create(id);assert.ok(Object.isFrozen(original));assert.ok(Object.isFrozen(original.entries));
 assert.deepEqual(read(original),unavailable);assert.equal(pointer(original),null);
 const command=publish(0,1),result=reduce(original,command);
 assert.equal(result.ok,true);assert.deepEqual(result.receipt,{version:1,state:'published',replayed:false});
 assert.deepEqual(original.entries,[]);assert.notEqual(result.journal,original);
 const journal=result.journal,entry=journal.entries[0];
 for(const value of [result,result.receipt,journal,journal.entries,entry,entry.snapshot,pointer(journal),read(journal)])assert.ok(Object.isFrozen(value));
 assert.deepEqual(pointer(journal),{state:'published',offerId:id,version:1});
 const dto=read(journal);assert.deepEqual(dto,{state:'available',offerId:id,version:1,...terms()});
 assert.equal(format(dto.sellingAmountPaisa),'₹172.39');assert.equal(format(dto.referenceAmountPaisa),'₹286.13');
 assert.deepEqual(dto,project(entry.snapshot,pointer(journal)));
 assert.notEqual(entry.snapshot,command.terms);
 command.terms.sellingAmountPaisa=1;command.expectedVersion=2;
 assert.equal(read(journal).sellingAmountPaisa,17239);assert.equal(journal.entries.length,1);
 assert.throws(()=>{entry.snapshot.sellingAmountPaisa=1;},TypeError);assert.throws(()=>journal.entries.push(entry),TypeError);
 for(const k of ['operationId','fingerprint','privateRevision','actor','taxRateBasisPoints','checkoutEnabled'])assert.equal(Object.hasOwn(dto,k),false);
});
test('exact replay does not move pointer; collision and stale commands fail against current issued state',()=>{
 const first=publish(0,1),j1=reduce(create(id),first).journal;
 const replay=reduce(j1,first);assert.equal(replay.journal,j1);assert.deepEqual(replay.receipt,{version:1,state:'published',replayed:true});
 const reordered={terms:{...first.terms},operationId:first.operationId,expectedVersion:0,action:'publish'};
 assert.deepEqual(reduce(j1,reordered).receipt,replay.receipt);
 denied(j1,publish(0,1,{referenceAmountPaisa:30000}),'operation_conflict');
 denied(j1,publish(1,1),'operation_conflict');denied(j1,withdraw(1,1),'operation_conflict');
 denied(j1,publish(0,2),'version_conflict');
 const next=reduce(j1,publish(1,2,{sellingAmountPaisa:18347,referenceAmountPaisa:18347}));
 assert.equal(next.ok,true);const j2=next.journal;assert.equal(j2.entries[0],j1.entries[0]);assert.equal(j1.entries.length,1);
 assert.equal(read(j2).version,2);assert.equal(read(j2).referenceAmountPaisa,null);assert.equal(format(read(j2).sellingAmountPaisa),'₹183.47');assert.equal(format(read(j2).referenceAmountPaisa),null);
 assert.deepEqual(project(j1.entries[0].snapshot,pointer(j2)),unavailable);
 denied(j2,publish(1,2,{sellingAmountPaisa:18347,referenceAmountPaisa:null}),'operation_conflict');
 const oldReplay=reduce(j2,first);assert.equal(oldReplay.journal,j2);assert.equal(oldReplay.receipt.version,1);assert.equal(read(oldReplay.journal).version,2);
});
test('withdrawal increments version, retains history, never falls back, and requires explicit republish',()=>{
 const initial=create(id);denied(initial,withdraw(0,1),'not_published');
 const j1=reduce(initial,publish(0,2)).journal;
 const j2=reduce(j1,withdraw(1,3)).journal;assert.equal(j2.entries[1].snapshot,null);
 assert.deepEqual(pointer(j2),{state:'withdrawn',offerId:id,version:2});assert.deepEqual(read(j2),unavailable);
 assert.deepEqual(project(j1.entries[0].snapshot,pointer(j2)),unavailable);
 const replay=reduce(j2,withdraw(1,3));assert.equal(replay.journal,j2);assert.deepEqual(replay.receipt,{version:2,state:'withdrawn',replayed:true});
 denied(j2,withdraw(2,4),'not_published');denied(j2,publish(1,4),'version_conflict');
 const oldReplay=reduce(j2,publish(0,2));assert.equal(oldReplay.journal,j2);assert.deepEqual(read(oldReplay.journal),unavailable);
 const j3=reduce(j2,publish(2,5,{referenceAmountPaisa:null})).journal;
 assert.deepEqual(pointer(j3),{state:'published',offerId:id,version:3});assert.equal(read(j3).referenceAmountPaisa,null);
 assert.deepEqual(j3.entries.slice(0,2),j2.entries);assert.deepEqual(read(j2),unavailable);
 assert.deepEqual(project(j1.entries[0].snapshot,pointer(j3)),unavailable);
});
test('strict public scalar terms reject invalid, unapproved, private or malformed values before any append',()=>{
 const j=create(id);
 for(const patch of [{currency:'USD'},{sellingAmountPaisa:0},{sellingAmountPaisa:-1},{sellingAmountPaisa:1.1},{sellingAmountPaisa:Number.MAX_SAFE_INTEGER+1},
  {sellingAmountPaisa:'17239'},{referenceAmountPaisa:1},{referenceAmountPaisa:0},{referenceAmountPaisa:-1},{referenceAmountPaisa:'28613'},
  {referenceAmountPaisa:NaN},{hostingCalendarMonths:365},{hostingCalendarMonths:'12'},{hostingStartBasis:'payment-confirmation'},
  {advertisedTotalTaxInclusive:null},{advertisedTotalTaxInclusive:false},{advertisedTotalTaxInclusive:'true'},
  {privateRevision:1},{actorId:'fixture'},{taxRateBasisPoints:null},{taxAmountPaisa:0},{checkoutEnabled:false},{state:'private-draft'}])
  denied(j,publish(0,1,patch),'invalid_terms');
 const missing=publish(0,1);delete missing.terms.referenceAmountPaisa;denied(j,missing,'invalid_terms');
 const max=reduce(j,publish(0,1,{sellingAmountPaisa:Number.MAX_SAFE_INTEGER,referenceAmountPaisa:Number.MAX_SAFE_INTEGER}));
 assert.equal(max.ok,true);assert.equal(read(max.journal).sellingAmountPaisa,Number.MAX_SAFE_INTEGER);assert.equal(read(max.journal).referenceAmountPaisa,null);
 assert.equal(format(read(max.journal).sellingAmountPaisa),'₹9,00,71,99,25,47,409.91');
 assert.equal(j.entries.length,0);
});
test('exact command and issued journal shape rejects malformed, accessor, proxy and private authority data without execution',()=>{
 for(const bad of ['', 'A','a\n','a\u2028','a\u2029','../offer','é','x'.repeat(48),null])assert.equal(create(bad),null);
 const j=create(id),good=publish(0,1);
 for(const bad of [null,[],{...good,action:'save'},{...good,actor:'fixture'},{...good,privateRevision:1},{...good,approved:true},
  {...good,expectedVersion:-1},{...good,expectedVersion:'0'},{...good,expectedVersion:Number.MAX_SAFE_INTEGER},
  {...good,operationId:'x'},{...withdraw(0,1),terms:terms()}])denied(j,bad,'invalid_command');
 let invoked=0;const accessor={...good};Object.defineProperty(accessor,'action',{enumerable:true,get(){invoked++;return 'publish';}});
 denied(j,accessor,'invalid_command');
 const nested={...good,terms:terms()};Object.defineProperty(nested.terms,'referenceAmountPaisa',{enumerable:true,get(){invoked++;return 28613;}});
 denied(j,nested,'invalid_terms');
 const trap=()=>{invoked++;throw Error('unexpected');};const handler={get:trap,getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap};
 denied(j,new Proxy(good,handler),'invalid_command');denied(j,{...good,terms:new Proxy(terms(),handler)},'invalid_terms');
 const revoke=Proxy.revocable(good,handler);revoke.revoke();denied(j,revoke.proxy,'invalid_command');
 const forged={offerId:id,entries:[]};assert.equal(reduce(forged,good).journal,null);assert.equal(reduce(forged,good).error,'invalid_journal');
 assert.equal(pointer(forged),null);assert.deepEqual(read(forged),unavailable);
 assert.equal(reduce(new Proxy(j,handler),good).error,'invalid_journal');assert.equal(invoked,0);assert.equal(j.entries.length,0);
});
