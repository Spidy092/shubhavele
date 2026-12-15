import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

let Miniflare, convertV4MiniflareOptions;
if (process.env.SHUBHAVELE_MINIFLARE_PATH) {
  ({ Miniflare, convertV4MiniflareOptions } = await import(pathToFileURL(process.env.SHUBHAVELE_MINIFLARE_PATH).href));
} else {
  try { ({ Miniflare, convertV4MiniflareOptions } = await import('miniflare')); }
  catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
}

const source = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const SCRIPT = `
  import { queuePublication, queueUnpublication, runPublicationJobs } from './publication.mjs';
  const HTML = '<!doctype html><html lang="en"><head><title>Fictional local</title></head><body>Fictional local</body></html>';
  export default {async fetch(request, env) {
    const mode = new URL(request.url).pathname;
    const opts = {env, invitationId:'i', ownerId:'owner', idempotencyKey:'local-' + mode.slice(1)};
    if (mode === '/publish-a') await queuePublication({...opts,revisionId:'a'});
    if (mode === '/publish-b') await queuePublication({...opts,revisionId:'b'});
    if (mode === '/unpublish') await queueUnpublication(opts);
    return Response.json(await runPublicationJobs(env, {render:() => HTML, limit:1}));
  }};
`;

test('local workerd: separate worker/bindings, real D1 SQL and R2 conditional operations', {
  skip: !Miniflare && 'Miniflare not installed. See workers/delivery/README.md.',
}, async () => {
  const options = {
    cf: false,
    workers: [
      {
        name: 'application-fixture', compatibilityDate: '2026-12-01',
        modules: [
          { type: 'ESModule', path: 'worker.mjs', contents: SCRIPT },
          { type: 'ESModule', path: 'publication.mjs', contents: source('../workers/application/publication.mjs') },
        ],
        d1Databases: { DB: 'pub-test-db' },
        r2Buckets: { PUBLISHED_HTML: 'pub-test-bucket' },
      },
      {
        name: 'delivery-fixture', compatibilityDate: '2026-12-01',
        modules: [{ type: 'ESModule', path: 'delivery.mjs', contents: source('../workers/delivery/index.mjs') }],
        r2Buckets: { PUBLISHED_HTML: 'pub-test-bucket' },
      },
    ],
  };
  const sh = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
  try {
    const db = await sh.getD1Database('DB', 'application-fixture');
    const ddl = [
      source('../workers/application/migrations/0002_invitations.sql'),
      'CREATE TABLE entitlements (invitation_id TEXT PRIMARY KEY, order_id TEXT, granted_at INTEGER);',
      source('../workers/application/migrations/0004_publication.sql'),
    ].join('\n').replace(/--[^\n]*/g, '');
    await db.batch(ddl.split(';').filter(sql => sql.trim()).map(sql => db.prepare(sql)));
    await db.batch([
      db.prepare("INSERT INTO invitations VALUES ('i','owner','synthetic-id-workerd','fixture','{}',1,0,0)"),
      db.prepare("INSERT INTO revisions VALUES ('a','i',1,'{}',0), ('b','i',2,'{}',0)"),
      db.prepare("INSERT INTO entitlements VALUES ('i','paid-order-fixture',0)"),
    ]);
    const app = await sh.getWorker('application-fixture');
    const guest = await sh.getWorker('delivery-fixture');
    const liveUrl = 'https://guest.fixture/i/synthetic-id-workerd/';
    const first = await app.fetch('https://app.fixture/publish-a');
    assert.equal(first.status, 200, await first.clone().text());
    assert.deepEqual(await first.json(), { done: 1 });
    const guestFirst = await guest.fetch(liveUrl);
    assert.equal(guestFirst.status, 200, await guestFirst.clone().text());
    assert.match(await guestFirst.text(), /Fictional local/);
    const oldTag = guestFirst.headers.get('etag');

    const bucket = await sh.getR2Bucket('PUBLISHED_HTML', 'application-fixture');
    const liveKey = 'live/synthetic-id-workerd/index.html';
    assert.equal(await bucket.put(liveKey, 'negative write', { onlyIf: new Headers({ 'If-None-Match': '*' }) }), null);
    assert.equal(await bucket.put(liveKey, 'negative write', { onlyIf: new Headers({ 'If-Match': '"incorrect"' }) }), null);
    assert.deepEqual(await (await app.fetch('https://app.fixture/publish-b')).json(), { done: 1 });
    const after = await guest.fetch(liveUrl, { headers: { 'If-None-Match': oldTag } });
    assert.equal(after.status, 200);
    assert.notEqual(after.headers.get('etag'), oldTag);
    assert.match(await after.text(), /:2:live:b:/);
    assert.deepEqual(await (await app.fetch('https://app.fixture/unpublish')).json(), { done: 1 });
    const gone = await guest.fetch(liveUrl, { headers: { 'If-None-Match': oldTag, Range: 'bytes=0-500' } });
    assert.equal(gone.status, 404);
    assert.match(gone.headers.get('cache-control'), /no-store/);
    assert.equal((await bucket.head(liveKey)).customMetadata.kind, 'tombstone');
  } finally {
    await sh.dispose();
  }
});
