import { INVITATION_TEMPLATES, renderInvitationHtml } from '../workers/shared/invitations.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import {
  getPublicationStatus, initialPublicationStatement, queuePublication, queueUnpublication,
  reconcileRestoredPublication, runPublicationJobs,
  retryPublication,
} from '../workers/application/publication.mjs';
import delivery from '../workers/delivery/index.mjs';

const invite = 'inv-1';
const publicId = 'fictional-invite-001';
const liveKey = `live/${publicId}/index.html`;
const ownerId = 'synthetic-owner';
const home = `https://shubhavele.test/i/${publicId}/`;
const base = '<!doctype html><html lang="en"><head><title>Fictional invitation</title></head><body><h1>Fictional invitation</h1></body></html>';
const render = () => base;
const migration = fs.readFileSync(new URL('../workers/application/migrations/0004_publication.sql', import.meta.url), 'utf8');
const draftSchema = fs.readFileSync(new URL('../workers/application/migrations/0002_invitations.sql', import.meta.url), 'utf8');

class D1Harness {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(draftSchema + `
      CREATE TABLE entitlements(invitation_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, granted_at INTEGER NOT NULL);
    ` + migration);
    this.sqlite.exec(`
      INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at)
        VALUES ('inv-1','synthetic-owner','fictional-invite-001','fixture','{}',0,0),
               ('inv-2','other-owner','fictional-invite-002','fixture','{}',0,0);
      INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at)
        VALUES ('revision-a','inv-1',1,'{}',0),('revision-b','inv-1',2,'{}',0),
               ('private-revision','inv-2',1,'{}',0);
    `);
  }
  prepare(query) {
    const stmt = this.sqlite.prepare(query);
    return { bind: (...params) => ({
      first: async () => stmt.get(...params) || null,
      run: async () => stmt.run(...params),
    }) };
  }
  async batch(statements) {
    if (this.failBatch) {
      this.failBatch = false;
      throw new Error('Simulated D1 transaction failure');
    }
    this.sqlite.exec('BEGIN');
    try {
      const result = [];
      for (const item of statements) result.push(await item.run());
      this.sqlite.exec('COMMIT');
      return result;
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }
}

class R2Harness {
  constructor() {
    this.rows = new Map();
    this.reads = [];
    this.writes = [];
  }
  async put(key, value, options) {
    await this.onPut?.(key, value, options);
    const current = this.rows.get(key);
    if (options.onlyIf.get('if-none-match') === '*' && current) return null;
    if (options.onlyIf.get('if-match') && current?.httpEtag !== options.onlyIf.get('if-match')) return null;
    const etag = createHash('md5').update(value).digest('hex');
    const item = { etag, httpEtag: `"${etag}"`, size: Buffer.byteLength(value),
      customMetadata: { ...options.customMetadata }, value };
    this.rows.set(key, item);
    this.writes.push(key);
    if (this.loseResult && key === liveKey) {
      this.loseResult = false;
      throw new Error('Simulated lost R2 put response');
    }
    return item;
  }
  async get(key) {
    this.reads.push(key);
    const item = this.rows.get(key);
    if (!item) return null;
    const body = new Response(item.value);
    return { ...item, body: body.body, text: () => body.text() };
  }
  async head(key) {
    return this.rows.get(key) || null;
  }
}

function envFixture() {
  return { DB: new D1Harness(), PUBLISHED_HTML: new R2Harness() };
}

async function pay(env, revisionId = 'revision-a', expiresAt) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO entitlements VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(invite, 'p-order', Date.now()),
    initialPublicationStatement(env, { invitationId: invite, revisionId, orderId: 'p-order', expiresAt }),
  ]);
}

const status = env => getPublicationStatus(env, { ownerId, invitationId: invite });
const publish = (env, revisionId = 'revision-b', idempotencyKey = 'owner-key-001') =>
  queuePublication({ env, ownerId, invitationId: invite, revisionId, idempotencyKey });
const unpublish = env => queueUnpublication({ env, ownerId, invitationId: invite, idempotencyKey: 'unpublish-001' });
const exerciseGuest = (env, options) => {
  // A useful paid invitation continues to work if every app/provider binding
  // becomes unavailable. Detect even an attempted property read.
  const independent = new Proxy({ PUBLISHED_HTML: env.PUBLISHED_HTML }, {
    get(target, prop) {
      assert.equal(prop, 'PUBLISHED_HTML');
      return target[prop];
    },
  });
  return delivery.fetch(new Request(home, options), independent);
};

test('paid snapshot is served via a single live R2 read; private fields, auth and app DB are absent', async () => {
  const env = envFixture();
  assert.equal((await exerciseGuest(env)).status, 404);
  await initialPublicationStatement(env, { invitationId: invite, revisionId: 'revision-a', orderId: 'unverified' }).run();
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) n FROM publication_jobs').get().n, 0);
  await pay(env);
  await pay(env);
  assert.equal((await status(env)).publicId, null);
  assert.deepEqual(await runPublicationJobs(env, { render }), { done: 1 });
  assert.equal((await status(env)).publicPath, `/i/${publicId}/`);
  env.PUBLISHED_HTML.reads.length = 0;
  const response = await exerciseGuest(env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /must-revalidate/);
  assert.match(await response.text(), /<h1>Fictional invitation<\/h1>/);
  assert.deepEqual(env.PUBLISHED_HTML.reads, [liveKey]);
  assert.equal((await exerciseGuest(env, { method: 'HEAD' })).status, 200);
  assert.equal((await exerciseGuest(env, { headers: { 'if-none-match': `W/${response.headers.get('etag')}` } })).status, 304);
  assert.equal((await exerciseGuest(env, { headers: { range: 'bytes=1-8' } })).status, 200);
  assert.equal((await exerciseGuest(env, { method: 'POST' })).status, 405);
  assert.equal((await delivery.fetch(new Request('https://example.test/i/id%2fescape/'), {})).status, 404);
});

test('republish preserves the URL and changes the ETag even for visually identical content', async () => {
  const env = envFixture();
  await pay(env);
  await runPublicationJobs(env, { render });
  const old = await exerciseGuest(env);
  const key = old.headers.get('etag');
  await old.body.cancel();
  await publish(env);
  await runPublicationJobs(env, { render });
  const response = await exerciseGuest(env, { headers: { 'if-none-match': key } });
  assert.equal(response.status, 200);
  assert.notEqual(response.headers.get('etag'), key);
  assert.match(await response.text(), /:2:live:revision%2Db:/);
  assert.equal((await status(env)).publicPath, `/i/${publicId}/`);
  assert.equal(env.PUBLISHED_HTML.rows.size, 3); // 2 immutable objects and 1 live key.
});

test('owner, paid entitlement, revision scope, and idempotency are checked at queue time', async () => {
  const env = envFixture();
  await assert.rejects(publish(env), { code: 'publication-not-authorized' });
  await assert.rejects(unpublish(env), { code: 'publication-not-authorized' });
  await pay(env);
  await assert.rejects(publish(env, 'private-revision'), { code: 'publication-not-authorized' });
  await assert.rejects(queuePublication({ env, ownerId: 'other-owner', invitationId: invite, revisionId: 'revision-a',
    idempotencyKey: 'owner-key-001' }), { code: 'invitation-not-found' });
  await assert.rejects(getPublicationStatus(env, { ownerId: 'other-owner', invitationId: invite }), { status: 404 });
  assert.deepEqual(await publish(env), await publish(env));
  await assert.rejects(publish(env, 'revision-a'), { code: 'idempotency-conflict' });
});

test('payment auto-job is tied to the exact entitled order and matching frozen revision', async () => {
  const env = envFixture();
  await env.DB.prepare('INSERT INTO entitlements VALUES (?, ?, ?)').bind(invite, 'authorized-order', Date.now()).run();
  await initialPublicationStatement(env, { invitationId: invite, revisionId: 'revision-a', orderId: 'wrong-order' }).run();
  await initialPublicationStatement(env, { invitationId: invite, revisionId: 'private-revision', orderId: 'authorized-order' }).run();
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) n FROM publication_jobs').get().n, 0);
  await initialPublicationStatement(env, { invitationId: invite, revisionId: 'revision-a', orderId: 'authorized-order' }).run();
  assert.equal(env.DB.sqlite.prepare("SELECT request_key FROM publication_jobs").get().request_key, 'purchase:authorized-order');
});

for (const writeLoses of ['newer publish', 'unpublish']) {
  test(`an already-eligible stale publisher cannot overwrite a ${writeLoses}`, async () => {
    const env = envFixture();
    await pay(env);
    let unblock, ready;
    const paused = new Promise(resolve => { unblock = resolve; });
    const reached = new Promise(resolve => { ready = resolve; });
    env.PUBLISHED_HTML.onPut = async (key, _, options) => {
      if (key === liveKey && options.customMetadata.generation === '1') {
        ready();
        await paused;
      }
    };
    const attempt1 = runPublicationJobs(env, { render });
    await reached;
    // Force a stale lease and prove the higher generation wins regardless.
    env.DB.sqlite.exec('UPDATE publication_jobs SET lease_until=0 WHERE generation=1');
    if (writeLoses === 'unpublish') await unpublish(env);
    else await publish(env);
    await runPublicationJobs(env, { render, limit: 2 });
    unblock();
    await attempt1;
    assert.equal(env.PUBLISHED_HTML.rows.get(liveKey).customMetadata.generation, '2');
    if (writeLoses === 'unpublish') {
      assert.equal((await exerciseGuest(env, { headers: { 'if-none-match': '*', range: 'bytes=1-8' } })).status, 404);
      assert.equal((await exerciseGuest(env, { method: 'HEAD' })).status, 404);
      await pay(env);
      assert.equal((await status(env)).state, 'unpublished');
      assert.equal(env.DB.sqlite.prepare('SELECT MAX(generation) AS generation FROM publication_jobs').get().generation, 2);
    } else {
      assert.equal((await exerciseGuest(env)).status, 200);
    }
  });
}

for (const failure of ['D1', 'R2 response']) {
  test(`a successful R2 promotion with failed ${failure} recovers without a second render/write`, async () => {
    const env = envFixture();
    await pay(env);
    if (failure === 'D1') env.DB.failBatch = true;
    else env.PUBLISHED_HTML.loseResult = true;
    let renders = 0;
    const renderer = () => { renders += 1; return base; };
    assert.deepEqual(await runPublicationJobs(env, { render: renderer }), { retry: 1 });
    assert.equal((await status(env)).state, 'live');
    assert.equal((await exerciseGuest(env)).status, 200);
    env.DB.sqlite.exec('UPDATE publication_jobs SET next_attempt_at=0');
    assert.deepEqual(await runPublicationJobs(env, { render: renderer }), { done: 1 });
    assert.equal(renders, 1);
    assert.equal(env.PUBLISHED_HTML.writes.filter(k => k === liveKey).length, 1);
    assert.equal(env.DB.sqlite.prepare('SELECT generation FROM publication_live').get().generation, 1);
  });
}

test('an older D1 backup reconciles a newer tombstone without resurrecting the invitation', async () => {
  const env = envFixture();
  await pay(env);
  await runPublicationJobs(env, { render });
  await unpublish(env);
  await runPublicationJobs(env, { render });
  const restored = envFixture();
  restored.PUBLISHED_HTML = env.PUBLISHED_HTML;
  await pay(restored);
  assert.deepEqual(await reconcileRestoredPublication(restored, { invitationId: invite, publicId }),
    { generation: 2, kind: 'tombstone' });
  assert.deepEqual(await runPublicationJobs(restored, { render }), { superseded: 1 });
  assert.equal((await exerciseGuest(restored)).status, 404);
  assert.equal((await publish(restored)).generation, 3); // A deliberate new paid action only.
});

test('expiry invalidates conditional, HEAD and Range requests without an app lookup', async () => {
  const env = envFixture();
  await pay(env, 'revision-a', Date.now() + 100_000);
  await runPublicationJobs(env, { render });
  const response = await exerciseGuest(env);
  const oldTag = response.headers.get('etag');
  await response.body.cancel();
  // Clock leap only; no object, entitlement or metadata changes.
  const realClock = Date.now;
  Date.now = () => realClock() + 200_000;
  try {
    assert.equal((await exerciseGuest(env, { headers: { 'if-none-match': oldTag, range: 'bytes=0-1' } })).status, 404);
    assert.equal((await exerciseGuest(env, { method: 'HEAD' })).status, 404);
  } finally { Date.now = realClock; }
});

test('republishing after older D1 restore retains the current paid expiration', async () => {
  const env = envFixture();
  const expiresAt = Date.now() + 200_000;
  await pay(env, 'revision-a', expiresAt);
  await runPublicationJobs(env, { render });
  const restored = envFixture();
  restored.PUBLISHED_HTML = env.PUBLISHED_HTML;
  await reconcileRestoredPublication(restored, { invitationId: invite, publicId });
  await pay(restored);
  assert.equal((await publish(restored)).generation, 2);
  await runPublicationJobs(restored, { render });
  assert.equal(restored.PUBLISHED_HTML.rows.get(liveKey).customMetadata.expiresAt, String(expiresAt));
});

test('unknown/corrupt storage fails-closed and corrupt generation is not replaced', async () => {
  const env = envFixture();
  await pay(env);
  await runPublicationJobs(env, { render });
  await publish(env);
  const current = env.PUBLISHED_HTML.rows.get(liveKey);
  current.value = current.value.replace('Fictional', 'Corrupted');
  assert.deepEqual(await runPublicationJobs(env, { render }), { retry: 1 });
  assert.equal(env.PUBLISHED_HTML.rows.get(liveKey).customMetadata.generation, '1');
  env.PUBLISHED_HTML.get = async () => { throw new Error('private diagnostics'); };
  const response = await exerciseGuest(env);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /diagnostics/);
});

test('targeted paid retry honors owner, backoff and exact generation without a new order', async () => {
  const env=envFixture();await pay(env);
  const fail=()=>{throw new Error('Synthetic render failure');};
  const good=({revisionId})=>base.replace('Fictional invitation</h1>',revisionId+'</h1>');
  const retry=generation=>retryPublication(env,{ownerId,invitationId:invite,generation,render:good});
  const due=g=>env.DB.sqlite.prepare('UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=?').run(invite,g);
  assert.deepEqual(await runPublicationJobs(env,{render:fail}),{retry:1});
  assert.equal((await status(env)).pending.work_state,'retry');
  await assert.rejects(retryPublication(env,{ownerId:'other-owner',invitationId:invite,generation:1,render:good}),{status:404});
  await assert.rejects(retry(0),{status:400});
  assert.deepEqual(await retry(1),{});
  due(1);assert.deepEqual(await retry(1),{done:1});
  const before=await status(env);assert.equal(before.liveGeneration,1);
  assert.match(await (await exerciseGuest(env)).text(),/revision-a/);
  await publish(env);assert.deepEqual(await runPublicationJobs(env,{render:fail}),{retry:1});
  const failed=await status(env);assert.equal(failed.publicPath,before.publicPath);assert.equal(failed.pending.generation,2);
  assert.deepEqual(await retry(1),{});assert.match(await (await exerciseGuest(env)).text(),/revision-a/);
  due(2);assert.deepEqual(await retry(2),{done:1});assert.deepEqual(await retry(2),{});
  const after=await status(env);assert.equal(after.publicPath,before.publicPath);assert.equal(after.liveGeneration,2);
  assert.match(await (await exerciseGuest(env)).text(),/revision-b/);
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM publication_jobs').get().n,2);
  assert.equal(env.DB.sqlite.prepare('SELECT count(*) AS n FROM entitlements').get().n,1);
});

// Phase 8 dry run: actual backup bytes and a cold restore, with local stand-ins
// only. Uses the current publication/D1/R2 contracts; never calls a provider.
test('Phase 8 disk backup restore smoke preserves active bytes and a newer denial', async t => {
  const { backup } = await import('node:sqlite');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const started = performance.now();
  const scratch = fs.mkdtempSync(join(tmpdir(), 'shubhavele-restore-fixture-'));
  const opened = [];
  t.after(() => {
    for (const db of opened) db.close();
    fs.rmSync(scratch, { recursive: true });
  });
  const digest = value => createHash('sha256').update(value).digest('hex');
  const inventory = (bucket, name) => {
    const file = join(scratch, name + '.json');
    const payload = Buffer.from(JSON.stringify([...bucket.rows.entries()]), 'utf8');
    fs.writeFileSync(file, payload, { flag: 'wx' });
    return { file, digest: digest(payload) };
  };
  const recoverBucket = ({ file, digest: expected }) => {
    const payload = fs.readFileSync(file);
    assert.equal(digest(payload), expected);
    const bucket = new R2Harness();
    bucket.rows = new Map(JSON.parse(payload.toString('utf8')));
    return bucket;
  };
  const restoreDB = (backupPath, expectedHash, name) => {
    const restoredFile = join(scratch, name + '.sqlite');
    fs.copyFileSync(backupPath, restoredFile, fs.constants.COPYFILE_EXCL);
    assert.equal(digest(fs.readFileSync(restoredFile)), expectedHash);
    const db = new D1Harness();
    db.sqlite.close();
    db.sqlite = new DatabaseSync(restoredFile);
    opened.push(db.sqlite);
    assert.deepEqual(db.sqlite.prepare('PRAGMA quick_check').all().map(row => row.quick_check), ['ok']);
    return db;
  };

  const source = envFixture();
  opened.push(source.DB.sqlite);
  await pay(source);
  const earlierD1 = join(scratch, 'paid-job-before-publish.sqlite');
  await backup(source.DB.sqlite, earlierD1);
  const earlierD1Hash = digest(fs.readFileSync(earlierD1));

  assert.deepEqual(await runPublicationJobs(source, { render }), { done: 1 });
  const active = await exerciseGuest(source);
  assert.equal(active.status, 200);
  const approvedBytes = Buffer.from(await active.arrayBuffer());
  const activeTag = active.headers.get('etag');
  assert.ok(activeTag);
  const earlierR2 = inventory(source.PUBLISHED_HTML, 'live-generation-one');
  const isolatedActive = await exerciseGuest({ PUBLISHED_HTML: recoverBucket(earlierR2) });
  assert.equal(isolatedActive.status, 200);
  assert.equal(isolatedActive.headers.get('etag'), activeTag);
  assert.equal(digest(Buffer.from(await isolatedActive.arrayBuffer())), digest(approvedBytes));

  await unpublish(source);
  assert.deepEqual(await runPublicationJobs(source, { render }), { done: 1 });
  const laterD1 = join(scratch, 'after-unpublish.sqlite');
  await backup(source.DB.sqlite, laterD1);
  const laterD1Hash = digest(fs.readFileSync(laterD1));
  const laterR2 = inventory(source.PUBLISHED_HTML, 'tombstone-generation-two');

  // Recover an older queued/paid DB with the separately retained newer denial.
  const restored = {
    DB: restoreDB(earlierD1, earlierD1Hash, 'restore-old-with-new-denial'),
    PUBLISHED_HTML: recoverBucket(laterR2),
  };
  assert.notEqual(restored.DB.sqlite, source.DB.sqlite);
  assert.notEqual(restored.PUBLISHED_HTML.rows, source.PUBLISHED_HTML.rows);
  assert.deepEqual(
    await reconcileRestoredPublication(restored, { invitationId: invite, publicId }),
    { generation: 2, kind: 'tombstone' },
  );
  assert.deepEqual(await runPublicationJobs(restored, { render }), { superseded: 1 });
  assert.deepEqual(restored.PUBLISHED_HTML.writes, []);
  assert.equal(restored.DB.sqlite.prepare('SELECT order_id FROM entitlements WHERE invitation_id = ?').get(invite).order_id, 'p-order');
  assert.equal((await status(restored)).state, 'unpublished');
  for (const options of [
    {},
    { method: 'HEAD' },
    { headers: { 'if-none-match': activeTag, range: 'bytes=0-31' } },
  ]) {
    const result = await exerciseGuest(restored, options);
    assert.equal(result.status, 404);
    assert.match(result.headers.get('cache-control'), /no-store/);
  }

  // Reversed recovery order is correctly held. Do not route delivery traffic
  // to this stale bucket: the delivery Worker deliberately has no DB binding.
  const quarantine = {
    DB: restoreDB(laterD1, laterD1Hash, 'restore-new-with-old-live'),
    PUBLISHED_HTML: recoverBucket(earlierR2),
  };
  await assert.rejects(reconcileRestoredPublication(quarantine, { invitationId: invite, publicId }),
    { code: 'restored-live-object-needs-operator-review' });
  assert.deepEqual(quarantine.PUBLISHED_HTML.writes, []);
  t.diagnostic('Two SQLite snapshots, two bucket inventories, and a paid invitation restored with no provider I/O.');
  t.diagnostic('Synthetic dry-run elapsed ms: ' + Math.round(performance.now() - started));
});

test('REQ-089: signed-out guest receives static invitation details, never an attendance form or Studio workflow, for each v1 template', async t => {
  // Test the frozen guest representation, not the /invitations/:id/ catalogue demos.
  // Auth, the final purchase and D1/R2 hosting are outside this disposable scope.
  const templates = Object.keys(INVITATION_TEMPLATES);
  assert.ok(templates.length > 0);
  for (const templateId of templates) await t.test(templateId, async () => {
    const env = envFixture();
    try {
      const snapshot = { templateId, title: 'Fictional family celebration', venue: 'Fictional courtyard',
        eventDate: '2028-02-29', sections: [
          { id: 'host-note', type: 'note', text: 'Please use the courtyard entrance.', enabled: true },
          { id: 'held-note', type: 'note', text: 'UNPUBLISHED_PLANNING_NOTE', enabled: false }
        ] };
      env.DB.sqlite.prepare('UPDATE invitations SET template_id=? WHERE id=?').run(templateId, invite);
      env.DB.sqlite.prepare('UPDATE revisions SET snapshot=? WHERE id=?').run(JSON.stringify(snapshot), 'revision-a');
      await pay(env);
      assert.deepEqual(await runPublicationJobs(env, { render: ({ invitationId, revisionId }) => {
        const revision = env.DB.sqlite.prepare('SELECT snapshot FROM revisions WHERE invitation_id=? AND id=?').get(invitationId, revisionId);
        return renderInvitationHtml(JSON.parse(revision.snapshot));
      } }), { done: 1 });
      env.PUBLISHED_HTML.reads.length = 0;
      const response = await exerciseGuest(env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('set-cookie'), null);
      assert.match(response.headers.get('content-security-policy'), /(?:^|; )form-action 'none'(?:;|$)/);
      const html = await response.text();
      assert.ok(html.includes(`data-template="${templateId}"`));
      assert.match(html, /<h1>Fictional family celebration<\/h1>/);
      assert.match(html, /datetime="2028-02-29"/);
      assert.match(html, /Fictional courtyard/);
      assert.match(html, /Please use the courtyard entrance\./);
      assert.doesNotMatch(html, /UNPUBLISHED_PLANNING_NOTE|<\s*(?:form|input|select|textarea|script|iframe)\b/i);
      // These patterns apply only to our authored fixture, never to free text from a host.
      assert.doesNotMatch(html, /\bRSVP\b|confirm (?:your )?attendance|guests? attending|attending guests?|guest count|[0-9]+ confirmed guests?/i);
      assert.doesNotMatch(html, /href="[^"]*(?:\/desk\/|\/review\/|\/api\/|\/app\/)/i);
      assert.deepEqual(env.PUBLISHED_HTML.reads, [liveKey]);
    } finally { env.DB.sqlite.close(); }
  });
});
