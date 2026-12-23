import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker,isMainThread,parentPort,workerData } from 'node:worker_threads';
import { LocalCaseDesk,caseDeskSource } from '../tools/rehearsal/operator-case-desk.mjs';

const ref='CASE-ZZ0011', other='CASE-AB0022', at=1_800_000_000_000;
const target={tenant:13,reference:ref,reason:44};
const op={...target,expectedRevision:1,command:7,from:'open',to:'review'};
const unavailable={status:'unavailable'};
const actor=()=>({id:3,kind:'platform-operator',mfaVerified:true,mfaUntil:at+10_000});
const scope=ctx=>ctx.tenant===13 && ctx.reference===ref && ctx.reason===44 ? {
  id:9,actor:3,tenant:13,reference:ref,action:ctx.action,reason:44,validFrom:at-1000,validUntil:at+1000,
  fields:['reference','status'],transitions:[{from:'open',to:'review'}],
}:null;
function rig(t) {
  const dir=mkdtempSync(join(tmpdir(),'shv-case-review-')),file=join(dir,'cases.sqlite');
  const handles=[];const policy={actor,scope,now:()=>at};
  const open=()=>{const db=new LocalCaseDesk({file,verifySession:s=>s==='trusted-session'?policy.actor():null,
    authorizeCase:x=>policy.scope(x),now:()=>policy.now()});handles.push(db);return db;};
  const svc=open(), db=new DatabaseSync(file);
  db.prepare("INSERT INTO operator_fixture_case(id,tenant,reference,category,status,revision,updated_at) VALUES(1,13,?,'access','open',1,?),(2,13,?,'abuse','open',1,?),(3,14,?,'refund','open',1,?)").run(ref,at,other,at,ref,at);
  t.after(()=>{for(const h of handles){try{h.close();}catch{}}db.close();rmSync(dir,{recursive:true,force:true});});
  const audit=()=>db.prepare('SELECT * FROM operator_fixture_audit ORDER BY id').all();
  return {svc,db,open,file,policy,audit};
}
const session='trusted-session';
if(!isMainThread){
 const svc=new LocalCaseDesk({file:workerData.file,verifySession:actor,authorizeCase:scope,now:()=>at});
 const gate=new Int32Array(workerData.barrier);parentPort.postMessage('ready');Atomics.wait(gate,0,0,10000);
 try{parentPort.postMessage(svc.change(session,{...op,command:workerData.cmd}));}finally{svc.close();}
}else{
test('without configured authority, scoped platform session, and current MFA there is no data or mutation',t=>{
 const r=rig(t);
 const absent=new LocalCaseDesk({file:r.file});try{assert.deepEqual(absent.read(session,target),unavailable);}finally{absent.close();}
 for(const fn of [()=>null,()=>({...actor(),kind:'studio-admin'}),()=>({...actor(),mfaVerified:false}),()=>({...actor(),mfaUntil:at})]){
   r.policy.actor=fn;assert.deepEqual(r.svc.read(session,target),unavailable);assert.deepEqual(r.svc.change(session,op),unavailable);
 }
 assert.equal(r.audit().length,0);
});
test('exact case, tenant, action, reason and effective grant required; narrow view never contains private fields',t=>{
 const r=rig(t);
 assert.deepEqual(r.svc.read(session,target),{status:'read',summary:{reference:ref,status:'open'}});
 for(const input of [{...target,tenant:14},{...target,reason:55},{...target,reference:other},
   {...target,reference:'CASE-MISS00'},{...target,reference:'Some guest'},{...target,privateNote:'never'}]){
   assert.deepEqual(r.svc.read(session,input),unavailable);
 }
 for(const delta of [{actor:999},{tenant:14},{reference:other},{validFrom:at+1},{validUntil:at},{action:'transition'},{fields:['privateNotes']}]){
   r.policy.scope=x=>({...scope(x),...delta});assert.deepEqual(r.svc.read(session,target),unavailable);
 }
 assert.equal(r.audit().length,1);assert.equal(r.audit()[0].actor,3);assert.equal(r.audit()[0].grant_id,9);assert.equal(r.audit()[0].reason,44);
});
test('authority is rechecked per call; historical receipt is exactly-once, stable across restart, not a new privilege',t=>{
 const r=rig(t);assert.deepEqual(r.svc.change(session,op),{status:'recorded',revision:2});
 const reopened=r.open();assert.deepEqual(reopened.change(session,op),{status:'recorded',revision:2});
 assert.deepEqual(reopened.change(session,{...op,command:8}),{status:'conflict'});
 r.policy.scope=x=>({...scope(x),transitions:[{from:'open',to:'closed'}]});
 assert.deepEqual(reopened.change(session,{...op,to:'closed'}),{status:'conflict'});
 assert.deepEqual(reopened.change(session,op),unavailable);
 r.policy.scope=()=>null;assert.deepEqual(reopened.change(session,op),unavailable);assert.deepEqual(reopened.read(session,target),unavailable);
 const a=r.audit();assert.equal(a.length,1);assert.deepEqual([a[0].action,a[0].from_status,a[0].to_status,a[0].at],['transition','open','review',at]);
});
test('audit failure rolls a transition back and suppresses a read, preserves unrelated tenant case and releases transaction for retry',t=>{
 const r=rig(t);r.db.exec("CREATE TRIGGER simulated_problem BEFORE INSERT ON operator_fixture_audit BEGIN SELECT RAISE(ABORT,'injected local storage failure'); END");
 assert.deepEqual(r.svc.change(session,op),unavailable);assert.deepEqual(r.svc.read(session,target),unavailable);
 assert.deepEqual(r.db.prepare('SELECT status FROM operator_fixture_case ORDER BY id').all().map(x=>x.status),['open','open','open']);
 assert.equal(r.audit().length,0);r.db.exec('DROP TRIGGER simulated_problem');assert.deepEqual(r.svc.change(session,op),{status:'recorded',revision:2});
 assert.throws(()=>r.db.exec('DELETE FROM operator_fixture_audit'),/append-only/);
 assert.throws(()=>r.db.exec('UPDATE operator_fixture_audit SET reason=99'),/append-only/);
});
test('different case or revocation from an external authority cannot use a retained receipt or a cached projection',t=>{
 const r=rig(t);r.policy.scope=x=>({...scope(x),fields:['reference','category','status','updatedAt']});
 const s=r.svc.read(session,target).summary;assert.deepEqual(s,{reference:ref,category:'access',status:'open',updatedAt:new Date(at).toISOString().replace('.000Z','Z')});
 r.policy.scope=()=>{throw new Error('sensitive internal context')};assert.deepEqual(r.svc.read(session,target),unavailable);
 assert.deepEqual(r.svc.read('studio self-assertion',target),unavailable);
 assert.deepEqual(r.svc.change(session,{...op,to:'refund-and-close'}),unavailable);
});
test('existing desk receives precisely four fields or receives nothing; aborted requests do not consume a read',t=>{
 const r=rig(t), source=caseDeskSource(r.svc,()=>({session,tenant:13,reason:44}));
 assert.equal(source(ref),null);const a=new AbortController();a.abort();
 assert.equal(source(ref,{signal:a.signal}),null);assert.equal(r.audit().length,1);
 r.policy.scope=x=>({...scope(x),fields:['reference','category','status','updatedAt']});
 assert.equal(source(ref).reference,ref);assert.equal(source(other),null);
});
test('two independent SQLite sessions race the same revision: one audit entry and one conflict',{timeout:15000},async t=>{
 const r=rig(t),g=new SharedArrayBuffer(4),workers=[7,8].map(cmd=>new Worker(new URL(import.meta.url),{workerData:{file:r.file,cmd,barrier:g}}));
 t.after(async()=>{await Promise.all(workers.map(w=>w.terminate()));});
 const finished=workers.map(w=>new Promise((resolve,reject)=>{w.on('message',m=>{if(m!=='ready')resolve(m);});w.on('error',reject);}));
 await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);})));
 Atomics.store(new Int32Array(g),0,1);Atomics.notify(new Int32Array(g),0,2);
 assert.deepEqual((await Promise.all(finished)).map(x=>x.status).sort(),['conflict','recorded']);
 assert.equal(r.audit().length,1);assert.equal(r.db.prepare('SELECT revision FROM operator_fixture_case WHERE id=1').get().revision,2);
});
}
