import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {test} from 'node:test';
import {collectSyntheticCandidates as scan} from '../candidate-scan.mjs';
import {openSyntheticReviewStore} from '../synthetic-review-store.mjs';
const base={scope:{workspace:'fixture-w',project:'fixture-p',event:'fixture-e'},mode:'local',generation:0,profile:'fixture-p1',
  subject:'fixture-a',notice:'fixture-notice',consentRevision:'fixture-c1',indexRevision:'fixture-s1',
  purpose:'event-private-discovery',permittedAdult:true,syntheticOnly:true};
const manifest=(stamp=base,assetIds=['fixture-photo-1','fixture-photo-2'])=>({stamp,assetIds});
const collect=(db,m=manifest())=>scan({enabled:true,manifest:m,readGate:()=>db.readCurrent(m.stamp)?.stamp,
  readPage:()=>({stamp:m.stamp,rows:m.assetIds.map((asset,i)=>({asset,candidate:i===0})),next:null})});
async function openPair(t) {
  const dir=await mkdtemp(join(tmpdir(),'private-review-store-'));const path=join(dir,'fixture.sqlite');
  const read=openSyntheticReviewStore(path),write=openSyntheticReviewStore(path);
  t.after(async()=>{read.close();write.close();await rm(dir,{recursive:true,force:true})});
  return [read,write];
}
test('independent writer withdrawing after scan completion prevents candidate storage; manual remains available',async t=>{
  const [a,b]=await openPair(t);assert.equal(a.putManifest(null,manifest()),'current');
  const r=await collect(a);assert.equal(r.candidateIds.length,1);assert.equal(b.withdraw(base),'erased');
  assert.equal(a.commitCandidates(r),'stale-or-withdrawn');assert.equal(a.readCurrent(base),undefined);
  assert.equal(a.readPrivateCandidates(base),undefined);assert.equal(a.putManifest(null,manifest()),'stale-or-withdrawn');
});
test('committed candidates erased on withdrawal; late completion cannot restore; other guest/event unaffected',async t=>{
  const [a,b]=await openPair(t);const other={...base,subject:'fixture-b',scope:{...base.scope,event:'fixture-other'}};
  for(const s of [base,other]){assert.equal(a.putManifest(null,manifest(s)),'current');assert.equal(a.commitCandidates(await collect(a,manifest(s))),'recorded-for-review')}
  assert.equal(b.withdraw(base),'erased');assert.equal(a.readPrivateCandidates(base),undefined);
  assert.deepEqual(b.readPrivateCandidates(other),['fixture-photo-1']);assert.equal(a.readCurrent(base),undefined);
});
test('new immutable revision clears earlier answers, fences late writes, forbids ABA and permits explicit refresh',async t=>{
  const [a,b]=await openPair(t);const v2={...base,indexRevision:'fixture-s2'},m2=manifest(v2,['fixture-photo-3']);
  a.putManifest(null,manifest());const old=await collect(a);a.commitCandidates(old);
  assert.equal(b.putManifest(base,m2),'current');assert.equal(a.readPrivateCandidates(base),undefined);
  assert.equal(a.commitCandidates(old),'stale-or-withdrawn');assert.equal(b.putManifest(v2,manifest()),'revision-reused');
  const next=await collect(a,m2);assert.equal(a.commitCandidates(next),'recorded-for-review');assert.equal(b.commitCandidates(next),'replayed');
  assert.deepEqual(b.readPrivateCandidates(v2),['fixture-photo-3']);assert.equal(b.commitCandidates({...next,candidateIds:[]}),'conflicting-result');
});
test('reject incomplete/forged list and blocked/raw manifests without creating or overwriting storage',async t=>{
  const [a]=await openPair(t);assert.equal(a.putManifest(null,manifest({...base,permittedAdult:false})),'invalid-manifest');
  assert.equal(a.putManifest(null,manifest()),'current');const result=await collect(a);
  for(const v of [{...result,examined:0},{...result,candidateIds:['fixture-foreign']}]) assert.equal(a.commitCandidates(v),'invalid-coverage');
  assert.equal(a.commitCandidates({...result,stamp:{...base,scope:{...base.scope,workspace:'fixture-foreign'}}}),'stale-or-withdrawn');
  assert.equal(a.readPrivateCandidates(base),undefined);
});

const session='fixture-browser-a', policy={validFor:5,window:20,max:2};
test('LIVE-10: QR forwarding or wrong guest/session does not consume another guest request, one-use across independent connections',async t=>{
  const [a,b]=await openPair(t);a.putManifest(null,manifest());const other={...base,subject:'fixture-b'};a.putManifest(null,manifest(other));
  const nonce=a.issueProbe(base,session,5,policy);
  assert.equal(b.consumeProbe(other,session,nonce,6,'fixture-observed-fresh'),'manual-review');
  assert.equal(b.consumeProbe(base,'fixture-browser-b',nonce,6,'fixture-observed-fresh'),'manual-review');
  assert.equal(a.consumeProbe(base,session,nonce,6,'fixture-observed-fresh'),'candidate-evaluation-only');
  assert.equal(b.consumeProbe(base,session,nonce,6,'fixture-observed-fresh'),'manual-review');
  assert.equal(a.readPrivateCandidates(base),undefined);
});
test('untrusted image source (screenshot / second-hand) is held and burns its own request; repeat budget is scoped, explicit and persistent',async t=>{
  const [a,b]=await openPair(t);a.putManifest(null,manifest());
  for (const src of ['fixture-screenshot','fixture-second-hand']) {
    const nonce=a.issueProbe(base,session,7,policy);
    assert.ok(nonce);assert.equal(b.consumeProbe(base,session,nonce,7,src),'manual-review');
    assert.equal(b.consumeProbe(base,session,nonce,7,'fixture-observed-fresh'),'manual-review');
  }
  assert.equal(b.issueProbe(base,'fixture-reopened-browser',8,policy),undefined);
  assert.equal(b.issueProbe(base,session,30,{...policy,max:300}),undefined);
  assert.equal(b.issueProbe(base,session,6,policy),undefined);
  assert.ok(b.issueProbe(base,session,27,policy));
});
test('expiry, stale index or withdrawn consent stops even a previously issued request',async t=>{
  const [a,b]=await openPair(t);a.putManifest(null,manifest());
  const old=a.issueProbe(base,session,10,policy); assert.equal(b.consumeProbe(base,session,old,15,'fixture-observed-fresh'),'manual-review');
  const otp=a.issueProbe(base,session,16,policy),next={...base,indexRevision:'fixture-s2'};
  a.putManifest(base,manifest(next)); assert.equal(b.consumeProbe(base,session,otp,17,'fixture-observed-fresh'),'manual-review');
  assert.equal(b.consumeProbe(next,session,otp,17,'fixture-observed-fresh'),'manual-review');
  const prior=b.issueProbe(next,session,31,policy); assert.ok(prior);a.withdraw(next);
  assert.equal(b.consumeProbe(next,session,prior,32,'fixture-observed-fresh'),'manual-review');
  assert.equal(a.issueProbe(next,session,33,policy),undefined);
});
