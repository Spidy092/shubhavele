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
    const render = ['/publish','/publish-held-live','/promote-next'].includes(mode) ? () => original : () => { throw new Error('Recovery must not render'); };
    if (['/publish','/publish-held-live'].includes(mode)) {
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
    if(mode==='/publish-held-live'){
      // Only this disposable scenario: pause the exact native live conditional
      // PUT after history is durably prepared, without replacing any writes.
      const bucket=env.PUBLISHED_HTML;
      env={...env,PUBLISHED_HTML:{
        get:bucket.get.bind(bucket),head:bucket.head.bind(bucket),
        async put(key,value,options){
          if(key.startsWith('live/')){
            const gate=await env.PAUSE.fetch('https://fixture.test/claim');
            if(!gate.ok)throw new Error('Synthetic gate unavailable');
          }
          return bucket.put(key,value,options);
        },
      }};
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


async function readReceipt(bucket,key) {
 const obj=await bucket.get(key), head=await bucket.head(key);
 assert.ok(obj&&head);
 const html=await obj.text(), uploaded=obj.uploaded;
 assert.ok(uploaded instanceof Date&&Number.isSafeInteger(uploaded.getTime()));
 assert.equal(head.uploaded.getTime(),uploaded.getTime());
 assert.equal(head.httpEtag,obj.httpEtag);
 assert.equal(typeof obj.version,'string');assert.ok(obj.version.length);
 assert.equal(head.version,obj.version);
 assert.deepEqual(head.customMetadata,obj.customMetadata);
 assert.equal(obj.customMetadata.sha256,sha(html));
 return {uploaded:uploaded.getTime(),version:obj.version,etag:obj.httpEtag,metadata:obj.customMetadata,html};
}

test('C07 technical receipt: actual live-upload identity survives lost acknowledgement until newer generation replaces it',async t=>{
 const f=await fixture(t);
 const pause=()=>new Promise(r=>setTimeout(r,60));
 const observed=()=>f.db.prepare("SELECT generation,revision_id,kind,observed_at FROM publication_live WHERE invitation_id='11111111-1111-4111-8111-111111111111'").first();
 // Existing disposable D1 fault seam: the actual native R2 write succeeds,
 // then the observation transaction fails. No live service/customer/provider.
 await f.db.prepare(`CREATE TRIGGER injected_receipt_failure BEFORE INSERT ON publication_live
 BEGIN SELECT RAISE(ABORT,'fixture observation failure'); END;`).run();
 const pending=f.call('/publish-held-live');
 await Promise.race([f.gate.arrived.promise,pending.then(()=>{throw new Error('did not hold native live promotion')})]);
 const archiveBefore=await readReceipt(f.bucket,archive(1));
 assert.equal(archiveBefore.metadata.generation,'1');
 assert.equal(await f.bucket.head(liveKey),null);
 const beforeGuest=await f.guest.fetch(guestUrl);assert.equal(beforeGuest.status,404);await beforeGuest.body?.cancel();
 await pause();f.gate.release.resolve();
 assert.deepEqual(await pending,{retry:1});
 assert.equal(await observed(),null);assert.equal((await f.job(1)).work_state,'retry');
 const firstLive=await readReceipt(f.bucket,liveKey);
 assert.deepEqual(firstLive.metadata,archiveBefore.metadata);
 assert.equal(firstLive.html,archiveBefore.html);
 assert.equal(firstLive.metadata.revisionId,'fixture-revision');
 assert.equal(firstLive.metadata.kind,'live');
 assert.ok(firstLive.uploaded>archiveBefore.uploaded,'history was prepared earlier, not proof of first live success');
 assert.notEqual(firstLive.version,archiveBefore.version,'distinct stored object uploads');
 const firstGuest=await f.guest.fetch(guestUrl);assert.equal(firstGuest.status,200);assert.equal(await firstGuest.text(),firstLive.html);
 assert.deepEqual(await readReceipt(f.bucket,archive(1)),archiveBefore);
 const financial=await f.bills();
 await f.db.prepare('DROP TRIGGER injected_receipt_failure').run();
 await pause();await f.due(1);
 assert.deepEqual(await f.call('/retry'),{done:1});
 const recovered=await observed();
 assert.equal(recovered.generation,1);assert.equal(recovered.revision_id,'fixture-revision');
 assert.ok(recovered.observed_at>firstLive.uploaded,'D1 observation is later than original actual live write');
 assert.deepEqual(await readReceipt(f.bucket,liveKey),firstLive,'recovery uses exact original live object without rewriting even upload/version fields');
 assert.deepEqual(await readReceipt(f.bucket,archive(1)),archiveBefore);
 assert.deepEqual(await f.bills(),financial);
 await pause();
 // Use the existing ordinary owner queue/promotion, not a direct fixture overwrite.
 const queued=await f.call('/queue-publish');assert.equal(queued.generation,2);
 assert.deepEqual(await f.call('/promote-next'),{done:1});
 const latest=await readReceipt(f.bucket,liveKey),latestD1=await observed();
 assert.equal(latest.metadata.generation,'2');assert.equal(latestD1.generation,2);
 assert.ok(latest.uploaded>firstLive.uploaded);assert.notEqual(latest.version,firstLive.version);
 assert.notEqual(latest.etag,firstLive.etag);assert.notEqual(latest.metadata.sha256,firstLive.metadata.sha256);
 assert.ok(latestD1.observed_at>recovered.observed_at);
 assert.deepEqual(await readReceipt(f.bucket,archive(1)),archiveBefore,'generation-one immutable archive is still preparation receipt, not live timestamp');
 assert.notEqual((await f.bucket.head(archive(1))).uploaded.getTime(),firstLive.uploaded);
 const secondGuest=await f.guest.fetch(guestUrl);assert.equal(secondGuest.status,200);assert.equal(await secondGuest.text(),latest.html);
 const listed=await f.bucket.list({prefix:'history/'+publicId+'/'});
 assert.deepEqual(listed.objects.map(o=>o.key).sort(),[archive(1),archive(2)]);
 assert.deepEqual(await f.bills(),{...financial,publication_jobs:2});
 console.log('C07 local technical receipt times',JSON.stringify({archivePrepared:archiveBefore.uploaded,firstLiveUploaded:firstLive.uploaded,firstLiveRecoveredWithoutRewrite:true,d1LaterObserved:recovered.observed_at,latestLiveUploaded:latest.uploaded,latestD1Observed:latestD1.observed_at,archiveAndFirstLiveEtagEqual:archiveBefore.etag===firstLive.etag,oldLiveTimeNotAvailableFromCurrentLiveOrArchive:true}));
});
