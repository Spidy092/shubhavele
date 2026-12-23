import assert from 'node:assert/strict';
import {test} from 'node:test';
import {examineCandidateFence as fence,examineIndependentReadiness as ready} from '../processor-evidence.mjs';

const scope={workspace:'studio_a',project:'project_a',event:'event_a'};
const wanted=['fixture-asset-a','fixture-asset-b'];
const committed=(mode,generation,profile='fixture-profile-one')=>({
 scope:{...scope},mode,generation,profile,indexRevision:'index-'+generation,
 challenge:{id:'fresh-synthetic-query-'+generation,expectedAssetIds:[...wanted]},
});
const evidence=(route,overrides={})=>({
 scope:{...route.scope},mode:route.mode,generation:route.generation,profile:route.profile,
 indexRevision:route.indexRevision,...overrides,
});
const observed=route=>evidence(route,{status:'observed-visible'});
const probe=route=>evidence(route,{
 status:'completed',fresh:true,independent:true,challengeId:route.challenge.id,assetIds:[...wanted].reverse(),
});

test('LP-29: committed local → hybrid → cloud → local generations fence in-flight completions and duplicates',()=>{
 const route=[committed('local',1),committed('hybrid',2),committed('cloud',3),committed('local',4)];
 for(const [i,active] of route.entries()){
  assert.equal(fence(active,evidence(active)),'eligible-for-current-generation-check');
  for(const older of route.slice(0,i)) {
   assert.equal(fence(active,evidence(older)),'stale-generation');
   assert.equal(fence(active,evidence(older)),'stale-generation');
  }
 }
 assert.equal(fence(route[1],evidence(route[2])),'stale-generation','future request cannot become current');
 assert.equal(fence(route[3],evidence(route[3],{mode:'cloud'})),'inactive-mode');
});

test('LP-26/34: submitted or invisible index never produces a verified answer, even with an empty result',()=>{
 const r=committed('hybrid',2);
 assert.equal(ready(r,{visible:evidence(r,{status:'mutation-submitted'}),probe:probe(r)}),'pending-visibility');
 assert.equal(ready(r,{probe:{...probe(r),assetIds:[]}}),'pending-visibility');
 assert.equal(ready(r,{visible:{...observed(r),indexRevision:'old-index'},probe:probe(r)}),'pending-visibility');
 assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),assetIds:[]}}),'pending-independent-probe');
});

test('LP-27/28: exact-generation, visible and fresh independent fixture reads return the known opaque set',()=>{
 for(const [mode,generation] of [['hybrid',2],['cloud',3]]){
  const r=committed(mode,generation);
  assert.equal(ready(r,{visible:observed(r),probe:probe(r)}),'current-independent-probe-verified');
  assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),independent:false}}),'pending-independent-probe');
  assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),fresh:false}}),'pending-independent-probe');
  assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),assetIds:['fixture-asset-a','foreign-asset']}}),'pending-independent-probe');
 }
 const local=committed('local',1);
 assert.equal(ready(local,{visible:observed(local),probe:probe(local)}),'local-only');
});

test('LP-29: old probe, old visibility or same-mode wrong revision cannot certify the cutover',()=>{
 const old=committed('hybrid',2), active=committed('cloud',3);
 assert.equal(ready(active,{visible:observed(old),probe:probe(active)}),'pending-visibility');
 assert.equal(ready(active,{visible:observed(active),probe:probe(old)}),'pending-independent-probe');
 assert.equal(ready(active,{visible:observed(active),probe:{...probe(active),indexRevision:old.indexRevision}}),'pending-independent-probe');
 assert.equal(ready(active,{visible:observed(active),probe:{...probe(active),challengeId:old.challenge.id}}),'pending-independent-probe');
});

test('LP-31: AI off blocks pending evidence and fresh search readiness immediately',()=>{
 const old=committed('cloud',3);
 const disabled={scope,mode:'disabled',generation:4};
 assert.equal(fence(disabled,evidence(old)),'disabled');
 assert.equal(ready(disabled,{visible:observed(old),probe:probe(old)}),'disabled');
 assert.equal(ready(disabled),'disabled');
 const resumed=committed('hybrid',5);
 assert.equal(fence(resumed,evidence(old)),'stale-generation');
 assert.equal(ready(resumed,{visible:observed(resumed),probe:probe(old)}),'pending-independent-probe');
});

test('LP-32: visibility or result from another compatibility profile cannot validate the current index',()=>{
 const r=committed('cloud',3);
 const wrong=evidence(r,{profile:'fixture-incompatible-preprocessing'});
 assert.equal(fence(r,wrong),'incompatible-profile');
 assert.equal(ready(r,{visible:{...observed(r),profile:wrong.profile},probe:probe(r)}),'pending-visibility');
 assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),profile:wrong.profile}}),'pending-independent-probe');
});

test('same generation never establishes scope: workspace, project and event stay independently bound',()=>{
 const r=committed('cloud',3);
 for(const field of ['workspace','project','event']){
  const wrongScope={...scope,[field]:'fixture-other-scope'};
  assert.equal(fence(r,evidence(r,{scope:wrongScope})),'wrong-scope');
  assert.equal(ready(r,{visible:{...observed(r),scope:wrongScope},probe:probe(r)}),'pending-visibility');
  assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),scope:wrongScope}}),'pending-independent-probe');
 }
 assert.equal(fence({...r,generation:-1},evidence(r)),'invalid-route');
});

test('LP-30: a requested unavailable local route is not a committed cutover or implicit fallback',()=>{
 const activeCloud=committed('cloud',3);
 const requestedLocal=committed('local',4);
 assert.equal(fence(activeCloud,evidence(requestedLocal)),'stale-generation');
 assert.equal(ready(activeCloud,{visible:observed(activeCloud),probe:probe(requestedLocal)}),'pending-independent-probe');
 assert.equal(ready(activeCloud,{visible:observed(activeCloud),probe:probe(activeCloud)}),'current-independent-probe-verified');
});

test('incomplete fixture metadata with sparse expected IDs cannot certify an answer',()=>{
 const r=committed('cloud',3);
 r.challenge.expectedAssetIds=Array(1);
 assert.equal(ready(r,{visible:observed(r),probe:{...probe(r),assetIds:['unexpected-asset']}}),'pending-independent-probe');
});
