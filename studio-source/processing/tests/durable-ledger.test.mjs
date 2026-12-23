import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { openFixtureLedger } from './fixtures/durable-ledger.mjs';

const run = promisify(execFile);
const scope = { workspace:'fixture-studio',project:'fixture-project',event:'fixture-event' };
const profile = 'fixture-profile';
const job = { scope,sourceVersion:'fixture-photo-v1',operation:'fixture-index',profile };
const assets = ['fixture-result-a','fixture-result-b'];

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'shubhavele-phase7-fixture-'));
  let ledger = openFixtureLedger(join(dir,'ledger.sqlite'));
  t.after(async () => { ledger.close(); await rm(dir,{recursive:true,force:true}); });
  assert.equal(ledger.initialize(scope,'local',profile),true);
  return {
    path:join(dir,'ledger.sqlite'),
    get db(){ return ledger; },
    reopen(){ ledger.close(); ledger=openFixtureLedger(this.path); },
  };
}

async function fork(path,method,...args) {
  const url = new URL('./fixtures/durable-ledger.mjs',import.meta.url).href;
  const script = `import {openFixtureLedger} from ${JSON.stringify(url)};
    const [path,method,args] = process.argv.slice(1);
    const db=openFixtureLedger(path);
    try { console.log(JSON.stringify(db[method](...JSON.parse(args)) ?? null)); }
    finally { db.close(); }`;
  const { stdout } = await run(process.execPath,['--input-type=module','-e',script,path,method,JSON.stringify(args)]);
  return JSON.parse(stdout);
}

test('duplicate intake and exact completion retry produce a single receipt after database reopen', async t => {
  const f = await fixture(t);
  const route = f.db.current(scope);
  assert.equal(f.db.enqueue(job,route),'queued');
  assert.equal(f.db.enqueue(job,route),'existing');
  const { attempt } = f.db.claim(job,route,0,10);
  assert.equal(f.db.complete(job,route,attempt,assets,1),'recorded');
  f.reopen();
  assert.deepEqual(f.db.currentReceipt(job),{generation:0,attempt,assetIds:assets});
  assert.equal(f.db.claim(job,route,12,10),undefined);
  assert.equal(f.db.complete(job,route,attempt,assets,12),'replayed');
  assert.equal(f.db.complete(job,route,attempt,[assets[1]],12),'completion-conflict');
  assert.deepEqual(f.db.auditReceipt(job).assetIds,assets);
});

test('LP-29: local → hybrid → cloud → local, then AI off, fences old leases at every cutover', async t => {
  const f = await fixture(t);
  const initial = f.db.current(scope);
  assert.equal(f.db.enqueue(job,initial),'queued');
  const routes = [];
  for (const [n,next] of ['hybrid','cloud','local','disabled'].entries()) {
    const route = f.db.current(scope);
    const lease = f.db.claim(job,route,n,99);
    assert.equal(lease.attempt,n+1);
    routes.push({route,lease});
    assert.equal(f.db.advance(scope,n,next,profile),true);
    assert.equal(f.db.advance(scope,n,'cloud',profile),false);
    for (const {route:old,lease:{attempt}} of routes) {
      assert.equal(f.db.complete(job,old,attempt,assets,n+1),next==='disabled'?'disabled':'stale-generation');
    }
    assert.equal(f.db.currentReceipt(job),undefined);
  }
  assert.equal(f.db.claim(job,f.db.current(scope),5,8),undefined);
  assert.equal(f.db.enqueue(job,f.db.current(scope)),'disabled');
  assert.equal(f.db.advance(scope,4,'local',profile),false,'the fixture has no implicit re-enable');
  assert.equal(f.db.auditReceipt(job),undefined);
});

test('expired lease is rejected at its exact boundary and cannot overwrite a reclaimed attempt', async t => {
  const f = await fixture(t);
  const r = f.db.current(scope);
  assert.equal(f.db.enqueue(job,r),'queued');
  const first = f.db.claim(job,r,0,10);
  assert.equal(f.db.claim(job,r,9,8),undefined);
  assert.equal(f.db.complete(job,r,first.attempt,assets,10),'lease-lost');
  const second = f.db.claim(job,r,10,10);
  assert.equal(second.attempt,first.attempt+1);
  assert.equal(f.db.complete(job,r,first.attempt,assets,11),'lease-lost');
  assert.equal(f.db.complete(job,r,second.attempt,assets,11),'recorded');
});

test('wrong workspace, project, event and incompatible profile cannot write a receipt', async t => {
  const f = await fixture(t);
  const r = f.db.current(scope);
  f.db.enqueue(job,r);
  const lease = f.db.claim(job,r,0,10);
  for (const field of ['workspace','project','event']) {
    const foreign = { ...scope,[field]:'fixture-foreign' };
    f.db.initialize(foreign,'local',profile);
    assert.equal(f.db.complete(job,{...r,scope:foreign},lease.attempt,assets,1),'wrong-scope');
    const foreignJob = {...job,scope:foreign};
    assert.equal(f.db.currentReceipt(foreignJob),undefined);
  }
  assert.equal(f.db.complete(job,{...r,profile:'fixture-incompatible'},lease.attempt,assets,1),'incompatible-profile');
  assert.equal(f.db.auditReceipt(job),undefined);
  assert.equal(f.db.complete(job,r,lease.attempt,assets,1),'recorded');
});

test('independent processes contend for the lease and for a single exact completion', async t => {
  const f = await fixture(t);
  const r = f.db.current(scope);
  f.db.enqueue(job,r);
  const claims = (await Promise.all([fork(f.path,'claim',job,r,0,10),fork(f.path,'claim',job,r,0,10)])).filter(Boolean);
  assert.equal(claims.length,1);
  const a = claims[0].attempt;
  const outcomes = await Promise.all([fork(f.path,'complete',job,r,a,assets,1),fork(f.path,'complete',job,r,a,assets,1)]);
  assert.deepEqual(outcomes.sort(),['recorded','replayed']);
  assert.deepEqual(f.db.currentReceipt(job).assetIds,assets);
});

test('independent processes race cutover against completion without a current stale receipt', async t => {
  const f = await fixture(t);
  const r = f.db.current(scope);
  f.db.enqueue(job,r);
  const lease = f.db.claim(job,r,0,10);
  const [completion,cutover] = await Promise.all([
    fork(f.path,'complete',job,r,lease.attempt,assets,1),
    fork(f.path,'advance',scope,r.generation,'hybrid',profile),
  ]);
  assert.equal(cutover,true);
  assert.ok(['recorded','stale-generation'].includes(completion));
  assert.equal(f.db.currentReceipt(job),undefined);
  assert.equal(Boolean(f.db.auditReceipt(job)),completion==='recorded');
  assert.equal(f.db.complete(job,r,lease.attempt,assets,2),'stale-generation');
});

test('profile cutover preserves history but cannot expose or reuse the earlier profile', async t => {
  const f = await fixture(t);
  const r = f.db.current(scope);
  f.db.enqueue(job,r);
  const lease = f.db.claim(job,r,0,10);
  assert.equal(f.db.complete(job,r,lease.attempt,assets,1),'recorded');
  const otherProfile = 'fixture-other-profile';
  assert.equal(f.db.advance(scope,0,'hybrid',otherProfile),true);
  const updated = f.db.current(scope);
  assert.equal(f.db.currentReceipt(job),undefined);
  assert.deepEqual(f.db.auditReceipt(job).assetIds,assets);
  assert.equal(f.db.enqueue(job,updated),'incompatible-profile');
  const other = {...job,profile:otherProfile};
  assert.equal(f.db.currentReceipt(other),undefined);
  assert.equal(f.db.enqueue(other,updated),'queued');
  assert.equal(f.db.claim(other,updated,2,10).generation,1);
});
