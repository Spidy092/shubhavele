import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalEventOperations} from '../local-event-operations.mjs';
const W={workspace:'studio-a',project:'p',event:'e'},B={...W,workspace:'studio-b'},opA={},opB={},guest={};
const stageNames=['manifest','gateway','originals','processing','index','release'];
const capture={device:'cam1',function:'ring',source:'local-1',objectId:'origA',objectVersion:'v1',sha:'a'.repeat(64),byteSize:4};
const source=(other={})=>({...capture,status:'verified',stages:{processing:'complete',index:'visible',release:'released'},...other});
async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'offline-live-ops-')),file=join(dir,'ops.db'),probes=new Map(),rosters=new Map(),receipts=new Map(),deliveries=new Map(),grants=new Map([[opA,W],[opB,B]]);
 let stamp=1000,pol=true,hbReads=0;
 const config={file,maxDevices:5,maxSources:10,now:()=>stamp,authorize:(a,s)=>grants.get(a)?.workspace===s.workspace,
  readPolicy:s=>pol?{...s,rosterWithinMs:100,heartbeatWithinMs:10,evidenceWithinMs:100}:undefined,
  readRoster:s=>rosters.get(s.workspace),readHeartbeat:(s,x)=>{hbReads++;return probes.get(s.workspace+'/'+x.device);},
  readReceipts:s=>receipts.get(s.workspace),readDelivery:s=>deliveries.get(s.workspace)};
 const open=(overrides={})=>{const l=openLocalEventOperations({...config,...overrides});instances.push(l);return l;};const instances=[],l=open();
 t.after(async()=>{for(const x of instances)try{x.close();}catch{}await rm(dir,{recursive:true,force:true});});
 const roster=(s,rev,devices,ts=stamp)=>rosters.set(s.workspace,{...s,complete:true,revision:rev,observedAt:ts,devices:devices.map(x=>({...s,...x}))});
 const beats=(s,device,epoch,seq,ts,fn='ring')=>probes.set(s.workspace+'/'+device,{...s,device,function:fn,assignmentEpoch:epoch,sequence:seq,observedAt:ts});
 const evidence=(s,rows=[source()],opts={})=>{
  const r={...s,report:{kind:'private-last-observed-not-handover',guestReleaseAuthorized:false,expectedSourceCount:rows.length,
    counts:Object.fromEntries(['verified','unresolved','rejected','excluded'].map(v=>[v,rows.filter(x=>x.status===v).length])),
    stages:Object.fromEntries(stageNames.map(n=>[n,{revision:1,health:'available'}])),sources:rows,unexpectedSources:[],unmatchedOriginals:[]},
   stamps:Object.fromEntries(stageNames.map(n=>[n,{...s,stage:n,revision:1,observedAt:stamp}]))};Object.assign(r,opts);receipts.set(s.workspace,r);return r;
 };
 const delivered=(s,x)=>deliveries.set(s.workspace,{...s,complete:true,observedAt:stamp,rows:x.map(r=>({...s,...r}))});
 const defaultRoster=[{device:'cam1',function:'ring',assignmentEpoch:1}];
 const defaults=(s=W)=>{roster(s,1,defaultRoster);beats(s,'cam1',1,1,stamp);evidence(s);delivered(s,[{...source(),capturedAt:stamp-300,approvedDeliveryAt:stamp-100}]);};
 return {l,open,config,rosters,receipts,probes,grants,deliveries,roster,beats,evidence,delivered,defaults,defaultRoster,now:()=>stamp,tick:n=>stamp+=n,policy:v=>pol=v,hbReads:()=>hbReads};
}
test('current paired devices persist fresh heartbeats on reopen; unchanged observations age, do not claim offline and block handover after explicit window',async t=>{
 const f=await setup(t);f.defaults();const o=f.l;
 let result=o.report(opA,W);assert.equal(result.devices[0].state,'unobserved');
 assert.deepEqual(o.refreshDevice(opA,W,'cam1'),{device:'cam1',function:'ring',assignmentEpoch:1,state:'recent',lastObservedAt:1000,ageMs:0});
 assert.equal(o.report(opA,W).state,'evidence-ready-for-named-review');assert.equal(o.report(opA,W).handoverAccepted,false);
 const delta=o.report(opA,W).latency;assert.deepEqual(delta,{sampleCount:1,releasedSourceCount:1,minMs:200,maxMs:200,unmeasured:0});
 o.close();const q=f.open();f.tick(10);assert.equal(q.report(opA,W).devices[0].state,'recent');
 f.tick(1);assert.equal(q.report(opA,W).devices[0].state,'outside-observation-window');
 assert.equal(q.report(opA,W).state,'named-review-required');assert.equal(q.report(opA,W).guestReleaseAuthorized,false);
 f.beats(W,'cam1',1,2,f.now());q.refreshDevice(opA,W,'cam1');assert.equal(q.report(opA,W).state,'evidence-ready-for-named-review');
});
test('conflicting or stale sequence, future timestamp and outage are held with explicit unknown, without blocking the sibling device',async t=>{
 const f=await setup(t);f.defaults();f.roster(W,2,[...f.defaultRoster,{device:'cam2',function:'ring',assignmentEpoch:2}]);
 f.beats(W,'cam1',1,2,999);f.beats(W,'cam2',2,1,999);const q=f.l;
 q.refreshDevice(opA,W,'cam1');q.refreshDevice(opA,W,'cam2');f.tick(1);
 f.beats(W,'cam1',1,1,999);assert.equal(q.refreshDevice(opA,W,'cam1').state,'stale-observation');
 let rs=q.report(opA,W);assert.deepEqual(rs.devices.map(x=>x.state),['stale-observation','recent']);
 f.beats(W,'cam1',1,2,1000);assert.equal(q.refreshDevice(opA,W,'cam1').state,'conflict');
 f.beats(W,'cam1',1,2,999);assert.equal(q.refreshDevice(opA,W,'cam1').state,'conflict');
 f.beats(W,'cam1',1,3,1002);assert.equal(q.refreshDevice(opA,W,'cam1').state,'unavailable');
 f.beats(W,'cam1',1,4,1001);assert.equal(q.refreshDevice(opA,W,'cam1').state,'recent');
 f.probes.delete('studio-a/cam1');assert.equal(q.refreshDevice(opA,W,'cam1').state,'unavailable');
 assert.equal(q.report(opA,W).devices[0].ageMs,null);assert.equal(q.report(opA,W).devices[1].state,'recent');
});
test('revoked assignment removed and re-added with a newer epoch cannot inherit heartbeat; wrong workspace no probe, no forged counts',async t=>{
 const f=await setup(t);f.defaults();f.defaults(B);f.l.refreshDevice(opA,W,'cam1');f.l.refreshDevice(opB,B,'cam1');
 const reads=f.hbReads();assert.equal(f.l.refreshDevice(guest,W,'cam1'),null);assert.equal(f.l.refreshDevice(opA,B,'cam1'),null);
 assert.equal(f.l.refreshDevice(opA,W,'not-present'),null);assert.equal(f.hbReads(),reads);
 f.roster(W,2,[]);assert.deepEqual(f.l.report(opA,W).devices,[]);
 f.roster(W,3,f.defaultRoster);assert.equal(f.l.report(opA,W).devices,null);
 f.roster(W,4,[{...f.defaultRoster[0],assignmentEpoch:2}]);assert.equal(f.l.report(opA,W).devices[0].state,'unobserved');
 assert.equal(f.l.refreshDevice(opA,W,'cam1').state,'unavailable');assert.equal(f.l.report(opB,B).devices[0].state,'recent');
 f.beats(W,'cam1',2,1,1000);assert.equal(f.l.refreshDevice(opA,W,'cam1').state,'recent');
 f.policy(false);assert.deepEqual(f.l.report(opA,W),{state:'observation-policy-unavailable',handoverAccepted:false,guestReleaseAuthorized:false});
});
test('report distinguishes local, processing pending/failed, accepted-not-visible, released versus suppressed and counterpart inventory gaps',async t=>{
 const f=await setup(t);f.defaults();f.l.refreshDevice(opA,W,'cam1');
 const rows=[source({stages:{processing:'waiting',index:'accepted',release:'pending'}}),
  source({source:'2',stages:{processing:'failed',index:'failed',release:'suppressed'}}),
  source({source:'3',status:'unresolved'}),source({source:'4',status:'rejected'}),source({source:'5',status:'excluded'})];
 const frame=f.evidence(W,rows);frame.report.unexpectedSources=[{device:'unknown'}];const x=f.l.report(opA,W);
 assert.deepEqual(x.counts,{verified:2,pendingOriginal:1,rejected:1,excluded:1,processingPending:1,processingFailed:1,indexed:0,released:0});
 assert.equal(x.state,'named-review-required');for(const reason of ['source-disposition-incomplete','processing-incomplete','index-incomplete','release-incomplete','unexpected-sources'])assert.ok(x.exceptions.includes(reason));
 // An incomplete fresh manifest or different stage revision cannot masquerade as zero or complete.
 frame.stamps.manifest.revision++;assert.equal(f.l.report(opA,W).expectedSourceCount,null);
 frame.stamps.manifest.revision--;f.tick(101);const y=f.l.report(opA,W);
 assert.equal(y.expectedSourceCount,null);assert.ok(Object.values(y.counts).every(k=>k===null));
});
test('only exact observed delivery timing for current verified version can populate latency; future or stale time, different source and conflicting duplicates stay unmeasured',async t=>{
 const f=await setup(t);f.defaults();f.l.refreshDevice(opA,W,'cam1');
 const q=f.l,base={...source(),capturedAt:700,approvedDeliveryAt:900};
 for(const rows of [[{...base,objectVersion:'v2'}],[{...base,approvedDeliveryAt:699}],[{...base,approvedDeliveryAt:1001}],[{...base,source:'other'}],[base,base]]){
  f.delivered(W,rows);const x=q.report(opA,W);assert.equal(x.latency.sampleCount,0);assert.equal(x.latency.unmeasured,1);assert.ok(x.exceptions.includes('delivery-time-unknown'));
 }
 f.deliveries.delete(W.workspace);assert.equal(q.report(opA,W).latency,null);
 f.delivered(W,[base]);assert.equal(q.report(opA,W).latency.maxMs,200);
 const s=f.evidence(W,[source({stages:{processing:'complete',index:'not-applicable',release:'suppressed'}})]);
 f.delivered(W,[]);assert.equal(q.report(opA,W).state,'evidence-ready-for-named-review');assert.equal(q.report(opA,W).latency.sampleCount,0);
 // Processing snapshot unknown makes dependent visible-index and backlog facts unknown even when a release observation exists.
 s.stamps.processing.observedAt=500;assert.equal(q.report(opA,W).counts.indexed,null);assert.equal(q.report(opA,W).counts.released,0);
});


test('withdrawal inside a trusted observation callback rolls back private observation, not merely report output',async t=>{
 const f=await setup(t);f.defaults();
 const after=f.open({readHeartbeat:(...args)=>{const value=f.config.readHeartbeat(...args);f.grants.delete(opA);return value;}});
 assert.equal(after.refreshDevice(opA,W,'cam1'),null);f.grants.set(opA,W);
 assert.equal(f.l.report(opA,W).devices[0].state,'unobserved');
 assert.equal(f.l.refreshDevice(opA,W,'cam1').state,'recent');
 f.roster(W,2,[{...f.defaultRoster[0],assignmentEpoch:2}]);
 const rosters=f.open({readReceipts:s=>{f.grants.delete(opA);return f.config.readReceipts(s);}});
 assert.equal(rosters.report(opA,W),null);f.grants.set(opA,W);
 // A denied report must not commit the new assignment high-water. Old trusted
 // roster can therefore be read when the request is independently authorized.
 f.roster(W,1,f.defaultRoster);assert.equal(f.l.report(opA,W).devices[0].state,'recent');
});
