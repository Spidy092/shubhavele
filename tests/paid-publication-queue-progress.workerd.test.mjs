import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { initialPublicationStatement } from '../workers/application/publication.mjs';
import { currentTemplatePins } from '../workers/application/template-version.mjs';
import { normalizeInvitation } from '../workers/shared/invitations.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const origin = 'https://localhost:8788';
const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC', 'base64');
const sha256 = createHash('sha256').update(photo).digest('hex');
const application = `
import app from './workers/application/index.mjs';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const at = Number(url.searchParams.get('at'));
    if (url.pathname !== '/__fixture/tick' || request.method !== 'POST' ||
      !url.searchParams.has('at') || !Number.isSafeInteger(at) || at <= 0) return new Response(null, {status:404});
    const original = Date.now;
    Date.now = () => at; // Only the disposable scheduled tick uses this clock.
    try {
      const registered = [];
      await app.scheduled({}, env, {waitUntil(pending) { registered.push(pending); }});
      await Promise.all(registered);
      return new Response(null, {status:204});
    } finally { Date.now = original; }
  },
};`;

test('a due paid photo failure defers without stalling other publications or changing their paid state', { timeout: 90_000 }, async t => {
  const { outputFiles } = await build({
    stdin: { contents: application, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const outbound = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings: { APP_ENV: 'development', PUBLIC_ASSET_ORIGIN: 'https://assets.fixture.invalid' },
      d1Databases: ['DB'], r2Buckets: { DRAFTS: 'owned', PUBLIC_ASSETS: 'derivatives', PUBLISHED_HTML: 'live' },
      outboundService: 'no-egress',
    },
    {
      name: 'delivery-fixture', compatibilityDate: '2026-12-10',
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
  const app = await runtime.getWorker('app-fixture');
  const guest = await runtime.getWorker('delivery-fixture');
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const drafts = await runtime.getR2Bucket('DRAFTS', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  const firstTick = Date.now();
  const asset = randomUUID();
  const slots = [];
  // The authorized already-paid rows are fixture prerequisites, not payment
  // verification. Insert the real initial-job statement in each native batch.
  for (const i of [0, 1, 2, 3]) {
    const id = randomUUID(), publicId = randomUUID(), revisionId = randomUUID();
    const order = 'shv_' + randomUUID().replaceAll('-', '');
    const title = 'Fictional independent publication ' + (i + 1);
    const seedAt = firstTick - 50_000 + i;
    const coverKey = i === 0 ? 'owned/' + id + '/' + asset + '.png' : null;
    const draft = normalizeInvitation({ templateId: 'naadu', title, eventDate: '2028-02-29',
      coverImageAssetId: i === 0 ? asset : '', coverImageAlt: i === 0 ? 'Fictional recovered cover' : '' });
    const revision = { ...draft, _versions: currentTemplatePins(draft.templateId) };
    await db.batch([
      db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
        .bind(id, 'fictional-owner-' + i, publicId, draft.templateId, JSON.stringify(draft), seedAt, seedAt),
      db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,?,?)')
        .bind(revisionId, id, JSON.stringify(revision), seedAt),
      ...(coverKey ? [db.prepare("INSERT INTO media (id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES (?,?,?,'image/png',?,1,1,?,?)")
        .bind(asset, id, coverKey, photo.byteLength, sha256, seedAt)] : []),
      db.prepare(`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at)
        VALUES (?,?,?,12345,'INR','cashfree_sandbox',?,'paid',?,?,?)`)
        .bind(order, id, revisionId, 'synthetic-order-' + i, seedAt, seedAt + 86_400_000, seedAt),
      db.prepare("INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at) VALUES (?,?,12345,'INR',?)")
        .bind('synthetic-capture-' + i, order, seedAt),
      db.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES (?,?,?)').bind(id, order, seedAt),
      initialPublicationStatement({ DB: db }, { invitationId: id, revisionId, orderId: order, now: seedAt }),
    ]);
    slots.push({ id, publicId, revisionId, title, coverKey });
  }

  const rows = async table => (await db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()).results;
  const jobs = () => rows('publication_jobs');
  const commerce = () => Promise.all(['payment_orders', 'payment_captures', 'entitlements', 'revisions'].map(rows));
  const commerceBefore = await commerce();
  assert.deepEqual(commerceBefore.map(table => table.length), [4, 4, 4, 4]);
  const tick = async at => {
    const response = await app.fetch(origin + '/__fixture/tick?at=' + at, { method: 'POST' });
    assert.equal(response.status, 204);
  };
  const guestResponse = i => guest.fetch(origin + '/i/' + slots[i].publicId + '/');
  const unavailable = async i => {
    const response = await guestResponse(i);
    assert.equal(response.status, 404);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(await response.text(), 'Invitation not found.');
  };
  const visible = async i => {
    const response = await guestResponse(i);
    assert.equal(response.status, 200);
    const etag = response.headers.get('etag'), html = await response.text();
    assert.ok(etag && html.includes(slots[i].title));
    for (const [j, other] of slots.entries()) if (i !== j) assert.ok(!html.includes(other.title));
    return { etag, html };
  };
  assert.deepEqual((await jobs()).map(row => [row.work_state, row.attempts]), Array(4).fill(['queued', 0]));
  for (const i of [0, 1, 2, 3]) await unavailable(i);

  await tick(firstTick);
  const afterOne = await jobs();
  assert.deepEqual(afterOne.map(row => [row.work_state, row.attempts]), [
    ['retry', 1], ['done', 1], ['done', 1], ['queued', 0],
  ]);
  assert.equal(afterOne[0].last_error, 'publication-media-unavailable');
  assert.equal(afterOne[0].lease_id, null);
  const due = afterOne[0].next_attempt_at;
  assert.ok(due > firstTick + 1, 'the failed oldest job is deferred before the next tick');
  await unavailable(0);
  await unavailable(3);
  const healthy = [await visible(1), await visible(2)];

  await tick(firstTick + 1);
  assert.deepEqual((await jobs()).map(row => [row.work_state, row.attempts]), [
    ['retry', 1], ['done', 1], ['done', 1], ['done', 1],
  ]);
  healthy.push(await visible(3));
  await unavailable(0);
  assert.deepEqual(await commerce(), commerceBefore);

  await drafts.put(slots[0].coverKey, photo, {
    httpMetadata: { contentType: 'image/png' }, customMetadata: { sha256 },
  });
  await tick(due - 1);
  assert.equal((await jobs())[0].attempts, 1);
  await unavailable(0);
  await tick(due);
  const final = await jobs();
  assert.deepEqual(final.map(row => [row.work_state, row.attempts, row.revision_id]),
    slots.map((slot, i) => ['done', i === 0 ? 2 : 1, slot.revisionId]));
  assert.equal(final[0].last_error, null);
  assert.match((await visible(0)).html, /Fictional recovered cover/);
  for (const i of [1, 2, 3]) assert.deepEqual(await visible(i), healthy[i - 1], 'recovery does not rewrite a healthy guest link');
  assert.deepEqual(await commerce(), commerceBefore, 'the scheduler does not edit commerce or immutable revisions');
  assert.deepEqual(await rows('preview_grants'), []);
});
