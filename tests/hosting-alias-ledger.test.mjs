import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { changeAlias, configureAliasNamespace, resolveAlias } from '../workers/application/hosting-alias-ledger.mjs';

const schema=readFileSync(new URL('../tools/rehearsal/hosting-alias.sql',import.meta.url),'utf8');
// SQLite adapter for the public D1 prepare/bind/first/batch interface. The
// statements are real SQL; this is not a test of remote D1 or regional replicas.
function adapter(sqlite) {
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
  return { withSession(start) {
    assert.equal(start,'first-primary');
    return {
      prepare(sql) { return { bind(...args) {
        const query=sqlite.prepare(sql);
        return { all:()=>query.all(...args), first:()=>query.get(...args) };
      }}; },
      async batch(queries) {
        sqlite.exec('BEGIN IMMEDIATE');
        try { const result=queries.map(q=>({results:q.all()})); sqlite.exec('COMMIT'); return result; }
        catch(e) { sqlite.exec('ROLLBACK'); throw e; }
      },
    };
  }};
}

const ns='rehearsal-A', site='fictional-invite-001', other='fictional-invite-002';
const policy={namespace:ns,version:'fictional-v1',syntax:'lowercase-ascii-label',
  retirement:'hold-no-reuse',rename:'redirect-to-current',minLength:3,maxLength:28,reserved:['reserved-example']};
const cmd={namespace:ns,version:policy.version,request:'request-1',site,expectedRevision:0,verb:'claim',slug:'sample'};
const rec=revision=>({status:'recorded',revision});
const held={status:'not-applied'}, invisible={status:'unavailable'};
async function fixture(t, enabled=true) {
  const raw=new DatabaseSync(':memory:'); t.after(()=>raw.close());
  raw.exec(schema); const db=adapter(raw);
  if (enabled) assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
  return {db,raw};
}

if (!isMainThread) {
  const sqlite=new DatabaseSync(workerData.path);
  const db=adapter(sqlite);
  const signal=new Int32Array(workerData.barrier);
  parentPort.postMessage('ready');
  Atomics.wait(signal,0,0,10000);
  try { parentPort.postMessage(await changeAlias(db,workerData.command)); }
  finally { sqlite.close(); }
} else {
  test('unregistered, malformed or unknown terms fail closed without a claim',async t=>{
    const {db,raw}=await fixture(t,false);
    assert.deepEqual(await changeAlias(db,cmd),held);
    for (const bad of [{version:null},{reserved:null},{retirement:'release-after-event'},
      {rename:'anything'},{syntax:'any'},{redirectExpiresAfterDays:30},{reserved:Array(1)},{maxLength:100},{minLength:30},{reserved:['A B']}]) {
      assert.deepEqual(await configureAliasNamespace(db,{...policy,...bad}),{status:'invalid-policy'});
    }
    await configureAliasNamespace(db,policy);
    assert.deepEqual(await changeAlias(db,{...cmd,version:'not-approved'}),held);
    assert.equal(raw.prepare('SELECT COUNT(*) n FROM rehearsal_alias_event').get().n,0);
  });
  test('explicit policy is durable and cannot be changed by replay or by a customer command',async t=>{
    const {db}=await fixture(t);
    assert.deepEqual(await configureAliasNamespace(db,{...policy,reserved:[...policy.reserved,...policy.reserved]}),{status:'configured'});
    assert.deepEqual(await configureAliasNamespace(db,{...policy,reserved:[]}),{status:'policy-conflict'});
    for(const name of ['reserved-example','aa','a'.repeat(29)]) {
      assert.deepEqual(await changeAlias(db,{...cmd,slug:name}),held);
    }
    for (const value of ['Upper','trailing-','%2F','../x','https://other.example','a\nb','ಕನ್ನಡ']) {
      assert.deepEqual(await changeAlias(db,{...cmd,slug:value}),{status:'invalid'});
      assert.deepEqual(await resolveAlias(db,ns,value),invisible);
    }
  });
  test('retries, stale edits and disputed identifiers cannot overwrite the winning reservation',async t=>{
    const {db,raw}=await fixture(t);
    assert.deepEqual(await changeAlias(db,cmd),rec(1));
    assert.deepEqual(await changeAlias(db,cmd),rec(1));
    assert.deepEqual(await changeAlias(db,{...cmd,site:other}),held);
    assert.deepEqual(await changeAlias(db,{...cmd,request:'fresh',site:other}),held);
    assert.deepEqual(await changeAlias(db,{...cmd,request:'different',slug:'another-claim'}),held);
    const rename={...cmd,verb:'rename',expectedRevision:1,request:'ren1',slug:'new-name'};
    assert.deepEqual(await changeAlias(db,rename),rec(2));
    assert.deepEqual(await changeAlias(db,{...rename,request:'stale',slug:'stale-target'}),held);
    assert.deepEqual(await changeAlias(db,{...rename,expectedRevision:2,request:'ren2',slug:'latest-name'}),rec(3));
    assert.deepEqual(await changeAlias(db,rename),rec(2));
    assert.deepEqual(await resolveAlias(db,ns,'sample'),{status:'redirect',slug:'latest-name'});
    assert.deepEqual(await resolveAlias(db,ns,'new-name'),{status:'redirect',slug:'latest-name'});
    assert.deepEqual(await resolveAlias(db,ns,'latest-name'),{status:'canonical',site});
    assert.equal(raw.prepare('SELECT COUNT(*) n FROM rehearsal_alias_event').get().n,3);
  });
  test('retirement persists across reopening, makes every old link unavailable and prevents silent reuse',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'synthetic-alias-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const path=join(dir,'demo.sqlite'), s1=new DatabaseSync(path); s1.exec(schema); const db=adapter(s1);
    await configureAliasNamespace(db,policy); await changeAlias(db,cmd);
    await changeAlias(db,{...cmd,verb:'rename',expectedRevision:1,request:'ren',slug:'renamed'});
    const {slug:_name,...rest}=cmd;
    const retirement={...rest,verb:'retire',expectedRevision:2,request:'retire'};
    assert.deepEqual(await changeAlias(db,retirement),rec(3));
    s1.close();
    const s2=new DatabaseSync(path); t.after(()=>s2.close()); const recovered=adapter(s2);
    assert.deepEqual(await changeAlias(recovered,retirement),rec(3));
    for (const name of ['sample','renamed']) {
      assert.deepEqual(await resolveAlias(recovered,ns,name),invisible);
      assert.deepEqual(await changeAlias(recovered,{...cmd,site:other,request:'reclaim',slug:name}),held);
    }
    assert.deepEqual(await changeAlias(recovered,{...cmd,request:'restart',slug:'third-name'}),held);
    assert.deepEqual(await changeAlias(recovered,{...cmd,verb:'rename',request:'revive',expectedRevision:3,slug:'third-name'}),held);
  });
  test('namespaces isolate independent policies, sites, receipts and reserved names',async t=>{
    const {db}=await fixture(t);
    const namespace='rehearsal-B';
    await configureAliasNamespace(db,{...policy,namespace,rename:'disabled',reserved:['only-in-b']});
    await changeAlias(db,cmd);
    assert.deepEqual(await changeAlias(db,{...cmd,namespace,site:other}),rec(1));
    assert.deepEqual(await changeAlias(db,{...cmd,namespace,site:other,verb:'rename',request:'ren',expectedRevision:1,slug:'not-allowed'}),held);
    assert.deepEqual(await resolveAlias(db,ns,'sample'),{status:'canonical',site});
    assert.deepEqual(await resolveAlias(db,namespace,'sample'),{status:'canonical',site:other});
    assert.deepEqual(await resolveAlias(db,'rehearsal-C','sample'),invisible);
  });
  test('two simultaneous independent SQLite connections cannot both claim a name',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'alias-race-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const path=join(dir,'demo.sqlite'), sqlite=new DatabaseSync(path); t.after(()=>sqlite.close());
    sqlite.exec(schema); const db=adapter(sqlite); await configureAliasNamespace(db,policy);
    const barrier=new SharedArrayBuffer(4), workers=[cmd,{...cmd,site:other,request:'another-request'}]
      .map(command=>new Worker(new URL(import.meta.url),{workerData:{barrier,path,command}}));
    t.after(async()=>{await Promise.all(workers.map(w=>w.terminate()));});
    const observe=(w,expected)=>new Promise((resolve,reject)=>{
      const message=v=>{if(expected(v)){w.off('message',message);w.off('error',error);resolve(v);}};
      const error=e=>{w.off('message',message);reject(e);};
      w.on('message',message); w.once('error',error);
    });
    const receipts=workers.map(w=>observe(w,x=>x?.status));
    await Promise.all(workers.map(w=>observe(w,x=>x==='ready')));
    Atomics.store(new Int32Array(barrier),0,1); Atomics.notify(new Int32Array(barrier),0,2);
    const states=await Promise.all(receipts);
    assert.deepEqual(states.map(x=>x.status).sort(),['not-applied','recorded']);
    const winner=states[0].status==='recorded'?site:other;
    assert.deepEqual(await resolveAlias(db,ns,cmd.slug),{status:'canonical',site:winner});
    assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM rehearsal_alias_event').get().n,1);
  });
}
