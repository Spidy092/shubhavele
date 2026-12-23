import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';
import { renderInvitationHtml } from '../workers/shared/invitations.mjs';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const wrapper = `
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture = checkoutFixture(app);
const reached = {history:0,live:0};
export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === '/__fixture/publication-faults' && request.method === 'GET') return Response.json(reached);
    if (path === '/__fixture/confirm-local-payment' && request.method === 'POST') {
      const {session} = await request.json();
      return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN + '/__fixture/pay', {
        method: 'POST', headers: {origin: env.TEST_GATEWAY_ORIGIN}, body: new URLSearchParams({session}),
      }), env, ctx);
    }
    const stage = request.headers.get('x-fixture-publication-fault');
    if (!stage) return fixture.fetch(request, env, ctx);
    if (!['history','live'].includes(stage) || request.method !== 'POST' ||
        (path !== '/__fixture/run-publication' && !path.endsWith('/publication'))) return new Response(null,{status:500});
    const headers = new Headers(request.headers);
    headers.delete('x-fixture-publication-fault');
    const storage = env.PUBLISHED_HTML;
    const PUBLISHED_HTML = {
      head: storage.head.bind(storage), get: storage.get.bind(storage),
      async put(key, ...args) {
        if (key.startsWith(stage + '/')) {
          reached[stage]++;
          throw new Error('Fixture rejected the selected publication write');
        }
        return storage.put(key, ...args);
      },
    };
    return fixture.fetch(new Request(request,{headers}), {...env, PUBLISHED_HTML}, ctx);
  },
};`;

test('AT-B04 retains complete A during artifact and promotion failures, then serves exact selected B rather than newer draft C', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
    CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
    TEST_GATEWAY_ORIGIN: 'https://gateway.fixture.invalid',
  };
  const { outputFiles } = await build({
    stdin: { contents: wrapper, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const outbound = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLISHED_HTML: 'live', PUBLIC_ASSETS: 'assets' },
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
        outbound.push(new URL(request.url).hostname);
        return new Response(null, { status: 502 });
      } },
    },
  ] }));
  t.after(async () => { await runtime.dispose(); assert.deepEqual(outbound, []); });
  const appWorker = await runtime.getWorker('app-fixture');
  const guestWorker = await runtime.getWorker('guest-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const live = await runtime.getR2Bucket('PUBLISHED_HTML', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }

  let cookie;
  function request(path, { method = 'GET', json, fault } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return appWorker.fetch(url, {
      method, redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}), ...(['GET', 'HEAD'].includes(method) ? {} : { origin }),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(fault ? { 'x-fixture-publication-fault': fault } : {}),
      },
      ...(json ? { body: JSON.stringify(json) } : {}),
    });
  }
  const json = async (response, expected) => {
    assert.equal(response.status, expected);
    return response.json();
  };
  const post = (path, json, fault) => request(path, { method: 'POST', json, fault });
  const email = 'owner-b04@example.invalid';
  const password = 'Fictional acceptance password ' + randomBytes(12).toString('hex');
  const registered = await json(await post('/api/auth/sign-up/email', { name: 'Fictional verified owner', email, password }), 200);
  const mail = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email, email);
  const verified = await request(mail.url);
  assert.ok([302, 303].includes(verified.status));
  await verified.body?.cancel();
  const signedIn = await post('/api/auth/sign-in/email', { email, password });
  const header = signedIn.headers.getSetCookie().find(h => h.startsWith('__Secure-better-auth.session_token='));
  await json(signedIn, 200);
  assert.ok(header);
  cookie = header.split(';')[0];
  const session = await json(await request('/api/auth/get-session'), 200);
  assert.equal(session.user.id, registered.user.id);
  assert.equal(session.user.emailVerified, true);

  const blank = await json(await post('/api/invitations', { templateId: 'naadu' }), 201);
  const path = '/api/invitations/' + blank.id;
  const guestPath = '/i/' + (await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(blank.id).first('public_id')) + '/';
  const publicId = guestPath.split('/')[2];
  const status = () => request(path + '/publication').then(response => json(response, 200));
  const provider = () => request('/__fixture/evidence').then(response => json(response, 200));
  const faults = () => request('/__fixture/publication-faults').then(response => json(response, 200));
  const variants = [
    { title: 'Fictional whole A invitation', venue: 'Fictional venue A', note: 'Fictional note exclusive to A' },
    { title: 'Fictional whole B invitation', venue: 'Fictional venue B', note: 'Fictional note exclusive to B' },
    { title: 'Fictional private C invitation', venue: 'Fictional secret venue C', note: 'Fictional note exclusive to C' },
  ];
  const save = (row, variant) => request(path, { method: 'PUT', json: { version: row.version, draft: {
    ...row.draft, title: variant.title, venue: variant.venue, eventDate: '2028-02-29',
    sections: [{ id: 'same-note', type: 'text', enabled: true, title: 'Fictional invitation note', text: variant.note }],
  } } }).then(response => json(response, 200));
  const guest = async () => {
    const response = await guestWorker.fetch(origin + guestPath);
    assert.equal(response.status, 200);
    const etag = response.headers.get('etag'), html = await response.text();
    assert.ok(etag);
    return { etag, html };
  };
  const whole = (html, index) => {
    for (const [i, variant] of variants.entries()) {
      for (const marker of Object.values(variant)) assert.equal(html.includes(marker), i === index, marker);
    }
  };
  const artifact = async generation => {
    const obj = await live.get('history/' + publicId + '/' + generation + '/index.html');
    assert.ok(obj);
    const metadata = obj.customMetadata;
    assert.equal(metadata.publicId, publicId);
    assert.equal(metadata.generation, String(generation));
    assert.equal(metadata.kind, 'live');
    return { html: await obj.text(), metadata };
  };
  const revision = id => db.prepare('SELECT * FROM revisions WHERE id=? AND invitation_id=?').bind(id, blank.id).first();
  const canonical = row => renderInvitationHtml(JSON.parse(row.snapshot)).replace(/^\s*<!doctype html>\s*/i, '<!doctype html>\n');
  const removeMarker = html => html.replace(/^(<!doctype html>\n)<!-- sv:1:[^\n]+ -->\n/, '$1');
  const rows = async table => (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
  const commerce = () => Promise.all(['payment_orders', 'payment_captures', 'entitlements'].map(rows));

  const a = await save(blank, variants[0]);
  const checkout = await json(await post(path + '/orders', { customerPhone: '9000000000' }), 200);
  assert.equal(checkout.status, 'active');
  assert.ok(checkout.paymentSessionId.startsWith('local_'));
  const simulated = await post('/__fixture/confirm-local-payment', { session: checkout.paymentSessionId });
  assert.equal(simulated.status, 303);
  await simulated.body?.cancel();
  const paid = await json(await post('/api/orders/' + checkout.orderId, {}), 200);
  assert.equal(paid.entitled, true);
  assert.equal(paid.revisionId, checkout.revisionId);
  const paidBefore = await commerce(), providerBefore = await provider();
  assert.deepEqual(paidBefore.map(table => table.length), [1, 1, 1]);
  assert.deepEqual(providerBefore, { creates: 1, confirmations: 1, statusReads: 1, captureReads: 1 });
  await json(await post('/__fixture/run-publication', {}), 200);
  assert.equal((await status()).liveGeneration, 1);
  const publishedA = await guest();
  const historyA = await artifact(1);
  assert.equal(historyA.metadata.revisionId, paid.revisionId);
  assert.equal(historyA.html, publishedA.html);
  const frozenA = await revision(paid.revisionId);
  assert.equal(frozenA.draft_version, a.version);
  assert.equal(removeMarker(historyA.html), canonical(frozenA));
  whole(publishedA.html, 0);

  const b = await save(a, variants[1]);
  assert.deepEqual(await guest(), publishedA, 'a saved draft is not a publication');
  const selection = await json(await post(path + '/publish', { idempotencyKey: 'select-fixture-B' }), 202);
  assert.deepEqual(selection, { generation: 2, kind: 'live' });
  const lookupJob = () => db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? AND generation=2').bind(blank.id).first();
  const queued = await lookupJob();
  const frozenB = await revision(queued.revision_id);
  assert.equal(frozenB.draft_version, b.version);
  assert.equal(frozenB.id, queued.revision_id);
  const c = await save(b, variants[2]);
  assert.equal(c.version, b.version + 1);
  assert.deepEqual(await guest(), publishedA);
  assert.equal((await lookupJob()).revision_id, frozenB.id);
  whole(await (await request('/preview/' + blank.id + '/')).text(), 2);

  await json(await post('/__fixture/run-publication', {}, 'history'), 200);
  assert.deepEqual(await faults(), { history: 1, live: 0 });
  const historyFailed = await status();
  assert.equal(historyFailed.liveGeneration, 1);
  assert.equal(historyFailed.pending.last_error, 'publication-infrastructure-error');
  assert.equal(historyFailed.pending.generation, selection.generation);
  assert.equal(await live.head('history/' + publicId + '/2/index.html'), null);
  assert.deepEqual(await guest(), publishedA, 'failed snapshot persistence leaves all of A untouched');

  const due = async () => {
    const change = await db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=2 AND work_state='retry'")
      .bind(blank.id).run();
    assert.equal(change.meta.changes, 1, 'elapse only the selected generation retry delay in the fixture');
  };
  await due();
  const promotionFailed = await json(await post(path + '/publication', { generation: selection.generation }, 'live'), 200);
  assert.deepEqual(await faults(), { history: 1, live: 1 });
  assert.equal(promotionFailed.liveGeneration, 1);
  assert.equal(promotionFailed.pending.last_error, 'publication-infrastructure-error');
  assert.equal(promotionFailed.pending.generation, selection.generation);
  const retainedB = await artifact(2);
  assert.equal(retainedB.metadata.revisionId, frozenB.id);
  assert.equal(removeMarker(retainedB.html), canonical(frozenB));
  whole(retainedB.html, 1);
  assert.deepEqual(await guest(), publishedA, 'a complete B artifact is not public until its live promotion succeeds');

  await due();
  const promoted = await json(await post(path + '/publication', { generation: selection.generation }), 200);
  assert.deepEqual({ live: promoted.liveGeneration, url: promoted.url, pending: promoted.pending, entitled: promoted.entitled },
    { live: 2, url: guestPath, pending: null, entitled: true });
  const publishedB = await guest();
  assert.notEqual(publishedB.etag, publishedA.etag);
  assert.equal(publishedB.html, retainedB.html);
  whole(publishedB.html, 1);
  assert.deepEqual(await artifact(1), historyA);
  assert.deepEqual(await artifact(2), retainedB);
  assert.deepEqual(await revision(frozenB.id), frozenB);
  assert.deepEqual(await json(await request(path), 200), c);
  whole(await (await request('/preview/' + blank.id + '/')).text(), 2);
  const observation = await db.prepare('SELECT revision_id,generation FROM publication_live WHERE invitation_id=?').bind(blank.id).first();
  assert.deepEqual(observation, { revision_id: frozenB.id, generation: 2 });
  const allJobs = await rows('publication_jobs');
  assert.deepEqual(allJobs.map(row => [row.generation, row.revision_id, row.work_state, row.attempts]), [
    [1, frozenA.id, 'done', 1], [2, frozenB.id, 'done', 3],
  ]);
  assert.equal((await rows('revisions')).length, 2, 'draft C has not been selected or made public');
  assert.deepEqual(await commerce(), paidBefore);
  assert.deepEqual(await provider(), providerBefore);
});
