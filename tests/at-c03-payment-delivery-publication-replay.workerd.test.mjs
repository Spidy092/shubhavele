import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const gateway = 'https://gateway.fixture.invalid';
const key = 'local-checkout-fixture-secret';
const root = fileURLToPath(new URL('..', import.meta.url));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const source = `
import app from "./workers/application/index.mjs";
import {checkoutFixture} from "./tests/fixtures/checkout-provider.workerd.mjs";
const fixture=checkoutFixture(app);
const writes={history:0,live:0,lostLiveReceipt:0};
export default {async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==="/__fixture/publication-writes")return Response.json(writes);
  if(path==="/__fixture/confirm-local-payment"&&request.method==="POST"){
    const {session}=await request.json();
    return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+"/__fixture/pay",{
      method:"POST",headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session}),
    }),env,ctx);
  }
  const headers=new Headers(request.headers);
  const gate=headers.get("x-fixture-replay-barrier");
  const oldActive=headers.get("x-fixture-old-active-receipt")==="1";
  const lose=headers.get("x-fixture-lose-live-receipt")==="1";
  headers.delete("x-fixture-replay-barrier"); headers.delete("x-fixture-old-active-receipt");
  headers.delete("x-fixture-lose-live-receipt");
  if(gate||oldActive){
    if(request.method!=="POST" || (gate&&(!["one","two"].includes(gate)||path!=="/api/webhooks/cashfree")) ||
       (oldActive&&!path.startsWith("/api/orders/")))return new Response(null,{status:500});
    const db=env.DB;
    // Preserve the native D1 adapter shape for the ordinary authenticated path.
    env={...env,DB:{batch:db.batch.bind(db),exec:db.exec.bind(db),prepare(sql){
      const stmt=db.prepare(sql);
      if(oldActive&&sql.startsWith("UPDATE payment_orders SET state='active',provider_order_id=?,")){
        return {bind(...values){const bound=stmt.bind(...values);return {async run(){
          const ready=await env.BARRIER.fetch("https://fixture.invalid/old-active");
          if(!ready.ok)throw new Error("Fixture old ACTIVE barrier did not release");
          return bound.run();
        }};}};
      }
      if(!gate||sql!=="SELECT order_id FROM payment_captures WHERE provider_payment_id=?")return stmt;
      return {bind(...values){const bound=stmt.bind(...values);return {async first(...args){
        const result=await bound.first(...args);
        if(!result){
          const ready=await env.BARRIER.fetch("https://fixture.invalid/verified/"+gate);
          if(!ready.ok)throw new Error("Fixture replay barrier did not release");
        }
        return result;
      }};}};
    }}};
  }
  if(path==="/__fixture/run-publication"||path.endsWith("/publication")){
    const bucket=env.PUBLISHED_HTML;
    env={...env,PUBLISHED_HTML:{head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),async put(k,...opts){
      const stage=k.split("/")[0];
      if(stage==="history"||stage==="live")writes[stage]++;
      const object=await bucket.put(k,...opts);
      if(lose&&stage==="live"&&object){writes.lostLiveReceipt++;throw new Error("Fixture interrupted after native live write");}
      return object;
    }}};
  }
  return fixture.fetch(new Request(request,{headers}),env,ctx);
}};
`;

test('AT-C03 valid webhook replay converges with owner recheck and recovers a lost live-write receipt', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    TEST_GATEWAY_ORIGIN: gateway, CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
    CASHFREE_CLIENT_SECRET: key, PAYMENT_PRICE_PAISA: '12345',
  };
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const arrivals = [], outbound = [], bothReached = deferred(), release = deferred();
  const oldActiveReached = deferred(), releaseOldActive = deferred();
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLISHED_HTML: 'live', PUBLIC_ASSETS: 'assets' },
      outboundService: 'no-egress',
      serviceBindings: { async BARRIER(request) {
        const stage = new URL(request.url).pathname;
        if (stage === '/old-active') {
          oldActiveReached.resolve();
          await releaseOldActive.promise;
        } else {
          arrivals.push(stage);
          if (arrivals.length === 2) bothReached.resolve();
          await release.promise;
        }
        return new Response(null, { status: 204 });
      } },
    },
    {
      name: 'guest-fixture', compatibilityDate: '2026-12-10',
      modules: [{ type: 'ESModule', path: 'delivery.mjs',
        contents: await readFile(new URL('../workers/delivery/index.mjs', import.meta.url), 'utf8') }],
      r2Buckets: { PUBLISHED_HTML: 'live' }, outboundService: 'no-egress',
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request,env) { return env.RECORD.fetch(request); } }',
      serviceBindings: { RECORD(request) {
        outbound.push(new URL(request.url).hostname);
        return new Response(null, { status: 502 });
      } },
    },
  ] }));
  t.after(async () => { release.resolve(); releaseOldActive.resolve(); await runtime.dispose(); assert.deepEqual(outbound, []); });
  const app = await runtime.getWorker('app-fixture');
  const delivery = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const migration = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = migration.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  let owner;
  function request(path, { method = 'GET', json, raw, headers = {}, withOwner = true } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return app.fetch(url, {
      method, redirect: 'manual', headers: {
        ...(withOwner && owner ? { cookie: owner } : {}), ...(method === 'POST' || method === 'PUT' ? { origin } : {}),
        ...(json || raw ? { 'content-type': 'application/json' } : {}), ...headers,
      },
      ...(json ? { body: JSON.stringify(json) } : raw ? { body: raw } : {}),
    });
  }
  const json = async (response, status) => {
    assert.equal(response.status, status);
    return response.json();
  };
  const post = (path, json, headers) => request(path, { method: 'POST', json, headers });
  const rows = async table => (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
  const counts = async () => (await Promise.all(['payment_orders', 'payment_captures', 'entitlements', 'publication_jobs'].map(rows))).map(a => a.length);
  const provider = () => request('/__fixture/evidence').then(r => json(r, 200));
  const writes = () => request('/__fixture/publication-writes').then(r => json(r, 200));
  const email = 'owner-c03@example.invalid';
  const password = 'Fictional publication payment passphrase ' + randomBytes(12).toString('hex');
  const signup = await json(await post('/api/auth/sign-up/email', { name: 'Fictional owner', email, password }), 200);
  const mail = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email, email);
  const verification = await request(mail.url);
  assert.ok([302, 303].includes(verification.status));
  await verification.body?.cancel();
  const signedIn = await post('/api/auth/sign-in/email', { email, password });
  const session = signedIn.headers.getSetCookie().find(item => item.startsWith('__Secure-better-auth.session_token='));
  await json(signedIn, 200);
  assert.ok(session);
  owner = session.split(';')[0];
  const identity = await json(await request('/api/auth/get-session'), 200);
  assert.equal(identity.user.id, signup.user.id);
  assert.equal(identity.user.emailVerified, true);

  const empty = await json(await post('/api/invitations', { templateId: 'naadu' }), 201);
  const path = '/api/invitations/' + empty.id;
  const selectedTitle = 'Fictional exact purchased invitation';
  const privateTitle = 'Fictional later private draft not purchased';
  const save = (row, title) => request(path, { method: 'PUT', json: {
    version: row.version, draft: { ...row.draft, title, eventDate: '2028-02-29' },
  } }).then(r => json(r, 200));
  const selected = await save(empty, selectedTitle);
  const order = await json(await post(path + '/orders', { customerPhone: '9000000000' }), 200);
  assert.equal(order.status, 'active');
  assert.equal(order.entitled, false);
  assert.ok(order.paymentSessionId.startsWith('local_'));
  const unsent = await save(selected, privateTitle);
  const pathOrder = '/api/orders/' + order.orderId;
  assert.equal((await json(await request(pathOrder), 200)).status, 'active');
  const earlierStatus = post(pathOrder, {}, { 'x-fixture-old-active-receipt': '1' });
  let activeTimer;
  try {
    await Promise.race([oldActiveReached.promise, new Promise((_, reject) => {
      activeTimer = setTimeout(() => reject(new Error('The ordinary unpaid provider read did not reach its guarded active-state write')), 10_000);
    })]);
    assert.deepEqual(await provider(), { creates: 1, confirmations: 0, statusReads: 1, captureReads: 0 });
  } finally { clearTimeout(activeTimer); }
  const confirmation = await post('/__fixture/confirm-local-payment', { session: order.paymentSessionId });
  assert.equal(confirmation.status, 303);
  await confirmation.body?.cancel();
  const success = await json(await request('/__fixture/delayed-notice?order=' + order.orderId), 200);
  assert.equal(success.data.order.order_id, order.orderId);
  const earlierFailure = {
    type: 'PAYMENT_FAILED_WEBHOOK',
    data: { order: success.data.order, payment: {
      ...success.data.payment, cf_payment_id: Number(success.data.payment.cf_payment_id) + 1000,
      payment_status: 'FAILED', is_captured: false,
    } },
  };
  const firstNoticeAt = Date.now() - 1000;
  function signed(event, timestamp, gate) {
    const raw = JSON.stringify(event), sentAt = String(timestamp);
    return request('/api/webhooks/cashfree', { method: 'POST', withOwner: false, raw, headers: {
      'x-webhook-timestamp': sentAt,
      'x-webhook-signature': createHmac('sha256', key).update(sentAt).update(raw).digest('base64'),
      ...(gate ? { 'x-fixture-replay-barrier': gate } : {}),
    } });
  }

  const first = signed(success, firstNoticeAt + 1000, 'one');
  const second = signed(success, firstNoticeAt + 1000, 'two');
  let timer;
  try {
    await Promise.race([bothReached.promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Both valid notifications must independently reach the native unrecorded-capture read')), 10_000);
    })]);
    assert.deepEqual(arrivals.slice().sort(), ['/verified/one', '/verified/two']);
    assert.deepEqual(await counts(), [1, 0, 0, 0], 'neither signed notification has settled the capture yet');
    assert.deepEqual(await json(await signed(earlierFailure, firstNoticeAt), 200), { received: true, ignored: 'not_success_event' });
    assert.deepEqual(await counts(), [1, 0, 0, 0]);
    // Elapse only the previous provider and public-check delays in the fixture.
    await db.batch([
      db.prepare('UPDATE payment_orders SET last_checked_at=0 WHERE id=?').bind(order.orderId),
      db.prepare('UPDATE reconciliation_cooldowns SET available_at=0 WHERE order_id=?').bind(order.orderId),
    ]);
    const reconciled = await json(await post(pathOrder, {}), 200);
    assert.equal(reconciled.status, 'paid');
    assert.equal(reconciled.entitled, true);
    assert.equal(reconciled.revisionId, order.revisionId);
    assert.deepEqual(await counts(), [1, 1, 1, 1], 'normal owner recheck settled the same verified capture while both callbacks waited');
    // A provider ACTIVE observation made before capture is now allowed to
    // finish its guarded D1 write. It cannot undo the later paid result.
    releaseOldActive.resolve();
    const lateActive = await json(await earlierStatus, 200);
    assert.equal(lateActive.status, 'paid');
    assert.equal(lateActive.entitled, true);
    assert.equal(lateActive.paymentSessionId, null);
  } finally {
    clearTimeout(timer);
    releaseOldActive.resolve();
    release.resolve();
  }
  const accepted = await Promise.all([first, second].map(async r => json(await r, 200)));
  for (const response of accepted) assert.deepEqual(response, { received: true, verified: true });
  assert.deepEqual(await counts(), [1, 1, 1, 1]);
  const paidRows = await rows('payment_orders');
  assert.equal(paidRows[0].state, 'paid');
  assert.equal(paidRows[0].payment_session_id, null);
  assert.deepEqual(await json(await signed(earlierFailure, firstNoticeAt), 200), { received: true, ignored: 'not_success_event' });
  assert.deepEqual(await json(await signed(success, firstNoticeAt + 1000), 200), { received: true, duplicate: true });
  assert.deepEqual(await rows('payment_orders'), paidRows, 'older failure and success replay cannot regress paid');
  const providerBeforePublication = await provider();
  assert.deepEqual(providerBeforePublication, { creates: 1, confirmations: 1, statusReads: 4, captureReads: 3 });
  assert.deepEqual(await counts(), [1, 1, 1, 1]);

  const [beforeJob] = await rows('publication_jobs');
  assert.equal(beforeJob.revision_id, order.revisionId);
  assert.equal(beforeJob.generation, 1);
  const publicId = await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(empty.id).first('public_id');
  const guestPath = '/i/' + publicId + '/';
  const guest = () => delivery.fetch(origin + guestPath);
  const waiting = await guest();
  assert.equal(waiting.status, 404);
  await waiting.body?.cancel();
  const stateBefore = async () => Promise.all(['payment_orders', 'payment_captures', 'entitlements', 'revisions'].map(rows));
  const durable = await stateBefore();
  const interrupted = await post('/__fixture/run-publication', {}, { 'x-fixture-lose-live-receipt': '1' });
  await json(interrupted, 200);
  assert.deepEqual(await writes(), { history: 1, live: 1, lostLiveReceipt: 1 });
  const [retryJob] = await rows('publication_jobs');
  assert.equal(retryJob.generation, beforeJob.generation);
  assert.equal(retryJob.revision_id, beforeJob.revision_id);
  assert.equal(retryJob.work_state, 'retry');
  assert.equal(retryJob.last_error, 'publication-infrastructure-error');
  assert.deepEqual(await rows('publication_live'), [], 'D1 has not observed the successful live write yet');
  const visible = await guest();
  assert.equal(visible.status, 200);
  const originalBytes = await visible.text(), etag = visible.headers.get('etag');
  assert.ok(etag && originalBytes.includes(selectedTitle));
  assert.ok(!originalBytes.includes(privateTitle));

  const elapsed = await db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=1 AND work_state='retry'")
    .bind(empty.id).run();
  assert.equal(elapsed.meta.changes, 1, 'only the selected worker retry delay elapses');
  await json(await post('/__fixture/run-publication', {}), 200);
  assert.deepEqual(await writes(), { history: 1, live: 1, lostLiveReceipt: 1 }, 'replay observes the same native R2 object without rerendering or rewriting');
  const [finished] = await rows('publication_jobs');
  assert.deepEqual({ state: finished.work_state, generation: finished.generation, revision: finished.revision_id,
    attempts: finished.attempts, error: finished.last_error },
  { state: 'done', generation: 1, revision: beforeJob.revision_id, attempts: 2, error: null });
  const observation = await db.prepare('SELECT public_id,generation,revision_id FROM publication_live WHERE invitation_id=?').bind(empty.id).first();
  assert.deepEqual(observation, { public_id: publicId, generation: 1, revision_id: beforeJob.revision_id });
  const recovered = await guest();
  assert.equal(recovered.status, 200);
  assert.equal(recovered.headers.get('etag'), etag);
  assert.equal(await recovered.text(), originalBytes);
  assert.deepEqual(await json(await request(path), 200), unsent);
  assert.deepEqual(await stateBefore(), durable);
  assert.deepEqual(await provider(), providerBeforePublication);
  assert.deepEqual(await counts(), [1, 1, 1, 1]);
  const publishedBucket = await runtime.getR2Bucket('PUBLISHED_HTML', 'app-fixture');
  const contents = await publishedBucket.list();
  assert.deepEqual(contents.objects.map(object => object.key).sort(), [
    'history/' + publicId + '/1/index.html', 'live/' + publicId + '/index.html',
  ]);
});
