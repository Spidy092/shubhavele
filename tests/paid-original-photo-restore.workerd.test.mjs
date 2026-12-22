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
const cover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC', 'base64');
const wrapper = `
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture = checkoutFixture(app);
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'POST' && new URL(request.url).pathname === '/__fixture/confirm-local-payment') {
      const {session} = await request.json();
      // Direct same-isolate fixture dispatch; this never calls an external service.
      const payment = new Request(env.TEST_GATEWAY_ORIGIN + '/__fixture/pay', {
        method: 'POST', headers: {origin: env.TEST_GATEWAY_ORIGIN}, body: new URLSearchParams({session}),
      });
      return fixture.fetch(payment, env, ctx);
    }
    return fixture.fetch(request, env, ctx);
  },
};`;

test('restoring an original paid cover lets the owner retry the same publication without promoting later private edits', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
    CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
    TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid', PUBLIC_ASSET_ORIGIN: 'https://assets.fixture.invalid',
    MAX_UPLOAD_BYTES: '500000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '3',
  };
  const { outputFiles } = await build({
    stdin: { contents: wrapper, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const egress = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLISHED_HTML: 'live', PUBLIC_ASSETS: 'derivatives' },
      outboundService: 'no-egress',
    },
    {
      name: 'guest-fixture', compatibilityDate: '2026-12-10',
      modules: [{ type: 'ESModule', path: 'delivery.mjs',
        contents: await readFile(new URL('../workers/delivery/index.mjs', import.meta.url), 'utf8') }],
      r2Buckets: { PUBLISHED_HTML: 'live' }, outboundService: 'no-egress',
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
      serviceBindings: { RECORD(request) {
        egress.push(new URL(request.url).hostname);
        return new Response(null, { status: 502 });
      } },
    },
  ] }));
  t.after(async () => {
    await runtime.dispose();
    assert.deepEqual(egress, []);
  });
  const worker = await runtime.getWorker('app-fixture');
  const guestWorker = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const drafts = await runtime.getR2Bucket('DRAFTS', 'app-fixture');
  const derivatives = await runtime.getR2Bucket('PUBLIC_ASSETS', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  let cookie;
  function request(path, { method = 'GET', json, photo } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return worker.fetch(url, {
      method, redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}), ...(['GET', 'HEAD'].includes(method) ? {} : { origin }),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(photo ? { 'content-type': 'image/png' } : {}),
      },
      ...(json ? { body: JSON.stringify(json) } : photo ? { body: photo } : {}),
    });
  }
  const guest = path => guestWorker.fetch(new URL(path, origin), { redirect: 'manual' });
  const json = async (response, status) => {
    assert.equal(response.status, status);
    return response.json();
  };
  const post = (path, json) => request(path, { method: 'POST', json });
  const email = 'paid-cover-owner@example.invalid';
  const password = 'Fictional paid-cover passphrase ' + randomBytes(12).toString('hex');
  const signup = await json(await post('/api/auth/sign-up/email', { name: 'Fictional owner', email, password }), 200);
  const mail = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email, email);
  const verification = await request(mail.url);
  assert.ok([302, 303].includes(verification.status));
  await verification.body?.cancel();
  const signedIn = await post('/api/auth/sign-in/email', { email, password });
  const header = signedIn.headers.getSetCookie().find(h => h.startsWith('__Secure-better-auth.session_token='));
  await json(signedIn, 200);
  assert.ok(header);
  cookie = header.split(';')[0];
  const session = await json(await request('/api/auth/get-session'), 200);
  assert.equal(session.user.id, signup.user.id);
  assert.equal(session.user.emailVerified, true);

  const blank = await json(await post('/api/invitations', { templateId: 'naadu' }), 201);
  const path = '/api/invitations/' + blank.id;
  const preview = '/preview/' + blank.id + '/';
  const photo = await json(await request(path + '/uploads', { method: 'POST', photo: cover }), 201);
  const save = (draft, updates) => request(path, {
    method: 'PUT', json: { version: draft.version, draft: { ...draft.draft, ...updates } },
  });
  const purchasedTitle = 'Fictional purchased invitation with its original cover';
  const laterTitle = 'Fictional later private edit must not become live';
  const chosen = await json(await save(blank, {
    title: purchasedTitle, eventDate: '2028-02-29', coverImageAssetId: photo.id, coverImageAlt: 'Original fictional cover',
  }), 200);
  const open = await json(await post(path + '/orders', { customerPhone: '9000000000' }), 200);
  assert.equal(open.status, 'active');
  assert.equal(open.entitled, false);
  assert.ok(open.paymentSessionId.startsWith('local_'));
  const simulated = await post('/__fixture/confirm-local-payment', { session: open.paymentSessionId });
  assert.equal(simulated.status, 303, 'only the in-memory fixture confirms');
  await simulated.body?.cancel();
  const paid = await json(await post('/api/orders/' + open.orderId, {}), 200);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.entitled, true);
  assert.equal(paid.revisionId, open.revisionId);
  assert.equal(paid.paymentSessionId, null);
  const evidence = async () => json(await request('/__fixture/evidence'), 200);
  const provider = await evidence();
  assert.deepEqual(provider, { creates: 1, confirmations: 1, statusReads: 1, captureReads: 1 });

  const paidPath = preview + 'checkout/' + open.orderId;
  const paidPreview = await (await request(paidPath)).text();
  assert.ok(paidPreview.includes(purchasedTitle) && paidPreview.includes(photo.url));
  const publicId = await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(blank.id).first('public_id');
  const guestPath = '/i/' + publicId + '/';
  const originalRows = async table => (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
  const originalOrder = await originalRows('payment_orders');
  const originalEntitlement = await originalRows('entitlements');
  const originalCapture = await originalRows('payment_captures');
  const originalRevision = await originalRows('revisions');
  for (const rows of [originalOrder, originalEntitlement, originalCapture, originalRevision]) assert.equal(rows.length, 1);
  assert.equal(originalRevision[0].draft_version, chosen.version);
  const job = async () => db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(blank.id).first();
  const beforeJob = await job();
  assert.equal(beforeJob.generation, 1);
  assert.equal(beforeJob.revision_id, paid.revisionId);
  assert.equal(beforeJob.work_state, 'queued');

  const key = await db.prepare('SELECT storage_key FROM media WHERE id=?').bind(photo.id).first('storage_key');
  const original = await drafts.get(key);
  assert.ok(original);
  const originalBytes = Buffer.from(await original.arrayBuffer());
  assert.deepEqual(originalBytes, cover);
  const restoreMetadata = { httpMetadata: original.httpMetadata, customMetadata: original.customMetadata };
  // Only the disposable owned bucket loses and later regains the exact original.
  await drafts.delete(key);
  await json(await post('/__fixture/run-publication', {}), 200);
  const statusPath = path + '/publication';
  const failed = await json(await request(statusPath), 200);
  assert.equal(failed.entitled, true);
  assert.equal(failed.url, null);
  assert.equal(failed.checkoutOrderId, paid.orderId);
  assert.equal(failed.pending.generation, beforeJob.generation);
  assert.equal(failed.pending.last_error, 'publication-media-unavailable');
  assert.equal(failed.pending.replaceable, true);
  const notLive = await guest(guestPath);
  assert.equal(notLive.status, 404);
  assert.match(notLive.headers.get('cache-control'), /no-store/);
  await notLive.body?.cancel();

  const later = await json(await save(chosen, { title: laterTitle, coverImageAssetId: '', coverImageAlt: '' }), 200);
  assert.equal(later.version, chosen.version + 1);
  assert.ok((await (await request(preview)).text()).includes(laterTitle));
  assert.equal(await (await request(paidPath)).text(), paidPreview);
  assert.equal((await job()).revision_id, paid.revisionId, 'saving newer private edits does not select a replacement');
  // Make the current retry window explicit before restoring the photo, then
  // elapse only that window in the fixture, not a purchased or hosting term.
  await db.prepare('UPDATE publication_jobs SET next_attempt_at=? WHERE invitation_id=?').bind(Date.now() + 60_000, blank.id).run();
  await drafts.put(key, originalBytes, restoreMetadata);
  const pickOriginal = () => post(statusPath, { generation: beforeJob.generation });
  const held = await json(await pickOriginal(), 200);
  assert.equal(held.url, null);
  assert.equal(held.pending.generation, beforeJob.generation);
  assert.equal((await job()).attempts, 1, 'early retry does not bypass the existing backoff');
  await db.prepare('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=?').bind(blank.id).run();
  const recovered = await json(await pickOriginal(), 200);
  assert.equal(recovered.entitled, true);
  assert.equal(recovered.liveGeneration, beforeJob.generation);
  assert.equal(recovered.url, guestPath);
  assert.equal(recovered.pending, null);

  const delivered = await guest(guestPath);
  assert.equal(delivered.status, 200);
  const guestHtml = await delivered.text(), etag = delivered.headers.get('etag');
  assert.ok(etag && guestHtml.includes(purchasedTitle));
  assert.ok(!guestHtml.includes(laterTitle) && !guestHtml.includes(photo.url), 'the guest receives neither later private text nor a private image URL');
  const derivativeKeys = (await derivatives.list()).objects.map(o => o.key);
  assert.equal(derivativeKeys.length, 1);
  assert.ok(guestHtml.includes(new URL(derivativeKeys[0], bindings.PUBLIC_ASSET_ORIGIN).href));
  assert.deepEqual(Buffer.from(await (await derivatives.get(derivativeKeys[0])).arrayBuffer()), cover);
  assert.equal(await (await request(paidPath)).text(), paidPreview);
  assert.deepEqual(await json(await request(path), 200), later);
  assert.deepEqual(await originalRows('payment_orders'), originalOrder);
  assert.deepEqual(await originalRows('entitlements'), originalEntitlement);
  assert.deepEqual(await originalRows('payment_captures'), originalCapture);
  assert.deepEqual(await originalRows('revisions'), originalRevision);
  assert.deepEqual(await originalRows('preview_grants'), []);
  const after = await originalRows('publication_jobs');
  assert.equal(after.length, 1);
  for (const field of ['generation', 'request_key', 'revision_id', 'expires_at']) assert.equal(after[0][field], beforeJob[field]);
  assert.equal(after[0].work_state, 'done');
  assert.equal(after[0].attempts, 2);
  assert.equal(after[0].last_error, null);
  assert.deepEqual(await json(await pickOriginal(), 200), recovered, 'repeat retry reads the same completed state');
  const repeated = await guest(guestPath);
  assert.equal(await repeated.text(), guestHtml);
  assert.equal(repeated.headers.get('etag'), etag);
  assert.deepEqual(await evidence(), provider, 'publication never reenters checkout or reconciliation');
});
