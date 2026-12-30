// Uses the same fictional paid-publication path as paid-original-photo-restore.workerd.test.mjs.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const guestOrigin = 'https://guest.fixture.invalid';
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

test('cold Naadu guest visual delivery survives removal of app, DB, login and checkout workers', { timeout: 120_000 }, async t => {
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
  const runtime = new Miniflare(convertV4MiniflareOptions({ cf: false, workers: [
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
  let appDisposed = false;
  t.after(async () => {
    if (!appDisposed) await runtime.dispose();
    assert.deepEqual(egress, []);
  });
  const worker = await runtime.getWorker('app-fixture');
  const guestWorker = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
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
  const photo = await json(await request(path + '/uploads', { method: 'POST', photo: cover }), 201);
  const save = (draft, updates) => request(path, {
    method: 'PUT', json: { version: draft.version, draft: { ...draft.draft, ...updates } },
  });
  const purchasedTitle = 'Fictional Naadu celebration';
  await json(await save(blank, {
    title: purchasedTitle, eventDate: '2028-02-29', venue: 'Fictional community hall', coverImageAssetId: photo.id, coverImageAlt: 'Original fictional cover',
    sections: [{ id: 'fictional-note', type: 'text', enabled: true, title: 'Welcome', text: 'Fictional invitation note' }],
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


  const publicId = await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(blank.id).first('public_id');
  const guestPath = '/i/' + publicId + '/';
  await json(await post('/__fixture/run-publication', {}), 200);
  const status = await json(await request(path + '/publication'), 200);
  assert.equal(status.liveGeneration, 1);
  assert.equal(status.url, guestPath);
  const first = await guestWorker.fetch(guestOrigin + guestPath);
  assert.equal(first.status, 200);
  const approvedHtml = await first.text();
  const etag = first.headers.get('etag');
  assert.ok(etag);
  assert.match(approvedHtml, /data-template="naadu"/);
  assert.ok(!approvedHtml.includes(photo.url), 'no private photo URL');
  const objects = (await derivatives.list()).objects;
  assert.equal(objects.length, 1);
  const assetKey = objects[0].key;
  const assetUrl = new URL(assetKey, bindings.PUBLIC_ASSET_ORIGIN).href;
  assert.ok(approvedHtml.includes(assetUrl));
  const live = await runtime.getR2Bucket('PUBLISHED_HTML', 'app-fixture');
  const liveKey = 'live/' + publicId + '/index.html';
  const freezeObject = async object => ({
    bytes: Buffer.from(await object.arrayBuffer()),
    options: { httpMetadata: object.httpMetadata, customMetadata: object.customMetadata },
  });
  const frozenLive = await freezeObject(await live.get(liveKey));
  const frozenAsset = await freezeObject(await derivatives.get(assetKey));
  assert.deepEqual(frozenLive.bytes, Buffer.from(approvedHtml));
  assert.deepEqual(frozenAsset.bytes, cover);

  // Dispose all application workers and in-memory D1 before cold browser reads.
  // Transfer only the exact published R2 bytes/metadata into fresh isolated R2.
  // No app, auth or payment service is configured in this new runtime.
  // The separate fixture reader models R2 HTTP delivery; it is not production routing.
  await runtime.dispose();
  appDisposed = true;
  const blocked = [];
  const cold = new Miniflare(convertV4MiniflareOptions({ cf: false, workers: [
    {
      name: 'guest-fixture', compatibilityDate: '2026-12-10',
      modules: [{ type: 'ESModule', path: 'delivery.mjs',
        contents: await readFile(new URL('../workers/delivery/index.mjs', import.meta.url), 'utf8') }],
      r2Buckets: { PUBLISHED_HTML: 'live' }, outboundService: 'no-egress',
    },
    {
      name: 'asset-fixture', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { async fetch(request, env) { const object = await env.PUBLIC_ASSETS.get(new URL(request.url).pathname.slice(1)); if (!object) return new Response(null,{status:404}); const headers = new Headers(); object.writeHttpMetadata(headers); return new Response(object.body,{headers}); } }',
      r2Buckets: { PUBLIC_ASSETS: 'derivatives' }, outboundService: 'no-egress',
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
      serviceBindings: { RECORD(request) {
        blocked.push(new URL(request.url).hostname);
        return new Response(null, { status: 502 });
      } },
    },
  ] }));
  t.after(async () => { await cold.dispose(); assert.deepEqual(blocked, []); });
  const reader = await cold.getWorker('guest-fixture');
  const assets = await cold.getWorker('asset-fixture');
  const coldLive = await cold.getR2Bucket('PUBLISHED_HTML', 'guest-fixture');
  const coldAssets = await cold.getR2Bucket('PUBLIC_ASSETS', 'asset-fixture');
  await coldLive.put(liveKey, frozenLive.bytes, frozenLive.options);
  await coldAssets.put(assetKey, frozenAsset.bytes, frozenAsset.options);
  const coldHtml = await reader.fetch(guestOrigin + guestPath);
  assert.equal(coldHtml.status, 200);
  assert.equal(coldHtml.headers.get('etag'), etag);
  assert.equal(await coldHtml.text(), approvedHtml);
  assert.equal((await reader.fetch(guestOrigin + guestPath, { method: 'HEAD' })).status, 200);

  const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  t.after(() => browser.close());
  const screenshotDir = process.env.GUEST_VISUAL_SCREENSHOTS;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
    try {
      assert.deepEqual(await context.cookies(), []);
      const requests = [];
      const unexpected = [];
      await context.route('**/*', async route => {
        const request = route.request();
        const url = request.url();
        requests.push({ url, method: request.method(), cookie: await request.headerValue('cookie') });
        let response;
        if (new URL(url).origin === guestOrigin) {
          response = await reader.fetch(url, { method: request.method(), headers: { accept: await request.headerValue('accept') ?? '' } });
        } else if (url === assetUrl) {
          response = await assets.fetch(url);
        } else {
          unexpected.push(url);
          return route.abort('blockedbyclient');
        }
        await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const result = await page.goto(guestOrigin + guestPath, { waitUntil: 'networkidle' });
      assert.equal(result.status(), 200);
      assert.equal(await page.locator('html').getAttribute('data-template'), 'naadu');
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), purchasedTitle);
      assert.equal(await page.getByText('Fictional community hall', { exact: true }).isVisible(), true);
      assert.equal(await page.getByText('Fictional invitation note', { exact: true }).isVisible(), true);
      const image = page.getByRole('img', { name: 'Original fictional cover', exact: true });
      await image.waitFor({ state: 'visible' });
      await image.evaluate(img => img.decode());
      assert.equal(await image.getAttribute('src'), assetUrl);
      const visual = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        paper: getComputedStyle(document.querySelector('.hero')).backgroundColor,
        trim: getComputedStyle(document.documentElement).getPropertyValue('--trim').trim(),
        imageWidth: document.querySelector('.cover img').naturalWidth,
        imageHeight: document.querySelector('.cover img').naturalHeight,
      }));
      assert.equal(visual.overflow, false, 'responsive guest document does not overflow');
      assert.notEqual(visual.paper, 'rgba(0, 0, 0, 0)', 'renderer styling applied');
      assert.ok(visual.trim, 'renderer theme CSS present');
      assert.equal(visual.imageWidth, 1);
      assert.equal(visual.imageHeight, 1);
      assert.deepEqual(requests.map(r => r.url).sort(), [guestOrigin + guestPath, assetUrl].sort());
      assert.ok(requests.every(r => r.method === 'GET' && !r.cookie), 'signed-out GET only');
      assert.deepEqual(unexpected, []);
      assert.deepEqual(errors, []);
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'naadu-' + width + '.png'), fullPage: true });
      console.log('Cold guest', width, JSON.stringify(visual), 'exact two anonymous GETs; no other requests');

      // Missing public output fails closed through the same actual delivery Worker.
      const missing = await page.goto(guestOrigin + '/i/missing-fictional-id/', { waitUntil: 'networkidle' });
      assert.equal(missing.status(), 404);
      assert.match((await missing.allHeaders())['cache-control'], /no-store/);
      assert.equal(await page.getByRole('heading', { name: 'Invitation not found.' }).isVisible(), true);
      assert.equal(await page.getByText(purchasedTitle, { exact: true }).count(), 0);
      assert.deepEqual(unexpected, []);
      assert.deepEqual(errors, []);
      console.log('Missing publication', width, '404 no-store; no stale content');
    } finally {
      await context.close();
    }
  }
});
