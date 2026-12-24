import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

const source = `
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
const details={staleConditionalRejected:0,staleWriteSucceeded:0,withheldEntitlementLiveAttempts:0};
export default {async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/__fixture/fence-evidence')return Response.json(details);
  if(path==='/__fixture/confirm-local-payment'&&request.method==='POST'){
    const {session}=await request.json();
    return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{
      method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session}),
    }),env,ctx);
  }
  const stage=request.headers.get('x-fixture-fence-stage');
  if(!stage)return fixture.fetch(request,env,ctx);
  if(path!=='/__fixture/run-publication'||request.method!=='POST'||
     !['live-cas','after-history'].includes(stage)) return new Response(null,{status:500});
  const headers=new Headers(request.headers);
  headers.delete('x-fixture-fence-stage');
  const storage=env.PUBLISHED_HTML;
  const pause=async(point,reqHeaders)=>{
    const reached=await env.HOLD.fetch('https://fixture.invalid/'+point,{headers:reqHeaders});
    if(!reached.ok)throw new Error('Fixture publication barrier not released');
  };
  const PUBLISHED_HTML={
    head:storage.head.bind(storage),get:storage.get.bind(storage),
    async put(key,value,opts){
      if(stage==='live-cas'&&key.startsWith('live/')){
        const ifMatch=opts.onlyIf.get('If-Match');
        if(!ifMatch)throw new Error('Expected conditional live replacement');
        await pause('live-cas',{'x-fixture-if-match':ifMatch});
        const written=await storage.put(key,value,opts);
        if(written===null)details.staleConditionalRejected++;
        else details.staleWriteSucceeded++;
        return written;
      }
      if(stage==='after-history'&&key.startsWith('live/'))details.withheldEntitlementLiveAttempts++;
      const written=await storage.put(key,value,opts);
      if(stage==='after-history'&&key.startsWith('history/')&&written){
        await pause('after-history',{'x-fixture-revision':opts.customMetadata.revisionId});
      }
      return written;
    },
  };
  return fixture.fetch(new Request(request,{headers}),{...env,PUBLISHED_HTML},ctx);
}};
`;

for (const laterAction of ['unpublish', 'publish']) test('direct owner native publication: newer ' + laterAction + ' wins a late CAS and final entitlement read can stop a selected revision', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid', CASHFREE_MODE: 'sandbox',
    CASHFREE_CLIENT_ID: 'local-checkout-fixture', CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
  };
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const first = { reached: deferred(), release: deferred() };
  const second = { reached: deferred(), release: deferred() };
  const outbound = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLISHED_HTML: 'live', PUBLIC_ASSETS: 'assets' },
      outboundService: 'no-egress',
      serviceBindings: { async HOLD(request) {
        const point = new URL(request.url).pathname;
        const barrier = { '/live-cas': first, '/after-history': second }[point];
        assert.ok(barrier);
        barrier.reached.resolve(point === '/live-cas' ? request.headers.get('x-fixture-if-match') : request.headers.get('x-fixture-revision'));
        await barrier.release.promise;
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
  t.after(async () => { first.release.resolve(); second.release.resolve(); await runtime.dispose(); assert.deepEqual(outbound, []); });
  const app = await runtime.getWorker('app-fixture');
  const guest = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const bucket = await runtime.getR2Bucket('PUBLISHED_HTML', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const migration = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = migration.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  async function waitFor(barrier, label) {
    let timer;
    try {
      return await Promise.race([barrier.reached.promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + ' did not reach the expected native write')), 10_000);
      })]);
    } finally { clearTimeout(timer); }
  }

  let cookie;
  function request(path, { method = 'GET', json, headers = {} } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return app.fetch(url, {
      method, redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(json ? { origin, 'content-type': 'application/json' } : {}), ...headers },
      ...(json ? { body: JSON.stringify(json) } : {}),
    });
  }
  const json = async (response, status) => {
    assert.equal(response.status, status);
    return response.json();
  };
  const post = (path, json, headers) => request(path, { method: 'POST', json, headers });
  const email = 'owner-fence@example.invalid', password = 'Fictional fence passphrase ' + randomBytes(12).toString('hex');
  const signup = await json(await post('/api/auth/sign-up/email', { name: 'Fictional owner', email, password }), 200);
  const mail = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email, email);
  const verify = await request(mail.url);
  assert.ok([302, 303].includes(verify.status));
  await verify.body?.cancel();
  const signedIn = await post('/api/auth/sign-in/email', { email, password });
  const header = signedIn.headers.getSetCookie().find(h => h.startsWith('__Secure-better-auth.session_token='));
  await json(signedIn, 200);
  assert.ok(header);
  cookie = header.split(';')[0];
  const identity = await json(await request('/api/auth/get-session'), 200);
  assert.equal(identity.user.id, signup.user.id);
  assert.equal(identity.user.emailVerified, true);

  const empty = await json(await post('/api/invitations', { templateId: 'naadu' }), 201);
  const path = '/api/invitations/' + empty.id;
  const status = () => request(path + '/publication').then(r => json(r, 200));
  const provider = () => request('/__fixture/evidence').then(r => json(r, 200));
  const evidence = () => request('/__fixture/fence-evidence').then(r => json(r, 200));
  const run = (stage) => post('/__fixture/run-publication', {}, stage ? { 'x-fixture-fence-stage': stage } : {}).then(r => json(r, 200));
  const rows = async table => (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
  const save = (row, title) => request(path, { method: 'PUT', json: {
    version: row.version, draft: { ...row.draft, title, eventDate: '2028-02-29' },
  } }).then(r => json(r, 200));
  const jobs = () => db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation').bind(empty.id).all().then(r => r.results);
  const nameA = 'Fictional published A', nameB = 'Fictional stale replacement B', nameC = 'Fictional C waiting for entitlement';
  const a = await save(empty, nameA);
  const order = await json(await post(path + '/orders', { customerPhone: '9000000000' }), 200);
  assert.ok(order.paymentSessionId.startsWith('local_'));
  const simulated = await post('/__fixture/confirm-local-payment', { session: order.paymentSessionId });
  assert.equal(simulated.status, 303);
  await simulated.body?.cancel();
  assert.equal((await json(await post('/api/orders/' + order.orderId, {}), 200)).entitled, true);
  await run();
  const published = await status();
  assert.equal(published.liveGeneration, 1);
  const guestPath = published.url;
  const publicRead = options => guest.fetch(origin + guestPath, options);
  const liveA = await publicRead();
  assert.equal(liveA.status, 200);
  const etag = liveA.headers.get('etag'), html = await liveA.text();
  assert.ok(etag && html.includes(nameA));
  const liveKey = 'live/' + published.publicId + '/index.html';
  const paidRows = await rows('payment_orders'), captureRows = await rows('payment_captures'), rights = await rows('entitlements');
  assert.deepEqual([paidRows.length, captureRows.length, rights.length], [1, 1, 1]);
  const providerBefore = await provider();
  const unavailable = async () => {
    for (const method of ['GET', 'HEAD']) {
      const response = await publicRead({ method, headers: { 'If-None-Match': etag } });
      assert.equal(response.status, 404);
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.equal(await response.text(), method === 'GET' ? 'Invitation not found.' : '');
    }
  };

  const b = await save(a, nameB);
  const old = await json(await post(path + '/publish', { idempotencyKey: 'owner-select-stale-B' }), 202);
  assert.deepEqual(old, { generation: 2, kind: 'live' });
  const aStillLive = await publicRead();
  assert.equal(await aStillLive.text(), html);
  const staleRun = run('live-cas');
  let winningObject, winningHtml, latestDraft = b;
  const assertWinning = async () => {
    if(laterAction === 'unpublish') return unavailable();
    const response = await publicRead({ headers: { 'If-None-Match': etag } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('etag'), winningObject.httpEtag);
    assert.equal(await response.text(), winningHtml);
  };
  try {
    assert.equal(await waitFor(first, 'stale B'), etag, 'the paused request already intends a conditional write based on A');
    const [, pendingB] = await jobs();
    assert.equal(pendingB.work_state, 'running');
    assert.ok(pendingB.lease_until > Date.now(), 'do not age or steal the working lease');
    if(laterAction === 'publish') latestDraft = await save(b, 'Fictional winning generation D');
    const newer = await json(await post(path + '/' + laterAction, { idempotencyKey: 'owner-current-' + laterAction }), 202);
    const winningKind = laterAction === 'publish' ? 'live' : 'tombstone';
    assert.deepEqual(newer, { generation: 3, kind: winningKind });
    await run();
    const current = await status();
    assert.equal(current.liveGeneration, 3);
    assert.equal(current.state, laterAction === 'publish' ? 'live' : 'unpublished');
    winningObject = await bucket.head(liveKey);
    assert.equal(winningObject.customMetadata.kind, winningKind);
    assert.equal(winningObject.customMetadata.generation, '3');
    if(laterAction === 'publish'){
      winningHtml = await (await publicRead()).text();
      assert.ok(winningHtml.includes(latestDraft.draft.title));
      assert.ok(!winningHtml.includes(nameB));
    }
    await assertWinning();
  } finally { first.release.resolve(); }
  await staleRun;
  assert.deepEqual(await evidence(), { staleConditionalRejected: 1, staleWriteSucceeded: 0, withheldEntitlementLiveAttempts: 0 });
  assert.equal((await bucket.head(liveKey)).etag, winningObject.etag);
  await assertWinning();
  assert.deepEqual((await jobs()).map(j => [j.generation, j.kind, j.work_state]),
    [[1, 'live', 'done'], [2, 'live', 'superseded'], [3, laterAction === 'publish' ? 'live' : 'tombstone', 'done']]);
  assert.deepEqual(await rows('entitlements'), rights, 'newer owner action did not revoke its synthetic paid record');

  const c = await save(latestDraft, nameC);
  assert.deepEqual(await json(await post(path + '/publish', { idempotencyKey: 'owner-select-later-C' }), 202),
    { generation: 4, kind: 'live' });
  const jobC = (await jobs()).at(-1);
  const stopBeforePromote = run('after-history');
  let withheld;
  try {
    assert.equal(await waitFor(second, 'selected C'), jobC.revision_id);
    assert.equal((await jobs()).at(-1).work_state, 'running');
    assert.ok(await bucket.head('history/' + published.publicId + '/4/index.html'), 'the selected C artifact has already been prepared');
    // Make the entitlement temporarily absent only in this isolated fixture.
    // There is no refund, operator action, or product retention rule in this test.
    withheld = await db.prepare('DELETE FROM entitlements WHERE invitation_id=? AND order_id=?').bind(empty.id, order.orderId).run();
    assert.equal(withheld.meta.changes, 1);
    await assertWinning();
  } finally { second.release.resolve(); }
  await stopBeforePromote;
  assert.equal(withheld.meta.changes, 1);
  const fenced = (await jobs()).at(-1);
  assert.equal(fenced.generation, 4);
  assert.equal(fenced.work_state, 'retry');
  assert.equal(fenced.last_error, 'entitlement-required');
  assert.deepEqual(await evidence(), { staleConditionalRejected: 1, staleWriteSucceeded: 0, withheldEntitlementLiveAttempts: 0 });
  assert.equal((await bucket.head(liveKey)).etag, winningObject.etag);
  await assertWinning();
  await db.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES (?,?,?)')
    .bind(rights[0].invitation_id, rights[0].order_id, rights[0].granted_at).run();
  assert.deepEqual(await rows('payment_orders'), paidRows);
  assert.deepEqual(await rows('payment_captures'), captureRows);
  assert.deepEqual(await rows('entitlements'), rights);
  assert.deepEqual(await provider(), providerBefore);
  assert.deepEqual(await json(await request(path), 200), c);
  await assertWinning();
});
