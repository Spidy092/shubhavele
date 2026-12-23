import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {reconcileCaptureReceipts as reconcile} from '../receipt-reconciliation.mjs';

const scope={workspace:'ws_a',project:'pr_a',event:'ev_a'};
const source=(device,id,functionId='reception')=>({...scope,device,function:functionId,source:id,fileName:'IMG_0001.JPG'});
const object=(id,fixture,objectVersion='accepted-v1')=>({
 ...scope,kind:'immutable-original',objectId:id,objectVersion,
 sha:createHash('sha256').update(fixture).digest('hex'),byteSize:Buffer.byteLength(fixture),
});
const verified=(item,proof)=>({...item,objectId:proof.objectId,objectVersion:proof.objectVersion,
 sha:proof.sha,byteSize:proof.byteSize,status:'verified'});

test('LP-12: same filenames are distinct originals and repeat notifications do not change accounting',()=>{
 const a=source('camera-a','frame-1'), b=source('camera-b','frame-1');
 const x=object('accepted-a','fixture-a'), y=object('accepted-b','fixture-b');
 const normal={scope,manifest:[a,b],receipts:[verified(a,x),verified(b,y)],inventory:[x,y]};
 const report=reconcile(normal);
 assert.equal(report.expectedSourceCount,2);
 assert.deepEqual(report.counts,{verified:2,rejected:0,excluded:0,unresolved:0});
 assert.equal(report.verifiedOriginals.length,2);
 assert.deepEqual(reconcile({...normal,receipts:[...normal.receipts,verified(a,x)].reverse(),
   manifest:[...normal.manifest].reverse(),inventory:[y,x,x]}),report);
});

test('LP-13: two sources of exact bytes share one original; a separately verified edit stays distinct',()=>{
 const a=source('laptop','original'), b=source('gateway','original'), e=source('laptop','edit');
 const x=object('laptop-accepted','original fixture'), y=object('gateway-accepted','original fixture');
 const edit=object('edited-accepted','changed fixture');
 const report=reconcile({scope,manifest:[a,b,e], receipts:[verified(a,x),verified(b,y),verified(e,edit)],
   inventory:[x,y,edit]});
 assert.equal(report.counts.verified,3);
 assert.equal(report.verifiedOriginals.length,2);
 assert.deepEqual(new Set(report.verifiedOriginals.map(x=>x.sha)),new Set([x.sha,edit.sha]));
});

test('LP-09/11/23: pending, missing sources and unmatched immutable objects remain distinct exceptions',()=>{
 const a=source('camera-a','one'), b=source('camera-a','two');
 const unmapped=object('different-receipt','unknown source fixture');
 const report=reconcile({scope,manifest:[a,b],receipts:[{...a,status:'pending'}],inventory:[unmapped]});
 assert.equal(report.expectedSourceCount,2);
 assert.equal(report.counts.unresolved,2);
 assert.deepEqual(report.missing.map(row=>row.source),['two']);
 assert.equal(report.classifications.find(row=>row.source==='one').reason,'awaiting-cloud-confirmation');
 assert.deepEqual(report.unmatchedObjects.map(row=>row.objectId),[unmapped.objectId]);
});

test('LP-18: a different observed object version, checksum, or byte count cannot satisfy a receipt',()=>{
 const a=source('camera-a','one'), accepted=object('asset-a','pinned-original');
 for(const inventory of [
   [object('asset-a','replacement','staged-v2')],
   [object('asset-a','different bytes')],
   [{...accepted,byteSize:accepted.byteSize+1}],
   [accepted,object('asset-a','different bytes')],
 ]){
  const report=reconcile({scope,manifest:[a],receipts:[verified(a,accepted)],inventory});
  assert.equal(report.counts.verified,0);
  assert.equal(report.classifications[0].reason,'immutable-object-not-confirmed');
 }
 const later=object('asset-a','other verified object version','other-version-v3');
 const report=reconcile({scope,manifest:[a],receipts:[verified(a,accepted)],inventory:[accepted,later]});
 assert.equal(report.counts.verified,1);
 assert.deepEqual(report.unmatchedObjects.map(x=>x.objectVersion),['other-version-v3']);
});

test('LP-25/58: verified, rejected, excluded and unresolved sources each occupy exactly one bucket',()=>{
 const a=source('camera-a','one'), rejected=source('camera-a','two'),
  excluded=source('camera-a','three'), missing=source('camera-a','four');
 const accepted=object('asset-a','verified fixture'), derivative={...accepted,kind:'derivative',objectId:'thumb'};
 const report=reconcile({scope,manifest:[a,rejected,excluded,missing],receipts:[
   {...rejected,status:'rejected',reason:'synthetic-invalid-image'},
   {...excluded,status:'excluded',reason:'studio-recorded-sidecar'},verified(a,accepted),
 ],inventory:[accepted,derivative]});
 assert.deepEqual(report.counts,{verified:1,rejected:1,excluded:1,unresolved:1});
 assert.equal(Object.values(report.counts).reduce((a,b)=>a+b,0),report.expectedSourceCount);
 assert.equal(report.unmatchedObjects.length,0);
 assert.equal(report.missing[0].source,'four');
 assert.ok(!Object.hasOwn(report,'handoverApproved'));
});

test('LP-58: unknown source population has no denominator or completeness percentage',()=>{
 const a=source('camera-a','one'), accepted=object('asset-a','only observed bytes');
 const r=reconcile({scope,manifest:null,receipts:[verified(a,accepted)],inventory:[accepted]});
 assert.equal(r.expectedSourceCount,null);
 assert.equal(r.counts.verified,1);
 assert.ok(!Object.hasOwn(r,'completenessPercentage'));
 assert.throws(()=>reconcile({scope,receipts:[],inventory:[]}),{code:'MANIFEST_KNOWN_OR_UNKNOWN_REQUIRED'});
});

test('LP-01/02/03/15: mixed event scope fails; a wrong function never fills an expected source',()=>{
 const a=source('camera-a','one'), otherFunction={...a,function:'ceremony-other'};
 const x=object('different-function','fixture bytes');
 for(const field of ['workspace','project','event']) {
  assert.throws(()=>reconcile({scope,manifest:[a],receipts:[{...verified(a,x),[field]:'wrong'}],inventory:[x]}),
    {code:'CAPTURE_EVIDENCE_SCOPE_MISMATCH'});
 }
 const report=reconcile({scope,manifest:[a],receipts:[verified(otherFunction,x)],inventory:[x]});
 assert.equal(report.counts.verified,0);
 assert.deepEqual(report.unexpectedSources.map(r=>r.function),['ceremony-other']);
 assert.deepEqual(report.missing.map(r=>r.function),['reception']);
 assert.equal(report.unmatchedObjects.length,1);
});

test('LP-22/24: contradictory current receipts are not resolved by arrival order',()=>{
 const a=source('camera-a','one'), x=object('asset-a','fixture bytes');
 const receipts=[verified(a,x),{...a,status:'rejected',reason:'conflicting-evidence'}];
 const r=reconcile({scope,manifest:[a],receipts,inventory:[x]});
 assert.equal(r.classifications[0].reason,'conflicting-receipts');
 assert.equal(r.counts.verified,0);
 assert.deepEqual(reconcile({scope,manifest:[a],receipts:[...receipts].reverse(),inventory:[x]}),r);
});

test('LP-01/02/18: even matching bytes and object version from a different scope cannot confirm a local receipt',()=>{
 const item=source('camera-a','frame-42'), saved=object('original-42','same fixture bytes');
 const local={scope,manifest:[item],receipts:[verified(item,saved)]};
 const correct=reconcile({...local,inventory:[saved]});
 assert.equal(correct.counts.verified,1);
 // The same object ID, version, byte count, and checksum can appear in a
 // separate event inventory. Never credit this source or silently drop a
 // mixed-inventory row merely because the correct row also exists.
 for(const field of ['workspace','project','event']){
  const other={...saved,[field]:'other-synthetic-scope'};
  for(const inventory of [[other],[saved,other],[other,saved]]){
   assert.throws(()=>reconcile({...local,inventory}),{code:'CAPTURE_EVIDENCE_SCOPE_MISMATCH'});
  }
 }
 assert.deepEqual(reconcile({...local,inventory:[saved]}),correct);
});
