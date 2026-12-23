import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalCaptureGateway} from '../local-capture-gateway.mjs';
const s={workspace:'W',project:'P',event:'E'},data=Buffer.from([10,20,30,40,50]),op='operator';
const a={device:'camera-a',function:'ceremony',source:'card-sequence-001',bytes:data.length,hash:createHash('sha256').update(data).digest('hex')};
const chunks=async function*(){yield data.subarray(0,2);yield data.subarray(2);};
function deferred(){let resolve;const p=new Promise(r=>resolve=r);return {p,resolve};}
async function rig(t){
 const dir=await mkdtemp(join(tmpdir(),'sv-gateway-')),root=join(dir,'objects'), opened=[];
 const state={reconcile:true};
 const cfg={file:join(dir,'queue.sqlite'),root,authorize:(actor,scope,which)=>actor===op&&scope.event==='E'&&(which!=='reconcile'||state.reconcile),
  allowance:scope=>({...scope,open:true,version:'test1',bytes:5})};
 async function open(){const g=await openLocalCaptureGateway(cfg);opened.push(g);return g;}
 t.after(async()=>{for(const g of opened)try{g.close();}catch{};await rm(dir,{recursive:true,force:true});});
 return {root,state,open,g:await open()};
}
test('stream bytes -> private immutable original and independently rehashed receipt; quota never opens second stream',async t=>{
 const r=await rig(t),out=await r.g.transfer(op,s,a,chunks);
 assert.equal(out.status,'committed');assert.equal(out.localAction,'keep-original');
 const slots=await readdir(r.root);assert.equal(slots.length,1);const dir=join(r.root,slots[0]);
 assert.deepEqual(await readFile(join(dir,'original')),data);
 const proof=JSON.parse(await readFile(join(dir,'receipt.json')));assert.equal(proof.hash,a.hash);assert.equal(proof.bytes,data.length);
 let calls=0;const unopened=()=>{calls++;return chunks();};
 assert.equal((await r.g.transfer(op,s,{...a,device:'cam2'},unopened)).status,'capacity-paused');
 assert.equal((await r.g.transfer('other',s,a,unopened)).status,'not-available');
 assert.equal((await r.g.transfer(op,s,a,unopened)).status,'committed');assert.equal(calls,0);
});
test('oversize, premature EOF and wrong bytes each fence the slot before release, leave no incomplete original, and allow corrected retry',async t=>{
 const r=await rig(t);
 for(const b of [Buffer.alloc(6),Buffer.alloc(2),Buffer.alloc(5)]){
  const x=await r.g.transfer(op,s,a,()=>[b]);assert.equal(x.status,'released');
  assert.deepEqual(r.g.inspect(op,s),{used:0,held:0});
 }
 for(const entry of await readdir(r.root))assert.deepEqual(await readdir(join(r.root,entry)),['receipt.json']);
 assert.equal((await r.g.transfer(op,s,a,chunks)).status,'committed');
});
test('written original during unavailable reconciliation can be read back after restart, no re-upload',async t=>{
 const r=await rig(t);r.state.reconcile=false;const x=await r.g.transfer(op,s,a,chunks);
 assert.equal(x.status,'not-available');assert.deepEqual(r.g.inspect(op,s),{used:0,held:5});
 r.g.close();r.state.reconcile=true;const g=await r.open();assert.equal((await g.recover(op,s,x.reservation)).status,'committed');
 assert.deepEqual(g.inspect(op,s),{used:5,held:0});
});
test('interrupted stream stays held on restart until operator fencing proves no late object may replace it',async t=>{
 const r=await rig(t);
 const x=await r.g.transfer(op,s,a,async function*(){yield data.subarray(0,2);throw Error('fixture disconnected');});
 assert.equal(x.status,'unconfirmed');assert.deepEqual(r.g.inspect(op,s),{held:5,used:0});
 r.g.close();const g=await r.open();assert.equal((await g.recover(op,s,x.reservation)).status,'unconfirmed');
 assert.equal((await g.fenceInterrupted('stranger',s,x.reservation)).status,'not-available');
 assert.equal((await g.fenceInterrupted(op,s,x.reservation)).status,'released');
 assert.equal((await g.transfer(op,s,a,chunks)).status,'committed');
});
test('operator fences an in-flight writer; late bytes cannot overwrite the absent record',async t=>{
 const r=await rig(t),started=deferred(),hold=deferred();
 const inFlight=r.g.transfer(op,s,a,async function*(){yield data.subarray(0,1);started.resolve();await hold.p;yield data.subarray(1);});
 await started.p;const g2=await r.open();
 const second=await g2.transfer(op,s,a,()=>{throw Error('must never resend');});assert.equal(second.status,'inflight');
 assert.equal((await g2.fenceInterrupted(op,s,second.reservation)).status,'released');
 hold.resolve();assert.equal((await inFlight).status,'released');
 assert.deepEqual(g2.inspect(op,s),{held:0,used:0});const slots=await readdir(r.root);assert.equal(slots.length,1);
 assert.deepEqual(await readdir(join(r.root,slots[0])),['receipt.json']);
});
