import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const source = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const publicId = 'fixture-recovery-public-001';
const liveKey = `live/${publicId}/index.html`;
const archive = generation => `history/${publicId}/${generation}/index.html`;
const guestUrl = `https://guest.fixture/i/${publicId}/`;
const sha = bytes => createHash('sha256').update(bytes, 'utf8').digest('hex');
const original = '<!doctype html><html lang="en"><head><title>Fictional local</title></head><body>Selected synthetic publication</body></html>';
const workerSource = `
  import { initialPublicationStatement, queuePublication, queueUnpublication, reconcileRestoredPublication, runPublicationJobs, PublicationError } from './publication.mjs';
  // The fixture uses only disposable native bindings; no outbound traffic.
  globalThis.fetch = async () => { throw new Error('Unexpected outbound request'); };
  const original = ${JSON.stringify(original)};
  export default {async fetch(request, env) {
    const mode = new URL(request.url).pathname;
    if (['/reconcile','/queue-publish','/queue-withdraw'].includes(mode)) {
      try {
        if(mode === '/reconcile') return Response.json(await reconcileRestoredPublication(env,{invitationId:'11111111-1111-4111-8111-111111111111',publicId:'fixture-recovery-public-001'}));
        const opts={env,ownerId:'fixture-owner',invitationId:'11111111-1111-4111-8111-111111111111',idempotencyKey:'fixture-restore-attempt'};
        const receipt=mode==='/queue-publish'
          ? await queuePublication({...opts,revisionId:'fixture-revision'})
          : await queueUnpublication(opts);
        return Response.json(receipt);
      } catch(error) {
        if(error instanceof PublicationError) return Response.json({error:error.code},{status:error.status});
        throw error;
      }
    }
    const render = ['/publish','/promote-next'].includes(mode) ? () => original : () => { throw new Error('Recovery must not render'); };
    if (mode === '/publish') {
      const now=Date.now(), expiresAt=now+3600000;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES(?,?,?)').bind('11111111-1111-4111-8111-111111111111','fixture-paid-order',now),
        initialPublicationStatement(env,{invitationId:'11111111-1111-4111-8111-111111111111',revisionId:'fixture-revision',orderId:'fixture-paid-order',expiresAt,now}),
      ]);
    } else if(mode === '/withdraw') {
      await queueUnpublication({env, ownerId:'fixture-owner', invitationId:'11111111-1111-4111-8111-111111111111', idempotencyKey:'fixture-withdrawal'});
    } else if(!['/retry','/retry-held-history','/retry-fail-history','/retry-fail-live','/promote-next'].includes(mode)) {
      return new Response('fixture only',{status:404});
    }
    if(mode.startsWith('/retry-')){
      const bucket=env.PUBLISHED_HTML;
      env={...env,PUBLISHED_HTML:{
        head:bucket.head.bind(bucket),put:bucket.put.bind(bucket),
        async get(key,...args){
          if(mode==='/retry-fail-live' && key.startsWith('live/')) throw new Error('Synthetic live read failure');
          if(mode==='/retry-fail-history' && key.startsWith('history/')) throw new Error('Synthetic archive read failure');
          if(mode==='/retry-held-history' && key.startsWith('history/')){
            const gate=await env.PAUSE.fetch('https://fixture.test/claim');
            if(!gate.ok)throw new Error('Synthetic gate unavailable');
          }
          return bucket.get(key,...args);
        },
      }};
    }
    return Response.json(await runPublicationJobs(env,{render,limit:1}));
  }};
`;

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise,resolve}; };
async function fixture(t, { withStatusApp = false } = {}) {
  const gate={arrived:deferred(),release:deferred()};
  const workers = [
    {name:'publication-fixture', compatibilityDate:'2026-12-01', modules:[
      {type:'ESModule',path:'worker.mjs',contents:workerSource},
      {type:'ESModule',path:'publication.mjs',contents:source('../workers/application/publication.mjs')},
    ], d1Databases:{DB:'fixture-publication-db'}, r2Buckets:{PUBLISHED_HTML:'fixture-publication-r2'},
    serviceBindings:{async PAUSE(request){
      if(new URL(request.url).pathname!=='/claim')return new Response(null,{status:404});
      gate.arrived.resolve();await gate.release.promise;return new Response(null,{status:204});
    }}},
    {name:'guest-fixture',compatibilityDate:'2026-12-01',modules:[
      {type:'ESModule',path:'delivery.mjs',contents:source('../workers/delivery/index.mjs')},
    ],r2Buckets:{PUBLISHED_HTML:'fixture-publication-r2'}},
  ];
  const outbound=[];
  if(withStatusApp){
    // Use the real unmodified application router and its existing test identity
    // adapter for this narrowly scoped owner status/QR contract. The actual
    // auth/payment routes are exercised separately by unchanged AT-B04/B06.
    const {outputFiles}=await build({
      stdin:{contents:`import {createApp} from './workers/application/index.mjs';
        export default createApp({getIdentity:async()=>({id:'fixture-owner',email:'owner@example.test',emailVerified:true})});`,
        resolveDir:fileURLToPath(new URL('..',import.meta.url))},
      bundle:true,write:false,platform:'browser',format:'esm',
      conditions:['workerd','worker','module'],external:['node:*','cloudflare:*'],
    });
    workers.push({name:'status-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
      modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
      bindings:{APP_ORIGIN:'https://localhost:8788',APP_ENV:'development',AUTH_LOCAL_DEV:'true'},
      d1Databases:{DB:'fixture-publication-db'},r2Buckets:{PUBLISHED_HTML:'fixture-publication-r2'},
      outboundService:'no-egress'});
    workers.push({name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
      script:'export default {fetch(request,env){return env.RECORD.fetch(request);}}',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}});
  }
  const mf = new Miniflare(convertV4MiniflareOptions({cf:false,workers}));
  t.after(async()=>{gate.release.resolve();await mf.dispose();assert.deepEqual(outbound,[]);});
  const db = await mf.getD1Database('DB','publication-fixture');
  const bucket = await mf.getR2Bucket('PUBLISHED_HTML','publication-fixture');
  const app = await mf.getWorker('publication-fixture');
  const guest = await mf.getWorker('guest-fixture');
  const statusApp = withStatusApp ? await mf.getWorker('status-fixture') : null;
  for (const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']) {
    const ddl = source('../workers/application/migrations/'+file).replace(/^\s*--.*$/gm,'');
    await db.batch(ddl.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const now=Date.now()-1000;
  await db.batch([
    db.prepare("INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES ('fixture-owner','Fictional person','owner@example.test',1,?,?)").bind(now,now),
    db.prepare("INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES ('11111111-1111-4111-8111-111111111111','fixture-owner',?,'fixture','{}',?,?)").bind(publicId,now,now),
    db.prepare("INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES ('fixture-revision','11111111-1111-4111-8111-111111111111',1,'{}',?)").bind(now),
    db.prepare("INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES ('fixture-paid-order','11111111-1111-4111-8111-111111111111','fixture-revision',100,'INR','cashfree_sandbox','synthetic-only','paid',?,?,?)").bind(now-1000,now+10000,now),
    db.prepare("INSERT INTO payment_captures VALUES ('fixture-capture','fixture-paid-order',100,'INR',?)").bind(now),
  ]);
  const call = async mode => {
    const response = await app.fetch('https://app.fixture'+mode);
    assert.equal(response.status,200,await response.clone().text());
    return response.json();
  };
  const job = generation => db.prepare('SELECT work_state,last_error,attempts FROM publication_jobs WHERE invitation_id=? AND generation=?').bind('11111111-1111-4111-8111-111111111111',generation).first();
  const observed = () => db.prepare('SELECT public_id,generation,revision_id,kind FROM publication_live WHERE invitation_id=?').bind('11111111-1111-4111-8111-111111111111').first();
  const due = generation => db.prepare('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=?').bind('11111111-1111-4111-8111-111111111111',generation).run();
  const exactObject = async key => {
    const value = await bucket.get(key);
    assert.ok(value,`missing fixture object: ${key}`);
    return {html:await value.text(),metadata:value.customMetadata,etag:value.httpEtag};
  };
  const bills = async () => {
    const counts = {};
    for (const table of ['invitations','revisions','payment_orders','payment_captures','entitlements','publication_jobs']) {
      counts[table] = await db.prepare('SELECT COUNT(*) AS n FROM '+table).first('n');
    }
    return counts;
  };
  return {db,bucket,app,guest,statusApp,call,job,observed,due,exactObject,bills,gate};
}

async function lostAcknowledgement(t, options) {
  const f=await fixture(t, options);
  // Abort the actual D1 observation transaction, after the native archive and live
  // R2 writes succeeded. Only the fictional test schema is fault-injected.
  await f.db.prepare(`CREATE TRIGGER injected_receipt_failure BEFORE INSERT ON publication_live
    BEGIN SELECT RAISE(ABORT,'fixture observation failure'); END;`).run();
  assert.deepEqual(await f.call('/publish'),{retry:1});
  assert.equal((await f.job(1)).work_state,'retry');
  assert.equal(await f.observed(),null);
  const live=await f.exactObject(liveKey),saved=await f.exactObject(archive(1));
  assert.equal(live.html,saved.html);
  assert.equal(live.metadata.sha256,sha(live.html));
  assert.deepEqual(live.metadata,saved.metadata);
  await f.db.prepare('DROP TRIGGER injected_receipt_failure').run();
  return {f,live,saved,financial:await f.bills()};
}

test('normal native publication creates one exact archive and live snapshot',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await f.call('/publish'),{done:1});
  const observed=await f.observed();
  assert.deepEqual(observed,{public_id:publicId,generation:1,revision_id:'fixture-revision',kind:'live'});
  const live=await f.exactObject(liveKey),saved=await f.exactObject(archive(1));
  assert.equal(live.html,saved.html);
  assert.deepEqual(live.metadata,saved.metadata);
  assert.equal(live.metadata.sha256,sha(live.html));
  const guest=await f.guest.fetch(guestUrl);
  assert.equal(guest.status,200);
  assert.equal(await guest.text(),live.html);
  const counts=await f.bills();
  assert.deepEqual(await f.call('/retry'),{});
  assert.deepEqual(await f.bills(),counts);
  assert.deepEqual(await f.exactObject(liveKey),live);
});

test('a lost D1 acknowledgement recovers only the unchanged archived artifact',async t=>{
  const {f,live,saved,financial}=await lostAcknowledgement(t);
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{done:1});
  assert.equal((await f.job(1)).work_state,'done');
  assert.equal((await f.observed()).generation,1);
  assert.deepEqual(await f.exactObject(liveKey),live);
  assert.deepEqual(await f.exactObject(archive(1)),saved);
  assert.deepEqual(await f.bills(),financial);
});

test('same-generation live bytes with a new self-consistent digest do not recover against different immutable history',async t=>{
  const {f,live,saved,financial}=await lostAcknowledgement(t);
  // Synthetic restore-corruption negative only: keep every identity field and
  // the genuine generation marker, but substitute different complete HTML
  // bytes and a correct hash of those bytes. Neither is an authorized publish.
  const wrong=live.html.replace('Selected synthetic publication','Different synthetic bytes');
  assert.notEqual(wrong,live.html);
  await f.bucket.put(liveKey,wrong,{customMetadata:{...live.metadata,sha256:sha(wrong)}});
  const corrupt=await f.exactObject(liveKey);
  assert.equal(corrupt.metadata.sha256,sha(corrupt.html));
  assert.notEqual(corrupt.metadata.sha256,saved.metadata.sha256);
  await f.due(1);
  const outcome=await f.call('/retry');
  assert.deepEqual(outcome,{retry:1});
  const held=await f.job(1);
  assert.equal(held.work_state,'retry');
  assert.equal(held.last_error,'recovery-history-conflict');
  assert.equal(await f.observed(),null);
  // Do not infer authority to restore old bytes or overwrite either object.
  assert.deepEqual(await f.exactObject(liveKey),corrupt);
  assert.deepEqual(await f.exactObject(archive(1)),saved);
  assert.deepEqual(await f.bills(),financial);
});

test('missing same-generation archive keeps recovery unresolved, with current live object intact',async t=>{
  const {f,live,financial}=await lostAcknowledgement(t);
  // Isolated incomplete-restore fixture only; never delete a real archive.
  await f.bucket.delete(archive(1));
  assert.equal(await f.bucket.head(archive(1)),null);
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{retry:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-missing');
  assert.equal(await f.observed(),null);
  assert.deepEqual(await f.exactObject(liveKey),live);
  assert.equal(await f.bucket.head(archive(1)),null);
  assert.deepEqual(await f.bills(),financial);
});

test('newer tombstone wins even if superseded old history is absent; late retry cannot restore access',async t=>{
  const {f,live,financial}=await lostAcknowledgement(t);
  // The acknowledged current R2 state is reconciled while queuing an authorized
  // newer withdrawal. Leave old retry not due until after the tombstone lands.
  await f.db.prepare("UPDATE publication_jobs SET next_attempt_at=? WHERE generation=1").bind(Date.now()+3600000).run();
  assert.deepEqual(await f.call('/withdraw'),{done:1});
  const denied=await f.exactObject(liveKey);
  assert.equal(denied.metadata.kind,'tombstone');
  assert.equal(denied.metadata.generation,'2');
  await f.bucket.delete(archive(1));
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{superseded:1});
  assert.equal((await f.job(1)).work_state,'superseded');
  assert.equal((await f.observed()).generation,2);
  assert.deepEqual(await f.exactObject(liveKey),denied);
  const response=await f.guest.fetch(guestUrl,{headers:{'If-None-Match':live.etag}});
  assert.equal(response.status,404);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const head=await f.guest.fetch(guestUrl,{method:'HEAD'});
  assert.equal(head.status,404);
  assert.deepEqual(await f.bills(),{...financial,publication_jobs:2});
});

test('mismatched recorded public ID blocks same-generation restore and both queue actions without remapping',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await f.call('/publish'),{done:1});
  assert.deepEqual(await f.call('/reconcile'),{generation:1,kind:'live'});
  const originalLive=await f.exactObject(liveKey);
  const originalHistory=await f.exactObject(archive(1));
  const financial=await f.bills();
  // The actual schema permits a standalone publication_live public_id. Simulate
  // an inconsistent restored row, not a legitimate owner/customer action.
  await f.db.prepare("UPDATE publication_live SET public_id=? WHERE invitation_id='11111111-1111-4111-8111-111111111111'").bind('fixture-different-public-002').run();
  const mismatched=await f.observed();
  assert.equal(mismatched.public_id,'fixture-different-public-002');
  async function expectGuard(mode) {
    const response=await f.app.fetch('https://app.fixture'+mode);
    assert.equal(response.status,409,await response.clone().text());
    assert.deepEqual(await response.json(),{error:'restore-public-id-mismatch'});
  }
  await expectGuard('/reconcile');
  await expectGuard('/queue-publish');
  await expectGuard('/queue-withdraw');
  assert.deepEqual(await f.observed(),mismatched);
  assert.deepEqual(await f.bills(),financial);
  assert.deepEqual(await f.exactObject(liveKey),originalLive);
  assert.deepEqual(await f.exactObject(archive(1)),originalHistory);
  const response=await f.guest.fetch(guestUrl);
  assert.equal(response.status,200);
  assert.equal(await response.text(),originalLive.html);
});

test('mismatched recorded public ID cannot be silently remapped even to a newer tombstone; correct older mapping still reconciles',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await f.call('/publish'),{done:1});
  const old=await f.exactObject(liveKey);
  assert.deepEqual(await f.call('/withdraw'),{done:1});
  const tombstone=await f.exactObject(liveKey);
  assert.equal(tombstone.metadata.kind,'tombstone');
  // Restore an older fictional D1 record with the wrong URL mapping. The intact
  // newer R2 tombstone must remain denied and must not certify the mismatched DB.
  await f.db.prepare("UPDATE publication_live SET public_id=?,generation=1,revision_id='fixture-revision',kind='live',expires_at=? WHERE invitation_id='11111111-1111-4111-8111-111111111111'")
    .bind('fixture-different-public-002',Number(old.metadata.expiresAt)).run();
  const mismatched=await f.observed();
  const response=await f.app.fetch('https://app.fixture/reconcile');
  assert.equal(response.status,409,await response.clone().text());
  assert.deepEqual(await response.json(),{error:'restore-public-id-mismatch'});
  assert.deepEqual(await f.observed(),mismatched);
  assert.deepEqual(await f.exactObject(liveKey),tombstone);
  assert.equal((await f.guest.fetch(guestUrl)).status,404);

  // Restore the fixture's original, independently known mapping; this is not a
  // runtime repair action. Existing legitimate newer-denial recovery still works.
  await f.db.prepare("UPDATE publication_live SET public_id=? WHERE invitation_id='11111111-1111-4111-8111-111111111111'").bind(publicId).run();
  assert.deepEqual(await f.call('/reconcile'),{generation:2,kind:'tombstone'});
  assert.deepEqual(await f.observed(),{public_id:publicId,generation:2,revision_id:null,kind:'tombstone'});
  assert.deepEqual(await f.exactObject(liveKey),tombstone);
  assert.equal((await f.guest.fetch(guestUrl,{method:'HEAD'})).status,404);
});

for(const issue of ['missing','conflict']) test('known same-generation history '+issue+' holds actual owner publication status and permanent QR, not independent guest bytes',async t=>{
  const {f,live}=await lostAcknowledgement(t,{withStatusApp:true});
  const root='https://localhost:8788/api/invitations/11111111-1111-4111-8111-111111111111';
  // A normal lost acknowledgement of exact bytes still has the existing
  // guest-visible state until separately reconciled.
  const originalStatus=await f.statusApp.fetch(root+'/publication');
  assert.equal(originalStatus.status,200,await originalStatus.clone().text());
  const originalReceipt=await originalStatus.json();
  assert.equal(originalReceipt.state,'live');
  assert.equal(originalReceipt.publicPath,'/i/'+publicId+'/');
  const originalQR=await f.statusApp.fetch(root+'/qr');
  assert.equal(originalQR.status,200,await originalQR.clone().text());
  assert.match(originalQR.headers.get('content-type'),/image\/svg\+xml/);
  await originalQR.body?.cancel();

  if(issue==='missing'){
    await f.bucket.delete(archive(1));
  }else{
    const wrong=live.html.replace('Selected synthetic publication','Different synthetic bytes');
    await f.bucket.put(liveKey,wrong,{customMetadata:{...live.metadata,sha256:sha(wrong)}});
  }
  const heldLive=await f.exactObject(liveKey);
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{retry:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-'+issue);
  const status=await f.statusApp.fetch(root+'/publication');
  const qr=await f.statusApp.fetch(root+'/qr');
  assert.deepEqual([status.status,qr.status],[409,409],
    'the actual application may not certify permanent status or offer a QR for known unverified recovery');
  for(const response of [status,qr]){
    assert.deepEqual(await response.json(),{error:'publication-recovery-unverified'});
    assert.match(response.headers.get('cache-control'),/no-store/);
  }
  assert.deepEqual(await f.exactObject(liveKey),heldLive);
  const guest=await f.guest.fetch(guestUrl);
  assert.equal(guest.status,200);
  assert.equal(await guest.text(),heldLive.html);

  // A genuine newer withdrawal is still allowed; no permanent link is issued.
  await f.db.prepare("UPDATE publication_jobs SET next_attempt_at=? WHERE generation=1").bind(Date.now()+3600000).run();
  assert.deepEqual(await f.call('/withdraw'),{done:1});
  const denied=await f.statusApp.fetch(root+'/publication');
  assert.equal(denied.status,200);
  const receipt=await denied.json();
  assert.equal(receipt.state,'unpublished');
  assert.equal(receipt.publicPath,null);
  const deniedQR=await f.statusApp.fetch(root+'/qr');
  assert.equal(deniedQR.status,404);
  assert.equal((await f.guest.fetch(guestUrl)).status,404);
});

const statusRoot='https://localhost:8788/api/invitations/11111111-1111-4111-8111-111111111111';
async function assertHeldStatus(f) {
  const status=await f.statusApp.fetch(statusRoot+'/publication'), qr=await f.statusApp.fetch(statusRoot+'/qr');
  const statuses=[status.status,qr.status];
  const body=await status.text(), qrBody=await qr.text();
  assert.deepEqual(statuses,[409,409],`status: ${body}; QR: ${qrBody.slice(0,120)}`);
  for(const [r,text] of [[status,body],[qr,qrBody]]){
    assert.deepEqual(JSON.parse(text),{error:'publication-recovery-unverified'});
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
}
test('known history hold survives an actual running lease and unrelated infrastructure error until exact history is verified',async t=>{
  const {f,live,saved}=await lostAcknowledgement(t,{withStatusApp:true});
  await f.bucket.delete(archive(1));
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{retry:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-missing');
  await assertHeldStatus(f);

  await f.due(1);
  assert.deepEqual(await f.call('/retry-fail-live'),{retry:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-missing');
  await assertHeldStatus(f);

  // Synthetic fixture reinstates the exact original archived bytes, never
  // authorization for an actual in-place repair or production restore.
  await f.bucket.put(archive(1),saved.html,{customMetadata:saved.metadata});
  await f.due(1);
  const running=f.call('/retry-held-history');
  try{
    const arrived=await Promise.race([f.gate.arrived.promise.then(()=>true),running.then(()=>false)]);
    assert.equal(arrived,true,'native claim must reach held archive read');
    assert.equal((await f.job(1)).work_state,'running');
    assert.equal((await f.job(1)).last_error,'recovery-history-missing');
    await assertHeldStatus(f);
    assert.deepEqual(await f.exactObject(liveKey),live);
  }finally{f.gate.release.resolve();await running;}
  assert.deepEqual(await running,{done:1});
  assert.equal((await f.job(1)).last_error,null);
  assert.equal((await f.job(1)).work_state,'done');
  const confirmed=await f.statusApp.fetch(statusRoot+'/publication');
  assert.equal(confirmed.status,200);
  assert.equal((await confirmed.json()).state,'live');
  const qr=await f.statusApp.fetch(statusRoot+'/qr');
  assert.equal(qr.status,200);await qr.body?.cancel();
  assert.deepEqual(await f.exactObject(liveKey),live);
});

test('known history hold survives a newer queued withdrawal until actual R2 tombstone and remains recorded for superseded job',async t=>{
  const {f,live}=await lostAcknowledgement(t,{withStatusApp:true});
  await f.bucket.delete(archive(1));
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{retry:1});
  await f.db.prepare("UPDATE publication_jobs SET next_attempt_at=? WHERE generation=1").bind(Date.now()+3600000).run();
  assert.equal((await f.app.fetch('https://app.fixture/queue-withdraw')).status,200);
  assert.equal((await f.job(2)).work_state,'queued');
  assert.deepEqual(await f.exactObject(liveKey),live);
  await assertHeldStatus(f);
  assert.equal((await f.guest.fetch(guestUrl)).status,200);
  await f.due(2);
  assert.deepEqual(await f.call('/retry'),{done:1});
  assert.equal((await f.exactObject(liveKey)).metadata.kind,'tombstone');
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{superseded:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-missing');
  const status=await f.statusApp.fetch(statusRoot+'/publication');
  assert.equal(status.status,200);
  assert.equal((await status.json()).state,'unpublished');
  assert.equal((await f.statusApp.fetch(statusRoot+'/qr')).status,404);
  assert.equal((await f.guest.fetch(guestUrl)).status,404);
});

for(const problem of ['malformed','unavailable']) test('known history '+problem+' fails owner status and QR closed without changing live bytes',async t=>{
  const {f,live}=await lostAcknowledgement(t,{withStatusApp:true});
  if(problem==='malformed'){
    await f.bucket.put(archive(1),live.html.replace('Selected synthetic publication','Broken synthetic archive'),{customMetadata:live.metadata});
  }
  await f.due(1);
  assert.deepEqual(await f.call(problem==='unavailable'?'/retry-fail-history':'/retry'),{retry:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-'+problem);
  await assertHeldStatus(f);
  assert.deepEqual(await f.exactObject(liveKey),live);
  assert.equal((await f.guest.fetch(guestUrl)).status,200);
});

test('known history hold survives a newer queued publication and only actual newer valid live promotion can certify the link',async t=>{
  const {f,live}=await lostAcknowledgement(t,{withStatusApp:true});
  await f.bucket.delete(archive(1));
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{retry:1});
  await f.db.prepare("UPDATE publication_jobs SET next_attempt_at=? WHERE generation=1").bind(Date.now()+3600000).run();
  assert.equal((await f.app.fetch('https://app.fixture/queue-publish')).status,200);
  assert.equal((await f.job(2)).work_state,'queued');
  assert.deepEqual(await f.exactObject(liveKey),live);
  await assertHeldStatus(f);
  await f.due(2);
  assert.deepEqual(await f.call('/promote-next'),{done:1});
  const newer=await f.exactObject(liveKey), archived=await f.exactObject(archive(2));
  assert.equal(newer.metadata.generation,'2');
  assert.equal(newer.metadata.kind,'live');
  assert.equal(newer.html,archived.html);
  assert.deepEqual(newer.metadata,archived.metadata);
  assert.notEqual(newer.etag,live.etag);
  await f.due(1);
  assert.deepEqual(await f.call('/retry'),{superseded:1});
  assert.equal((await f.job(1)).last_error,'recovery-history-missing');
  const status=await f.statusApp.fetch(statusRoot+'/publication');
  assert.equal(status.status,200);
  const receipt=await status.json();
  assert.equal(receipt.state,'live');
  assert.equal(receipt.liveGeneration,2);
  assert.equal(receipt.publicPath,'/i/'+publicId+'/');
  const qr=await f.statusApp.fetch(statusRoot+'/qr');
  assert.equal(qr.status,200);await qr.body?.cancel();
  assert.equal(await (await f.guest.fetch(guestUrl)).text(),newer.html);
});
