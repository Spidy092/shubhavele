import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { normalizeInvitation } from '../workers/shared/invitations.mjs';
import { currentTemplatePins } from '../workers/application/template-version.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://127.0.0.1:8787';
const retryOrder = 'shv_' + '1'.repeat(32);
const readyOrder = 'shv_' + '2'.repeat(32);
const publishedOrder = 'shv_' + '3'.repeat(32);
const fixture = `
import app from './workers/application/index.mjs';
let logs = [], statusReads = 0, captureReads = 0, wrongAmount = true;
const retryOrder = ${JSON.stringify(retryOrder)}, readyOrder = ${JSON.stringify(readyOrder)};
console.error = (...args) => logs.push(args);
globalThis.fetch = async (resource, opts) => {
  const url = new URL(resource);
  const base = '/pg/orders/';
  if (url.origin !== 'https://sandbox.cashfree.com' || opts?.method !== 'GET' || !url.pathname.startsWith(base))
    throw new Error('No outbound network permitted');
  const [orderId, detail, ...tail] = url.pathname.slice(base.length).split('/');
  if (![retryOrder, readyOrder].includes(orderId) || tail.length ||
      (detail && detail !== 'payments')) throw new Error('Unexpected fixture read');
  const mismatch = orderId === retryOrder && wrongAmount;
  const cf = orderId === retryOrder ? 8101 : 8102;
  if (detail) {
    captureReads++;
    return Response.json([{
      order_id: orderId, payment_currency: 'INR', payment_amount: 123.45,
      cf_payment_id: cf + 100, payment_status: 'SUCCESS', is_captured: true,
    }]);
  }
  statusReads++;
  return Response.json({
    order_id: orderId, order_currency: 'INR', order_amount: mismatch ? 123.44 : 123.45,
    cf_order_id: cf, order_status: 'PAID',
    fixture_email: 'private-warning-fixture@example.test', fixture_token: 'private-warning-fixture-key',
  });
};
export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (!['/tick', '/tick-recovered', '/tick-production-disabled'].includes(pathname)) return new Response(null, {status:404});
    logs = []; statusReads = 0; captureReads = 0;
    wrongAmount = pathname === '/tick';
    const tasks = [];
    const settings = pathname === '/tick-production-disabled' ? {...env, APP_ENV:'production'} : env;
    await app.scheduled({}, settings, {waitUntil(p){tasks.push(p);}});
    await Promise.all(tasks);
    return Response.json({logs, statusReads, captureReads});
  },
};`;

test('scheduled reconciliation logs only counts for a rejected order and still runs successful tasks', { timeout: 40_000 }, async t => {
  const bundle = await build({
    stdin: { contents: fixture, resolveDir: root }, bundle: true, write: false, platform: 'browser', format: 'esm',
    conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({ cf: false, workers: [{
    name: 'local-cron', compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'],
    modules: [{ type: 'ESModule', path: 'app.mjs', contents: bundle.outputFiles[0].text }],
    d1Databases: ['DB'], r2Buckets: ['PUBLISHED_HTML'],
    bindings: {
      APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true',
      BETTER_AUTH_SECRET: 'synthetic-cron-auth-key-at-least-32',
      CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'synthetic-cron-client', CASHFREE_CLIENT_SECRET: 'synthetic-cron-key',
      PAYMENT_PRICE_PAISA: '12345',
    },
  }] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'local-cron');
  const bucket = await mf.getR2Bucket('PUBLISHED_HTML', 'local-cron');
  const migrations = new URL('../workers/application/migrations/', import.meta.url);
  for (const file of (await fs.readdir(migrations)).sort()) {
    const sql = (await fs.readFile(new URL(file, migrations),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(stmt => stmt.trim()).filter(Boolean).map(stmt => db.prepare(stmt)));
  }
  const timestamp = Date.now();
  const owner = 'private-warning-owner-fixture';
  const runs = [
    ['mismatch', retryOrder, 'active'],
    ['valid', readyOrder, 'active'],
    ['publish', publishedOrder, 'paid'],
  ];
  const title = 'Local scheduled publication fixture';
  for (const [suffix, order, status] of runs) {
    const invitation = 'cron-invitation-' + suffix;
    const revision = 'cron-revision-' + suffix;
    const snapshot = JSON.stringify({
      ...normalizeInvitation({ templateId: 'naadu', title }), _versions: currentTemplatePins('naadu'),
    });
    await db.batch([
      db.prepare(`INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu',?,?,?)`)
        .bind(invitation, owner, 'cron-public-id-' + suffix, snapshot, timestamp, timestamp),
      db.prepare(`INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,?,?)`)
        .bind(revision, invitation, snapshot, timestamp),
      db.prepare(`INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at)
        VALUES (?,?,?,12345,'INR','cashfree_sandbox',?,?,?,?)`)
        .bind(order, invitation, revision, 'cron-payment-fixture-' + suffix, status, timestamp, timestamp + 120_000),
    ]);
  }
  await db.batch([
    db.prepare('INSERT INTO entitlements (invitation_id,order_id,granted_at) VALUES (?,?,?)')
      .bind('cron-invitation-publish', publishedOrder, timestamp),
    db.prepare(`INSERT INTO publication_jobs (invitation_id,generation,request_key,revision_id,kind,next_attempt_at,created_at)
      VALUES ('cron-invitation-publish',1,'cron-publish-fixture','cron-revision-publish','live',?,?)`).bind(timestamp - 10, timestamp),
    db.prepare(`INSERT INTO auth_rate_windows (key,count,expires_at) VALUES ('old-synthetic-auth-window',1,?)`).bind(timestamp - 10),
  ]);
  const worker = await mf.getWorker('local-cron');
  const tick = async path => {
    const response = await worker.fetch(origin + path);
    assert.equal(response.status, 200);
    return response.json();
  };
  const phase = order => db.prepare('SELECT state FROM payment_orders WHERE id=?').bind(order).first('state');
  const entitlement = order => db.prepare('SELECT COUNT(*) FROM entitlements WHERE order_id=?').bind(order).first('COUNT(*)');

  const mixed = await tick('/tick');
  assert.equal(mixed.statusReads, 2, 'another order is still checked');
  assert.equal(mixed.captureReads, 1, 'a mismatched amount never reaches capture checks');
  assert.equal(await phase(retryOrder), 'active');
  assert.equal(await entitlement(retryOrder), 0);
  assert.equal(await phase(readyOrder), 'paid');
  assert.equal(await entitlement(readyOrder), 1);
  const publication = await db.prepare("SELECT work_state,last_error FROM publication_jobs WHERE invitation_id='cron-invitation-publish'").first();
  assert.deepEqual(publication, { work_state: 'done', last_error: null }, 'the independent publication task completes');
  assert.match(await (await bucket.get('live/cron-public-id-publish/index.html')).text(), /Local scheduled publication fixture/);
  assert.equal(await db.prepare('SELECT COUNT(*) FROM auth_rate_windows').first('COUNT(*)'), 0);
  assert.deepEqual(mixed.logs, [['payment_reconciliation_incomplete', { checked: 2, failed: 1 }]],
    'a per-order mismatch emits exactly one redacted aggregate including no order metadata');

  // Retry when due. All reconciliations now succeed, so no diagnostic is emitted.
  await db.prepare('UPDATE payment_orders SET last_checked_at=0 WHERE id=?').bind(retryOrder).run();
  assert.deepEqual(await tick('/tick-production-disabled'), { logs: [], statusReads: 0, captureReads: 0 });
  assert.equal(await phase(retryOrder), 'active', 'production does not reconcile a due sandbox order');
  const recovered = await tick('/tick-recovered');
  assert.deepEqual(recovered, { logs: [], statusReads: 1, captureReads: 1 });
  assert.equal(await phase(retryOrder), 'paid');
  assert.equal(await entitlement(retryOrder), 1);
  assert.deepEqual(await tick('/tick-recovered'), { logs: [], statusReads: 0, captureReads: 0 });
});
