import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createDomainPreflight} from '../tools/rehearsal/domain-claim-preflight.mjs';

const config={kind:'synthetic-domain-preflight-v1',namespace:'fictional',platformHost:'invites.fixture.test',edgeHost:'edge.routing.test',retirement:'hold-no-reuse',maxProofAgeMs:100};
const time=1000;
const host='hello.couple.test';
const alice={kind:'synthetic-domain-manager',tenant:'studio-a',site:'fictional-site-0001',actor:'fixture-a',authorizedUntil:3000};
const bob={...alice,tenant:'studio-b',site:'fictional-site-0002',actor:'fixture-b'};
const claim={verb:'claim',host,request:'claim-one',expectedRevision:0,mapping:'mock-provider-a'};
const fallback=a=>'https://invites.fixture.test/i/'+a.site+'/';
const denied=a=>({status:'not-applied',platformUrl:fallback(a)});
const provider=(q,n=time,changes={})=>({kind:'synthetic-authoritative-provider-readback',hostname:q.host,mapping:q.mapping,hostnameStatus:'active',sslStatus:'active',dnsTarget:config.edgeHost,observedAt:n,...changes});
const evidence=(q,a=alice,n=time,p={},e={})=>({ownership:{kind:'synthetic-authoritative-owner-proof',host:q.host,tenant:a.tenant,site:a.site,request:q.request,verified:true,method:'txt-fixture',observedAt:n,validUntil:n+100,...p},provider:provider(q,n,e)});
const counts=db=>db.prepare('SELECT (SELECT count(*) FROM domain_preflight_registry) AS leases,(SELECT count(*) FROM domain_preflight_receipts) AS receipts').get();
function memory(t){const db=new DatabaseSync(':memory:');t.after(()=>db.close());return {db,ledger:createDomainPreflight(db,config)};}

if(!isMainThread){
 const {path,a,q}=workerData, db=new DatabaseSync(path),ledger=createDomainPreflight(db,config);
 parentPort.postMessage('ready');parentPort.once('message',()=>{const status=ledger.change(a,q,time,evidence(q,a));db.close();parentPort.postMessage(status);});
}else{
 test('claim requires explicit fixture-only setup and strict hostname: rejects URL/port/wildcard/Unicode/protected real host',t=>{
  const {db,ledger}=memory(t);
  for(const h of ['hello.couple.test.','HELLO.couple.test','https://hello.couple.test','hello.couple.test:443','x..test','-x.test','*.couple.test','mañana.test','xn--maana-pta.test','live.shubhavele.life','edge.routing.test','nested.edge.routing.test','fixture.test','invites.fixture.test','127.0.0.1','x.test?x=y','x.test/guest']){
   const q={...claim,host:h};assert.deepEqual(ledger.change(alice,q,time,evidence(q)),denied(alice),h);
  }
  assert.deepEqual({...counts(db)},{leases:0,receipts:0});
  for(const conf of [{...config,retirement:'automatic-transfer'}, {...config,platformHost:'live.shubhavele.life'}, {...config,maxProofAgeMs:undefined}, {...config,edgeHost:config.platformHost}]){
   assert.throws(()=>createDomainPreflight(db,conf),/invalid-synthetic-domain-config/);
  }
  assert.throws(()=>createDomainPreflight(db,{...config,maxProofAgeMs:50}),/synthetic-domain-config-conflict/);
 });
 test('wrong SQLite files and malformed synthetic identity tokens are refused without altering other tables',t=>{
  const unrelated=new DatabaseSync(':memory:');t.after(()=>unrelated.close());
  unrelated.exec("CREATE TABLE application_data(value TEXT); INSERT INTO application_data VALUES('untouched')");
  assert.throws(()=>createDomainPreflight(unrelated,config),/not-an-isolated-domain-database/);
  assert.equal(unrelated.prepare('SELECT value FROM application_data').get().value,'untouched');
  assert.equal(unrelated.prepare('PRAGMA application_id').get().application_id,0);
  assert.equal(unrelated.prepare("SELECT count(*) n FROM sqlite_schema WHERE type='table'").get().n,1);
  const {db,ledger}=memory(t);
  assert.deepEqual(ledger.change({...alice,site:alice.site+'\n'},claim,time,evidence(claim)),{status:'unavailable'});
  assert.deepEqual(ledger.change({...alice,actor:'bad\n'},claim,time,evidence(claim)),{status:'unavailable'});
  const q={...claim,request:'bad\n'};
  assert.deepEqual(ledger.change(alice,q,time,evidence(q)),denied(alice));
  assert.deepEqual({...counts(db)},{leases:0,receipts:0});
 });
 test('ownership, exact scope and current provider status all required; failed claims preserve the platform URL and store nothing',t=>{
  const {db,ledger}=memory(t);
  assert.deepEqual(ledger.change(null,claim,time,evidence(claim)),{status:'unavailable'});
  assert.deepEqual(ledger.change({...alice,authorizedUntil:time},claim,time,evidence(claim)),{status:'unavailable'});
  for(const p of [{verified:false},{kind:'external-proof'},{method:'unspecified'},{tenant:bob.tenant},{site:bob.site},{host:'other.customer.test'},{request:'other-request'},{validUntil:time},{observedAt:time+1},{observedAt:time-101,validUntil:time+1},{validUntil:time+101}]){
    assert.deepEqual(ledger.change(alice,claim,time,evidence(claim,alice,time,p)),denied(alice));
  }
  for(const e of [{hostnameStatus:'pending'},{sslStatus:'pending_validation'},{sslStatus:'expired'},{dnsTarget:'foreign.provider.test'},{observedAt:time-1},{hostname:'other.customer.test'},{mapping:'other-provider'},{kind:'unsigned-provider-report'}]){
    assert.deepEqual(ledger.change(alice,claim,time,evidence(claim,alice,time,{},e)),denied(alice));
  }
  for(const v of [null,{ownership:evidence(claim).ownership},{provider:evidence(claim).provider}]){
   assert.deepEqual(ledger.change(alice,claim,time,v),denied(alice));
  }
  assert.deepEqual({...counts(db)},{leases:0,receipts:0});
 });
 test('independent DNS/TLS checks and expiration gate each inspection; no route, credentials or third-party metadata',t=>{
  const {db,ledger}=memory(t);
  const result=ledger.change(alice,claim,time,evidence(claim));assert.deepEqual(result,{status:'recorded',verb:'claim',revision:1,platformUrl:fallback(alice)});
  assert.deepEqual(ledger.inspect(alice,host,time,provider(claim)),{status:'synthetic-ready',revision:1,platformUrl:fallback(alice)});
  for(const e of [{sslStatus:'inactive'},{hostnameStatus:'pending'},{dnsTarget:'other.test'},{observedAt:time-1},{mapping:'wrong'}]){
   assert.deepEqual(ledger.inspect(alice,host,time,provider(claim,time,e)),{status:'not-ready',revision:1,platformUrl:fallback(alice)});
  }
  assert.deepEqual(ledger.inspect(alice,host,time+100,provider(claim,time+100)),{status:'not-ready',revision:1,platformUrl:fallback(alice)});
  assert.deepEqual(ledger.inspect(alice,host,time-1,provider(claim,time-1)),{status:'not-ready',revision:1,platformUrl:fallback(alice)});
  assert.deepEqual(ledger.inspect(bob,host,time,provider(claim)),{status:'unavailable',platformUrl:fallback(bob)});
  assert.deepEqual(ledger.inspect(bob,'missing.couple.test',time,provider(claim)),ledger.inspect(bob,host,time,provider(claim)));
  assert.deepEqual({...counts(db)},{leases:1,receipts:1});
 });
 test('ambiguous submit retries return only historical receipt; wrong actor/key/hostname or duplicate provider mapping cannot replace owner',t=>{
  const {db,ledger}=memory(t);
  const first=ledger.change(alice,claim,time,evidence(claim));
  assert.deepEqual(ledger.change(alice,claim,time+1),first);
  assert.deepEqual(ledger.change(bob,claim,time,evidence(claim,bob)),denied(bob));
  for(const q of [{...claim,host:'second.customer.test'},{...claim,mapping:'wrong-mapping'}])assert.deepEqual(ledger.change(alice,q,time,evidence(q)),denied(alice));
  const takeover={...claim,request:'takeover',mapping:'provider-b'};
  assert.deepEqual(ledger.change(bob,takeover,time,evidence(takeover,bob)),denied(bob));
  const duplicate={...claim,request:'different-domain',host:'new.customer.test'};
  assert.deepEqual(ledger.change(bob,duplicate,time,evidence(duplicate,bob)),denied(bob));
  assert.deepEqual({...counts(db)},{leases:1,receipts:1});
 });
 test('refresh is revision-scoped and requires a newer owner observation; valid current proof permits renewed inspection',t=>{
  const {db,ledger}=memory(t);
  ledger.change(alice,claim,time,evidence(claim));
  const next={...claim,verb:'refresh',request:'renew-proof',expectedRevision:1},now=time+101;
  assert.deepEqual(ledger.change(alice,next,now,evidence(next,alice,now,{}, {sslStatus:'pending'})),denied(alice));
  assert.deepEqual(ledger.change(alice,{...next,expectedRevision:7},now,evidence(next,alice,now)),denied(alice));
  assert.deepEqual(ledger.change(alice,next,time,evidence(next,alice,time)),denied(alice));
  assert.equal(ledger.change(alice,next,now,evidence(next,alice,now)).revision,2);
  assert.deepEqual(ledger.inspect(alice,host,now,provider(next,now)),{status:'synthetic-ready',revision:2,platformUrl:fallback(alice)});
  assert.deepEqual(ledger.change(alice,{...next,request:'stale-new-request'},now,evidence(next,alice,now)),denied(alice));
  assert.deepEqual({...counts(db)},{leases:1,receipts:2});
 });
 test('detachment after proof expiry without DNS/TLS keeps fallback and durable tombstone; no actor/tenant takeover on reopen',t=>{
  const dir=mkdtempSync(join(tmpdir(),'synthetic-domain-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'fixture.sqlite');
  const firstDb=new DatabaseSync(path),first=createDomainPreflight(firstDb,config);
  first.change(alice,claim,time,evidence(claim));
  const q={...claim,verb:'detach',request:'detach-one',expectedRevision:1};const now=time+150;
  assert.deepEqual(first.change(bob,q,now),denied(bob));
  const done=first.change(alice,q,now);assert.equal(done.revision,2);assert.equal(done.platformUrl,fallback(alice));firstDb.close();
  const db=new DatabaseSync(path);t.after(()=>db.close());const ledger=createDomainPreflight(db,config);
  assert.deepEqual(ledger.change(alice,q,now+1),done);
  assert.equal(ledger.change(alice,claim,now+1).revision,1); // historical acknowledgment only
  assert.deepEqual(ledger.inspect(alice,host,now+1,provider(claim,now+1)),{status:'detached',revision:2,platformUrl:fallback(alice)});
  for(const a of [alice,bob]){
   const attempt={...claim,request:a.actor+'-reclaim',mapping:'different-provider'};
   assert.deepEqual(ledger.change(a,attempt,now+1,evidence(attempt,a,now+1)),denied(a));
  }
  const refresh={...q,verb:'refresh',request:'revive',expectedRevision:2};
  assert.deepEqual(ledger.change(alice,refresh,now+1,evidence(refresh,alice,now+1)),denied(alice));
  assert.deepEqual({...counts(db)},{leases:1,receipts:2});
 });
 test('real simultaneous local SQLite writers cannot attach the same domain to two tenants',{timeout:10000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'synthetic-domain-race-'));const path=join(dir,'fixture.sqlite');t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const db=new DatabaseSync(path);t.after(()=>db.close());createDomainPreflight(db,config);
  const jobs=[alice,bob].map(a=>{
   const q={...claim,request:a.actor,mapping:'provider-'+a.actor},w=new Worker(new URL(import.meta.url),{workerData:{path,a,q}});
   t.after(()=>w.terminate());let readyResolve, resultResolve,resultReject;
   const ready=new Promise(res=>{readyResolve=res}), result=new Promise((res,rej)=>{resultResolve=res;resultReject=rej});
   w.on('error',resultReject);w.on('message',v=>v==='ready'?readyResolve():resultResolve(v));return {w,ready,result};
  });
  await Promise.all(jobs.map(j=>j.ready));jobs.forEach(j=>j.w.postMessage('go'));
  assert.deepEqual((await Promise.all(jobs.map(j=>j.result))).map(x=>x.status).sort(),['not-applied','recorded']);
  assert.deepEqual({...counts(db)},{leases:1,receipts:1});
 });
}
