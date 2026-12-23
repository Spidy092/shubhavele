import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {CaptureCapacity} from '../local-capacity.mjs';
const S={workspace:'W',project:'P',event:'E'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const a={device:'D1',function:'mehendi',source:'001',hash:hash('abcd'),bytes:4};
async function rig(t,budget=4){
 const dir=await mkdtemp(join(tmpdir(),'sv-local-cap-')),file=join(dir,'ledger.sqlite');
 const receipts=new Map(),gate={on:true,bytes:budget},dbs=[];
 const open=()=>{const db=new CaptureCapacity({file,authorize:(actor,scope,op)=>
   actor==='operator'&&scope.workspace==='W'&&['start','reserve','reconcile','inspect'].includes(op),
   allowance:scope=>({...scope,bytes:gate.bytes,version:'test-config-v1',open:gate.on}),
   verifyOutcome:(scope,token)=>receipts.get(token)});dbs.push(db);return db;};
 t.after(async()=>{for(const db of dbs)try{db.close();}catch{};await rm(dir,{recursive:true,force:true});});
 return {dir,file,receipts,gate,open,q:open()};
}
const op='operator',state=r=>r.status;
test('source stays on disk through capacity pressure, reopen, uncertain result and exact-once charge',async t=>{
 const r=await rig(t), path=join(r.dir,'synthetic-source');await writeFile(path,'abcd');
 const ticket=r.q.reserve(op,S,a);assert.equal(state(ticket),'reserved');
 assert.deepEqual(r.q.reserve(op,S,a),ticket);
 assert.equal(state(r.q.reserve(op,S,{...a,device:'D2'})),'capacity-paused');
 assert.deepEqual(r.q.inspect(op,S),{held:4,used:0});
 assert.equal(state(r.q.start(op,S,ticket.reservation)),'send-once');assert.equal(state(r.q.markUncertain(op,S,ticket.reservation)),'uncertain');
 r.q.close();const q=r.open();assert.equal(state(q.start(op,S,ticket.reservation)),'uncertain');assert.equal(state(q.reconcile(op,S,ticket.reservation)),'unconfirmed');
 const receipt={...a,...S,reservation:ticket.reservation,state:'stored',object:'immutable-1',version:'1'};
 r.receipts.set(ticket.reservation,{...receipt,event:'other'});assert.equal(state(q.reconcile(op,S,ticket.reservation)),'unconfirmed');
 r.receipts.set(ticket.reservation,{...receipt,hash:hash('xxxx')});assert.equal(state(q.reconcile(op,S,ticket.reservation)),'unconfirmed');
 r.receipts.set(ticket.reservation,receipt);assert.equal(state(q.reconcile(op,S,ticket.reservation)),'committed');
 assert.equal(state(q.reconcile(op,S,ticket.reservation)),'committed');assert.deepEqual(q.inspect(op,S),{held:0,used:4});
 assert.equal((await readFile(path)).toString(),'abcd');assert.equal(q.start(op,S,ticket.reservation).localAction,'keep-original');
});
test('uncertain transfer cannot release a slot on timeout or a not-found alone; fenced verified absence allows a fresh attempt',async t=>{
 const r=await rig(t),old=r.q.reserve(op,S,a).reservation; r.q.start(op,S,old); r.q.markUncertain(op,S,old);
 const absent={...S,...a,reservation:old,state:'absent',writerFenced:false};r.receipts.set(old,absent);
 assert.equal(state(r.q.reconcile(op,S,old)),'unconfirmed');assert.deepEqual(r.q.inspect(op,S),{held:4,used:0});
 r.receipts.set(old,{...absent,writerFenced:true});assert.equal(state(r.q.reconcile(op,S,old)),'released');
 const next=r.q.reserve(op,S,a).reservation;assert.notEqual(next,old);assert.equal(state(r.q.reconcile(op,S,old)),'not-available');
 assert.equal(state(r.q.start(op,S,next)),'send-once');assert.equal(state(r.q.start(op,S,next)),'inflight');
});
test('overflow is scoped: independent events do not share allowance, snapshots cannot cross events and permissions are checked on each action',async t=>{
 const r=await rig(t),other={...S,event:'B'},tok=r.q.reserve(op,S,a).reservation;
 assert.equal(state(r.q.reserve(op,S,{...a,hash:hash('dcba')})),'source-conflict');
 assert.equal(state(r.q.reserve(op,other,a)),'reserved');assert.equal(r.q.inspect('stranger',S),null);
 for(const method of ['start','reconcile','markUncertain']){
  assert.equal(state(r.q[method](op,other,tok)),'not-available');
  assert.equal(state(r.q[method]('stranger',S,tok)),'not-available');
 }
 assert.equal(state(r.q.reserve('stranger',S,a)),'not-available');
 r.gate.on=false;assert.equal(state(r.q.start(op,S,tok)),'capacity-paused');assert.deepEqual(r.q.inspect(op,S),{held:4,used:0});
 r.gate.on=true;r.gate.bytes=3;assert.equal(state(r.q.start(op,S,tok)),'capacity-paused');
});
test('two source slots cannot commit one immutable object receipt twice',async t=>{
 const r=await rig(t,8),cam2={...a,device:'two'};
 for(const [i,src] of [a,cam2].entries()){
  const {reservation}=r.q.reserve(op,S,src);r.q.start(op,S,reservation);
  r.receipts.set(reservation,{...S,...src,reservation,state:'stored',object:'same-object',version:'same-version'});
  assert.equal(state(r.q.reconcile(op,S,reservation)),i?'object-conflict':'committed');
 }assert.deepEqual(r.q.inspect(op,S),{held:4,used:4});
});
test('concurrent independent SQLite clients for two cameras race the last bytes: exactly one may start',async t=>{
 const r=await rig(t), shared=new SharedArrayBuffer(4), flag=new Int32Array(shared);
 const mod=new URL('../local-capacity.mjs',import.meta.url).href;
 const script=`const {parentPort,workerData:d}=require('node:worker_threads');(async()=>{
 const {CaptureCapacity}=await import(d.mod);
 const db=new CaptureCapacity({file:d.file,authorize:()=>true,allowance:s=>({...s,bytes:4,version:'test',open:true}),verifyOutcome:()=>null});
 parentPort.postMessage({ready:true});Atomics.wait(new Int32Array(d.shared),0,0);
 try{const result=db.reserve('op',d.s,d.a);const send=result.reservation?db.start('op',d.s,result.reservation).status:null;
 parentPort.postMessage({status:result.status,send});}finally{db.close();}
 })().catch(e=>{throw e;});`;
 const workers=[1,2].map(n=>new Worker(script,{eval:true,workerData:{file:r.file,s:S,a:{...a,device:'cam'+n},mod,shared}}));
 const ready=[],done=[];
 for(const w of workers){
  let started,finished,errStart,errDone;
  ready.push(new Promise((res,rej)=>{started=res;errStart=rej;}));done.push(new Promise((res,rej)=>{finished=res;errDone=rej;}));
  w.on('message',m=>m.ready?started():finished(m));w.on('error',e=>{errStart(e);errDone(e);});
  t.after(()=>w.terminate());
 }
 await Promise.all(ready);Atomics.store(flag,0,1);Atomics.notify(flag,0);
 const rows=await Promise.all(done);assert.deepEqual(rows.map(x=>x.status).sort(),['capacity-paused','reserved']);
 assert.equal(rows.filter(x=>x.send==='send-once').length,1);assert.deepEqual(r.q.inspect(op,S),{held:4,used:0});
});
