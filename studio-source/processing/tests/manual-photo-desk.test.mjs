import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {spawn} from 'node:child_process';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {DatabaseSync} from 'node:sqlite';
import {openManualPhotoDesk} from '../manual-photo-desk.mjs';import {actors,fixtureAuthority} from './fixtures/manual-photo-rpc.mjs';
const ctx=t=>{const dir=mkdtempSync(join(tmpdir(),'dev22-')),file=join(dir,'synthetic.sqlite'),revoked=new Set(),auth=fixtureAuthority(revoked),desk=openManualPhotoDesk(file,auth);t.after(()=>{desk.close();rmSync(dir,{recursive:true,force:true})});return {file,revoked,auth,desk}};
const state=s=>({state:s}),denied={code:'not_available'};
test('a saved manual request needs no image or search model and survives restart',t=>{
 const {desk,file,auth}=ctx(t);assert.deepEqual(desk.status('guest'),state('not_requested'));assert.deepEqual(desk.request('guest'),state('queued'));
 const reopened=openManualPhotoDesk(file,auth);try{const q=reopened.next('staff');assert.deepEqual(Object.keys(q).sort(),['receipt','state']);assert.deepEqual(reopened.acknowledge('staff',q.receipt),state('acknowledged'));assert.deepEqual(reopened.acknowledge('staff',q.receipt),state('acknowledged'));assert.equal(reopened.next('staff'),null);assert.deepEqual(desk.status('guest'),state('acknowledged'));assert.deepEqual(desk.request('guest'),state('acknowledged'))}finally{reopened.close()}
 const audit=new DatabaseSync(file);try{assert.equal(audit.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table'").get().n,1);assert.equal(audit.prepare('SELECT count(*) n FROM demo_manual_photo_requests').get().n,1)}finally{audit.close()}
});
test('other guest, event and tenant cannot see or acknowledge another request; missing access denies',t=>{
 const {desk}=ctx(t);desk.request('guest');const r=desk.next('staff');assert.deepEqual(desk.status('guest2'),state('not_requested'));for(const s of ['guest','guest2','unknown'])assert.throws(()=>desk.next(s),denied);
 for(const s of ['otherStaff','otherTenant']){assert.equal(desk.next(s),null);assert.throws(()=>desk.acknowledge(s,r.receipt),denied)}
 for(const s of ['staff','unknown'])assert.throws(()=>desk.request(s),denied);assert.throws(()=>desk.acknowledge('guest',r.receipt),denied);assert.deepEqual(desk.status('guest'),state('queued'));
});
test('revocation after staff read denies stale action; another authorized guest still reaches front of queue',t=>{
 const {desk,revoked}=ctx(t);desk.request('guest');const before=desk.next('staff');desk.request('guest2');revoked.add(actors.guest.grantId);assert.throws(()=>desk.status('guest'),denied);assert.throws(()=>desk.request('guest'),denied);assert.throws(()=>desk.acknowledge('staff',before.receipt),denied);
 const after=desk.next('staff');assert.notEqual(after.receipt,before.receipt);desk.acknowledge('staff',after.receipt);assert.deepEqual(desk.status('guest2'),state('acknowledged'));assert.equal(desk.next('staff'),null);
});
test('same subject with replacement grant does not inherit an old case; asynchronous or truthy non-grant denies',t=>{
 const {file,desk}=ctx(t);desk.request('guest');const a={...actors.guest,grantId:actors.guest2.grantId};
 const renewed=openManualPhotoDesk(file,{authorize:(_,action)=>({...a,action}),guestGrantActive:()=>true});try{assert.deepEqual(renewed.status('guest'),state('not_requested'))}finally{renewed.close()}
 for(const flag of [Promise.resolve(true),1,'true',false]){const untrusted=openManualPhotoDesk(file,{authorize:(_,action)=>({...a,action}),guestGrantActive:()=>flag});try{assert.throws(()=>untrusted.request('guest'),denied)}finally{untrusted.close()}}
});
test('four independent OS processes replay one ambiguous request without creating duplicates',async t=>{
 const {desk,file}=ctx(t);const child=()=>new Promise((ok,no)=>{const p=spawn(process.execPath,[fileURLToPath(new URL('./fixtures/manual-photo-rpc.mjs',import.meta.url)),file],{stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',no);p.on('exit',code=>code===0?ok(out):no(Error(err)));p.stdin.end('{"action":"request"}')});
 const outputs=await Promise.all([child(),child(),child(),child()]);for(const v of outputs)assert.deepEqual(JSON.parse(v),state('queued'));const q=desk.next('staff');desk.acknowledge('staff',q.receipt);assert.equal(desk.next('staff'),null);
});
