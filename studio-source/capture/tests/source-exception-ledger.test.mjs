import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openSourceExceptionLedger} from '../source-exception-ledger.mjs';
const W={workspace:'studio1',project:'p',event:'e'},V={...W,workspace:'studio2'},op={},guest={};
const s={device:'A',function:'ring',source:'card1'},t={...s,device:'B'},u={...s,source:'card2'},v={...s,source:'corrupt'};
const data=Buffer.from('fictional event bytes'),proof={objectId:'origA',objectVersion:'v1',sha:createHash('sha256').update(data).digest('hex'),byteSize:data.length};
const all=['manifest','gateway','originals','processing','index','release'];
async function rig(T){
 const dir=await mkdtemp(join(tmpdir(),'synthetic-source-exceptions-')),file=join(dir,'ledger');
 const frames=new Map(),instances=[];let policy=true;let cross=false,allow=true;
 const tag=(s,n)=>JSON.stringify([s.workspace,s.project,s.event,n]);
 const set=(s,n,rows,revision=1)=>frames.set(tag(s,n),{...s,stage:n,revision,complete:true,rows:rows.map(r=>({...s,...r}))});
 const open=()=>{const l=openSourceExceptionLedger({file,maxRows:10,authorize:(actor,s)=>actor===op&&allow,readStage:(s,n)=>{if(cross)allow=false;return frames.get(tag(s,n));},readRecheckPolicy:s=>({...s,allowRecheck:policy})});instances.push(l);return l;};
 const defaults=(scope=W)=>{
  set(scope,'manifest',[s,t,u,v]);set(scope,'gateway',[{...s,status:'verified',...proof},{...t,status:'verified',...proof},{...u,status:'pending'},{...v,status:'rejected',reason:'integrity-mismatch'}]);
  set(scope,'originals',[{kind:'immutable-original',...proof}]);set(scope,'processing',[]);set(scope,'index',[]);set(scope,'release',[]);
 };
 const refresh=(l,scope=W)=>all.map(n=>l.refresh(op,scope,n));
 T.after(async()=>{for(const l of instances)try{l.close();}catch{};await rm(dir,{recursive:true,force:true});});
 return {l:open(),open,set,frames,defaults,refresh,get:(s,n)=>frames.get(tag(s,n)),drop:(s,n)=>frames.delete(tag(s,n)),
  policy:v=>policy=v,allow:v=>allow=v,cross:v=>cross=v};
}
test('cold queue rebuild from immutable original observations covers eligible sources, isolates corrupt + pending and coalesces source aliases per object version',async T=>{
 const r=await rig(T);r.defaults();r.refresh(r.l);
 const q=r.l.report(op,W);assert.equal(q.expectedSourceCount,4);assert.deepEqual(q.counts,{verified:2,rejected:1,excluded:0,unresolved:1});
 assert.equal(q.sources.find(x=>x.source==='card2').stages.processing,'unconfirmed-original');assert.equal(q.guestReleaseAuthorized,false);
 const [job]=r.l.rebuildRechecks(op,W);assert.equal(job.action,'verify-processing-status-only');assert.equal(job.objectVersion,'v1');
 r.l.close();const next=r.open();assert.deepEqual(next.rebuildRechecks(op,W),[job]);assert.deepEqual(next.report(op,W),q);
 r.set(W,'processing',[{...pickObj(),state:'complete'}],2);assert.equal(next.refresh(op,W,'processing'),'observed');
 assert.deepEqual(next.rebuildRechecks(op,W),[]);const rr=next.report(op,W).sources.find(x=>x.status==='verified');
 assert.deepEqual(rr.stages,{processing:'complete',index:'not-observed',release:'not-observed'});
});
const pickObj=(version='v1')=>({objectId:'origA',objectVersion:version});
test('queue notices/replays cannot declare a new truth: stale revision ignored, same-revision contradictions held across restart, newer independent source fixes it',async T=>{
 const r=await rig(T);r.defaults();r.refresh(r.l);
 r.set(W,'originals',[{kind:'immutable-original',...proof}],3);assert.equal(r.l.refresh(op,W,'originals'),'observed');
 r.set(W,'originals',[],2);assert.equal(r.l.refresh(op,W,'originals'),'stale');assert.equal(r.l.report(op,W).counts.verified,2);
 r.set(W,'originals',[],3);assert.equal(r.l.refresh(op,W,'originals'),'conflict');assert.equal(r.l.report(op,W).counts.verified,0);
 const q=r.open();r.set(W,'originals',[{kind:'immutable-original',...proof}],3);assert.equal(q.refresh(op,W,'originals'),'conflict');
 r.set(W,'originals',[{kind:'derivative',...proof}],4);assert.equal(q.refresh(op,W,'originals'),'observed');assert.equal(q.report(op,W).counts.verified,0);
 r.set(W,'originals',[{kind:'immutable-original',...proof}],5);assert.equal(q.refresh(op,W,'originals'),'observed');assert.equal(q.report(op,W).counts.verified,2);
});
test('missing or incomplete/over-budget manifests keep total unknown; outage suppresses rather than replaces a durable recheck; denied/new tenant cannot see it',async T=>{
 const r=await rig(T);r.defaults();r.refresh(r.l);const [job]=r.l.rebuildRechecks(op,W);
 for(const src of [null,{...r.get(W,'manifest'),complete:false},{...r.get(W,'manifest'),rows:Array(11).fill({...W,...s})}]){
  if(src===null)r.drop(W,'manifest');else r.frames.set(JSON.stringify(['studio1','p','e','manifest']),src);
  assert.equal(r.l.refresh(op,W,'manifest'),'unavailable');assert.equal(r.l.report(op,W).expectedSourceCount,null);
  assert.deepEqual(r.l.rebuildRechecks(op,W),[]);
 }
 r.set(W,'manifest',[s,t,u,v]);assert.equal(r.l.refresh(op,W,'manifest'),'duplicate');
 assert.deepEqual(r.l.rebuildRechecks(op,W),[job]);r.policy(false);assert.deepEqual(r.l.rebuildRechecks(op,W),[]);
 r.policy(true);assert.deepEqual(r.l.rebuildRechecks(op,W),[job]);
 assert.equal(r.l.report(guest,W),null);assert.equal(r.l.refresh(guest,W,'gateway'),'not-available');
 assert.deepEqual(r.l.rebuildRechecks(op,V),[]);assert.equal(r.l.report(op,V).expectedSourceCount,null);
});
test('index accepted is not visible and release suppressions remain independent; wrong object version and conflicting states cannot grant public visibility',async T=>{
 const r=await rig(T);r.defaults();r.set(W,'processing',[{...pickObj(),state:'complete'}]);
 r.set(W,'index',[{...pickObj(),state:'accepted'},{...pickObj('other'),state:'visible'}]);r.set(W,'release',[{...pickObj(),state:'suppressed'}]);r.refresh(r.l);
 const read=()=>r.l.report(op,W).sources.find(x=>x.status==='verified').stages;
 assert.deepEqual(read(),{processing:'complete',index:'accepted',release:'suppressed'});
 r.set(W,'index',[{...pickObj(),state:'visible'}],2);r.l.refresh(op,W,'index');assert.equal(read().index,'visible');
 r.set(W,'release',[{...pickObj(),state:'released'},{...pickObj(),state:'suppressed'}],2);r.l.refresh(op,W,'release');assert.equal(read().release,'conflict');
 assert.equal(r.l.report(op,W).guestReleaseAuthorized,false);
});
test('foreign-scope row, free-form metadata, changed authority and unverified pending inventories never overwrite another tenant’s evidence',async T=>{
 const r=await rig(T);r.defaults();r.defaults(V);r.refresh(r.l,W);r.refresh(r.l,V);
 const b=r.get(W,'gateway');b.revision=2;b.rows[0].workspace=V.workspace;assert.equal(r.l.refresh(op,W,'gateway'),'unavailable');
 assert.equal(r.l.report(op,W).counts.verified,0);assert.equal(r.l.report(op,V).counts.verified,2);
 r.defaults(W);r.get(W,'gateway').rows[0].rawFilePath='fixture-private';assert.equal(r.l.refresh(op,W,'gateway'),'unavailable');
 r.defaults(W);r.cross(true);assert.equal(r.l.refresh(op,W,'gateway'),'not-available');assert.equal(r.l.report(op,W),null);
 r.cross(false);r.allow(true);assert.equal(r.l.report(op,W).stages.gateway.health,'unavailable');
});
