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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC', 'base64');
const workerSource = `
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture = checkoutFixture(app);
export default {
  fetch(request, env, ctx) {
    if (request.headers.get('x-fixture-photo-read-outage') !== '1') return fixture.fetch(request, env, ctx);
    const headers = new Headers(request.headers);
    headers.delete('x-fixture-photo-read-outage');
    const inner = env.DRAFTS;
    const DRAFTS = {
      get: inner.get.bind(inner), put: inner.put.bind(inner), delete: inner.delete.bind(inner),
      async head() { throw new Error('Fixture private storage unavailable'); },
    };
    return fixture.fetch(new Request(request, {headers}), {...env, DRAFTS}, ctx);
  },
};`;

test('checkout holds missing visible photos before order creation, and an explicit corrected draft can resume the journey', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    CASHFREE_CLIENT_ID: 'local-checkout-fixture', CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret',
    CASHFREE_MODE: 'sandbox', PAYMENT_PRICE_PAISA: '12345', TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid',
    PUBLIC_ASSET_ORIGIN: 'https://assets.fixture.invalid',
    MAX_UPLOAD_BYTES: '500000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '3',
  };
  const { outputFiles } = await build({
    stdin: { contents: workerSource, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const egress = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: ['DRAFTS', 'PUBLISHED_HTML', 'PUBLIC_ASSETS'], outboundService: 'no-egress',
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
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const drafts = await runtime.getR2Bucket('DRAFTS', 'app-fixture');
  const live = await runtime.getR2Bucket('PUBLISHED_HTML', 'app-fixture');
  const publicAssets = await runtime.getR2Bucket('PUBLIC_ASSETS', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }

  let cookie;
  function request(path, { method = 'GET', json, photo, outage } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return runtime.dispatchFetch(url, {
      method, redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}), ...(['GET', 'HEAD'].includes(method) ? {} : { origin }),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(photo ? { 'content-type': 'image/png' } : {}),
        ...(outage ? { 'x-fixture-photo-read-outage': '1' } : {}),
      },
      ...(json ? { body: JSON.stringify(json) } : photo ? { body: photo } : {}),
    });
  }
  const body = async (response, status) => {
    assert.equal(response.status, status);
    return response.json();
  };
  const post = (path, json) => request(path, { method: 'POST', json });
  const email = 'checkout-photo-owner@example.invalid';
  const password = 'Fictional photo checkout passphrase ' + randomBytes(12).toString('hex');
  const account = await body(await post('/api/auth/sign-up/email', { name: 'Fictional owner', email, password }), 200);
  const mail = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email, email);
  const verified = await request(mail.url);
  assert.ok([302, 303].includes(verified.status));
  await verified.body?.cancel();
  const signedIn = await post('/api/auth/sign-in/email', { email, password });
  const session = signedIn.headers.getSetCookie().find(header => header.startsWith('__Secure-better-auth.session_token='));
  await body(signedIn, 200);
  assert.ok(session);
  cookie = session.split(';')[0];
  const identity = await body(await request('/api/auth/get-session'), 200);
  assert.equal(identity.user.id, account.user.id);
  assert.equal(identity.user.emailVerified, true);

  const offer = await body(await request('/api/templates'), 200);
  assert.equal(offer.checkoutEnabled, true, 'a syntactically valid TEST offer exists');
  const empty = await body(await post('/api/invitations', { templateId: 'naadu' }), 201);
  const path = '/api/invitations/' + empty.id;
  const acquire = () => request(path + '/orders', { method: 'POST', json: { customerPhone: '9000000000' } });
  const upload = async () => body(await request(path + '/uploads', { method: 'POST', photo: png }), 201);
  const save = async (draft, props) => body(await request(path, {
    method: 'PUT', json: { version: draft.version, draft: { ...draft.draft, ...props } },
  }), 200);
  const original = await upload();
  const before = await save(empty, {
    title: 'Fictional checked-out invitation', eventDate: '2028-02-29', coverImageAssetId: original.id,
  });
  const key = await db.prepare('SELECT storage_key FROM media WHERE id=?').bind(original.id).first('storage_key');
  await drafts.delete(key); // Simulate loss only in the disposable private bucket.
  const missing = await request(original.url);
  assert.equal(missing.status, 404);
  await missing.body?.cancel();

  const count = table => db.prepare('SELECT count(*) AS n FROM ' + table).first('n');
  const readCounts = async response => ({
    status: response.status,
    revisions: await count('revisions'),
    orders: await count('payment_orders'),
    ...(await body(await request('/__fixture/evidence'), 200)),
  });
  const noSideEffect = { revisions: 0, orders: 0, creates: 0, confirmations: 0, statusReads: 0, captureReads: 0 };
  const denied = await acquire();
  assert.deepEqual(await readCounts(denied), { status: 409, ...noSideEffect });
  assert.match(denied.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await denied.json(), { error: 'CHECKOUT_MEDIA_UNAVAILABLE' });
  assert.deepEqual(await body(await request(path), 200), before);
  assert.deepEqual(await body(await request(path + '/orders'), 200), { order: null });

  // A fixture-only incomplete restore has bytes but not the private object
  // metadata required by publication. It must not become a billable candidate.
  await drafts.put(key, png, { httpMetadata: { contentType: 'image/png' } });
  const incompleteRestore = await acquire();
  assert.deepEqual(await readCounts(incompleteRestore), { status: 409, ...noSideEffect });
  assert.deepEqual(await incompleteRestore.json(), { error: 'CHECKOUT_MEDIA_UNAVAILABLE' });
  await drafts.delete(key);

  const replacement = await upload();
  const corrected = await save(before, {
    coverImageAssetId: replacement.id,
    sections: [{ id: 'hidden-rehearsal', type: 'image', enabled: false, title: 'Fictional hidden rehearsal', imageAssetId: original.id }],
  });
  assert.equal(corrected.draft.sections[0].imageAssetId, original.id, 'old missing bytes are now referenced only by a hidden section');
  const temporary = await request(path + '/orders', {
    method: 'POST', json: { customerPhone: '9000000000' }, outage: true,
  });
  assert.deepEqual(await readCounts(temporary), { status: 503, ...noSideEffect });
  assert.deepEqual(await temporary.json(), { error: 'temporary_failure' });
  assert.deepEqual(await body(await request(path), 200), corrected);

  const orderResponse = await acquire();
  assert.deepEqual(await readCounts(orderResponse), { ...noSideEffect, status: 200, revisions: 1, orders: 1, creates: 1 });
  const order = await orderResponse.json();
  assert.equal(order.status, 'active');
  assert.equal(order.entitled, false);
  assert.ok(order.paymentSessionId.startsWith('local_'), 'only the in-memory gateway created an unpaid session');
  const revision = await db.prepare('SELECT draft_version,snapshot FROM revisions WHERE id=? AND invitation_id=?')
    .bind(order.revisionId, corrected.id).first();
  assert.equal(revision.draft_version, corrected.version);
  assert.equal(JSON.parse(revision.snapshot).coverImageAssetId, replacement.id);
  const preview = await request('/preview/' + corrected.id + '/checkout/' + order.orderId);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('cache-control'), /private, no-store/);
  const html = await preview.text();
  assert.ok(html.includes(replacement.url));
  assert.ok(!html.includes(original.url));
  for (const table of ['entitlements', 'preview_grants', 'publication_jobs']) assert.equal(await count(table), 0, table);
  assert.equal((await publicAssets.list()).objects.length, 0, 'preflight did not publish a public derivative');
  assert.equal((await live.list()).objects.length, 0, 'preflight did not publish a guest link');
});
