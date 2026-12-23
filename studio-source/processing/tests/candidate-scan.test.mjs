import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectSyntheticCandidates as scan } from '../candidate-scan.mjs';
import { evaluateSyntheticQueries as score } from '../accuracy-evidence.mjs';
import { guestDiscoveryStatus as guest } from '../discovery-status.mjs';
import { openFixtureLedger } from './fixtures/durable-ledger.mjs';
const scope={workspace:'fixture-w',project:'fixture-p',event:'fixture-e'};
const stamp={scope,mode:'local',generation:0,profile:'fixture-profile',subject:'fixture-test-adult',
  consentRevision:'fixture-c1',notice:'fixture-notice',indexRevision:'fixture-snap-a',purpose:'event-private-discovery',permittedAdult:true,syntheticOnly:true};
const ids=Array.from({length:153},(_,i)=>'fixture-photo-'+i);
const mk=(i,n,next=null,s=stamp)=>({stamp:s,rows:ids.slice(i,i+n).map((asset,j)=>({asset,candidate:i+j<127})),next});
const opts={enabled:true,manifest:{stamp,assetIds:ids},readGate:()=>stamp,readPage:cursor=>cursor?mk(100,53):mk(0,100,'fixture-tail')};
const first=()=>mk(0,100,'fixture-tail');
const held=(r,reason)=>assert.deepEqual(r,{state:'manual-only',reason});

test('DEV-21: exact scoped 153-row census includes all 127 private candidates; SQLite fixture receives IDs not images',async t=>{
  const result=await scan(opts);
  assert.deepEqual(result.candidateIds,ids.slice(0,127)); assert.equal(result.examined,153);
  const db=openFixtureLedger(':memory:');t.after(()=>db.close());
  db.initialize(scope,'local',stamp.profile);
  const job={scope,sourceVersion:'fixture-snap-a',operation:'fixture-synthetic-scan',profile:stamp.profile};
  assert.equal(db.enqueue(job,stamp),'queued');
  const {attempt}=db.claim(job,stamp,0,10);
  assert.equal(db.complete(job,result.stamp,attempt,result.candidateIds,1),'recorded');
  assert.deepEqual(db.currentReceipt(job).assetIds,ids.slice(0,127));
  assert.ok(!JSON.stringify(guest(result)).includes('fixture-'));
});
test('DEV-21: truncation, overlapping assets and out-of-manifest assets fail closed, not a no-match',async()=>{
  for(const [page,reason] of [[mk(0,100),'incomplete-coverage'],[{...mk(0,153),rows:[...mk(0,153).rows,mk(0,1).rows[0]]},'invalid-coverage'],
      [{...mk(0,153),rows:[{asset:'fixture-foreign',candidate:true}]},'invalid-coverage']]){
    const r=await scan({...opts,readPage:()=>page});held(r,reason);
    assert.equal(guest(r).title,'Your photo search is not complete');
  }
});
test('terminal cursor is explicit; a repeated cursor or zero-progress page cannot loop',async()=>{
  for(const page of [mk(100,1,'fixture-tail'),mk(100,0,'fixture-new')]) {
    let calls=0;held(await scan({...opts,readPage:c=>{calls++;return c?page:first()}}),'invalid-pagination');assert.equal(calls,2);
  }
  const p=mk(0,153);delete p.next;held(await scan({...opts,readPage:()=>p}),'invalid-page');
});
test('new event photos invalidate an in-flight scan and appear only on explicit fresh snapshot',async()=>{
  const next={...stamp,indexRevision:'fixture-snap-b'};let live=stamp;
  held(await scan({...opts,readGate:()=>live,readPage:c=>{if(c)live=next;return c?mk(100,53):first()}}),'consent-or-route-changed');
  const extra={asset:'fixture-late-photo',candidate:true}, page=mk(0,153,null,next);page.rows.push(extra);
  const res=await scan({...opts,manifest:{stamp:next,assetIds:[...ids,extra.asset]},readGate:()=>next,readPage:()=>page});
  assert.ok(res.candidateIds.includes(extra.asset));assert.equal(res.examined,154);
});
test('consent withdrawal, subject switch, expiration, generation switch and offline service erase partial work',async()=>{
  for(const after of [{...stamp,permittedAdult:false},{...stamp,consentRevision:'fixture-c2'},{...stamp,subject:'fixture-other'},
      {...stamp,generation:1},{...stamp,mode:'disabled'},null]){
    let live=stamp;
    held(await scan({...opts,readGate:()=>live,readPage:c=>{if(c)live=after;return c?mk(100,53):first()}}),'consent-or-route-changed');
  }
  let calls=0;const r=await scan({...opts,readPage:()=>{if(calls++)throw Error('private failure');return first()}});
  held(r,'processor-unavailable');assert.match(guest(r).detail,/not a no-match/);
});
test('disabled, child/unapproved, real profile and unauthorized scope never open search; foreign or raw page yields no IDs',async()=>{
  let calls=0;const io={readGate:()=>{calls++;return stamp},readPage:()=>{calls++;throw Error()}};
  held(await scan({...opts,...io,enabled:undefined}),'disabled');assert.equal(calls,0);
  for(const s of [{...stamp,permittedAdult:false},{...stamp,syntheticOnly:false},{...stamp,realPhotoBytes:[1]},
    {...stamp,mode:'unapproved'},{...stamp,subject:'someone@example.com'}])
    held(await scan({...opts,...io,manifest:{stamp:s,assetIds:ids}}),'unknown-manifest');
  assert.equal(calls,0);
  const foreign={...stamp,scope:{...scope,event:'fixture-other'}};let pages=0;
  held(await scan({...opts,readGate:()=>foreign,readPage:()=>{pages++}}),'consent-or-route-changed');assert.equal(pages,0);
  held(await scan({...opts,readPage:()=>mk(0,153,null,foreign)}),'invalid-page');
  const bad=mk(0,153);bad.rows[0].embedding=[0,0];held(await scan({...opts,readPage:()=>bad}),'invalid-coverage');
});
test('known empty manifest is a scoped no-match; missing denominator is held; manual view never echoes ID',async()=>{
  const r=await scan({...opts,manifest:{stamp,assetIds:[]},readPage:()=>mk(0,0)});
  assert.equal(r.examined,0);assert.deepEqual(r.candidateIds,[]);assert.match(guest(r).detail,/More event photos may arrive/);
  held(await scan({...opts,manifest:{stamp}}),'unknown-manifest');
  assert.equal(guest({state:'manual-only',reason:'disabled'}).manual,'Ask the studio for my photos');
});
const row=(name,truth,candidates,permitted,released,cohort='fixture-difficult')=>({query:'fixture-'+name,cohort,state:'candidate-review-only',expected:truth,candidates,permitted,released});
test('LIVE-09/DEV-24: independent truth, misses, false candidates and unauthorized releases are not conflated',()=>{
  const [a,b,c]=ids;
  const r=score([row('group',[a,b],[a,c],[a],[a]),row('absent',[],[c],[],[],'fixture-absent'),
    row('night',[b],[],[b],[]),row('review',[a],[a],[],[a])]);
  assert.deepEqual(r.overall.precision,{numerator:2,denominator:4,value:.5});
  assert.deepEqual(r.overall.recall,{numerator:2,denominator:4,value:.5});
  assert.equal(r.overall.incorrectCandidates,2);assert.equal(r.overall.unauthorizedReleases,1);
  assert.equal(r.cohorts['fixture-absent'].absentWithCandidates,1);assert.equal(r.status,'hold-unauthorized-release');
});
test('unavailable != no-match; a release while held still trips a hold; zero denominator remains undefined',()=>{
  const base={query:'fixture-q',cohort:'fixture-night',state:'manual-only',expected:[],permitted:[],released:[]};
  const clean=score([base]);assert.equal(clean.notEvaluated,1);assert.equal(clean.overall.noMatch,0);assert.equal(clean.overall.recall.value,null);
  assert.equal(score([{...base,released:[ids[0]]}]).status,'hold-unauthorized-release');
  assert.equal(score([]).status,'not-production-qualified');
  assert.throws(()=>score([base,base]));assert.throws(()=>score([row('bad',[ids[0]],[],[ids[1]],[])]));
});
