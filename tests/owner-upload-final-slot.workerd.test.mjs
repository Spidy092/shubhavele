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
const images = [
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO41CMHAAOwAX3z2KkBAAAAAElFTkSuQmCC',
].map(encoded => Buffer.from(encoded, 'base64'));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

// Keep the workerd app, native R2 write and D1 admission unchanged. Pause both
// requests after their private bytes reach R2, before returning to the handler.
const wrapper = `
import app from './workers/application/index.mjs';
export default {
  async fetch(request, env, ctx) {
    const headers = new Headers(request.headers);
    const gate = headers.get('x-fixture-photo-slot');
    if (!gate) return app.fetch(request, env, ctx);
    if (request.method !== 'POST' || !new URL(request.url).pathname.endsWith('/uploads')) {
      return new Response(null, { status: 500 });
    }
    headers.delete('x-fixture-photo-slot');
    const bucket = env.DRAFTS;
    const DRAFTS = {
      delete: bucket.delete.bind(bucket),
      async put(key, ...args) {
        const saved = await bucket.put(key, ...args);
        if (key.startsWith('owned/')) {
          const ready = await env.PAUSE.fetch('https://fixture.invalid/ready/' + gate);
          if (!ready.ok) throw new Error('Synthetic fixture barrier did not release');
        }
        return saved;
      },
    };
    return app.fetch(new Request(request, { headers }), { ...env, DRAFTS }, ctx);
  },
};`;

test('two verified owner sessions contend for the last photo slot without changing either saved invitation', { timeout: 90_000 }, async t => {
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'), BETTER_AUTH_SECRET: randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES: '500000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '2',
  };
  const { outputFiles } = await build({
    stdin: { contents: wrapper, resolveDir: root }, bundle: true, write: false, platform: 'browser',
    format: 'esm', conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const bothReady = deferred(), release = deferred(), arrivals = [], egress = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: ['DRAFTS'], outboundService: 'no-egress',
      serviceBindings: {
        async PAUSE(request) {
          arrivals.push(new URL(request.url).pathname);
          if (arrivals.length === 2) bothReady.resolve();
          await release.promise;
          return new Response(null, { status: 204 });
        },
      },
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
      serviceBindings: {
        RECORD(request) {
          egress.push(new URL(request.url).hostname);
          return new Response(null, { status: 502 });
        },
      },
    },
  ] }));
  t.after(async () => {
    release.resolve();
    await runtime.dispose();
    assert.deepEqual(egress, []);
  });
  const db = await runtime.getD1Database('DB', 'app-fixture');
  const bucket = await runtime.getR2Bucket('DRAFTS', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }
  function request(path, { cookie, method = 'GET', json, image, label, attempt } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    return runtime.dispatchFetch(url, {
      method, redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}), ...(['GET', 'HEAD'].includes(method) ? {} : { origin }),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(image ? { 'content-type': 'image/png' } : {}),
        ...(attempt ? { 'X-Upload-Attempt': attempt } : {}),
        ...(label ? { 'x-fixture-photo-slot': label } : {}),
      },
      ...(json ? { body: JSON.stringify(json) } : image ? { body: image } : {}),
    });
  }
  const json = async (response, status) => {
    assert.equal(response.status, status);
    return response.json();
  };
  const post = (path, value, cookie) => request(path, { method: 'POST', json: value, cookie });
  const email = 'photo-slot-owner@example.invalid';
  const password = 'Fictional photo-owner passphrase ' + randomBytes(12).toString('hex');
  const signedUp = await json(await post('/api/auth/sign-up/email', { name: 'Fictional owner', email, password }), 200);
  const verified = await readAuthEmail(bindings, await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(verified.email, email);
  const verification = await request(verified.url);
  assert.ok([302, 303].includes(verification.status));
  await verification.body?.cancel();

  async function signIn() {
    const response = await post('/api/auth/sign-in/email', { email, password });
    const header = response.headers.getSetCookie().find(value => value.startsWith('__Secure-better-auth.session_token='));
    await json(response, 200);
    assert.ok(header);
    const cookie = header.split(';')[0];
    const session = await json(await request('/api/auth/get-session', { cookie }), 200);
    assert.equal(session.user.id, signedUp.user.id);
    assert.equal(session.user.emailVerified, true);
    return cookie;
  }
  const tabA = await signIn(), tabB = await signIn();
  assert.notEqual(tabA, tabB);

  const upload = (draft, cookie, image, label) =>
    request('/api/invitations/' + draft.id + '/uploads', { cookie, method: 'POST', image, label });
  const newDraft = async title => {
    const row = await json(await post('/api/invitations', { templateId: 'naadu' }, tabA), 201);
    const cover = await json(await upload(row, tabA, images[0]), 201);
    const saved = await json(await request('/api/invitations/' + row.id, { cookie: tabA, method: 'PUT',
      json: { version: row.version,
        draft: { ...row.draft, title, eventDate: '2028-02-29', coverImageAssetId: cover.id, coverImageAlt: 'Fictional cover' } },
    }), 200);
    return { saved, cover };
  };
  const left = await newDraft('Fictional first invitation');
  const right = await newDraft('Fictional second invitation');
  const privateBytes = async (path, cookie) => {
    const response = await request(path, { cookie });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    return Buffer.from(await response.arrayBuffer());
  };
  const previews = await Promise.all([left, right].map(item => privateBytes('/preview/' + item.saved.id + '/', tabB)));
  assert.ok(previews.every((html, i) => html.includes([left.cover.url, right.cover.url][i])));
  const keys = async draft => (await bucket.list({ prefix: 'owned/' + draft.id + '/' })).objects.map(item => item.key).sort();
  const rows = async draft => (await db.prepare('SELECT id,storage_key FROM media WHERE invitation_id=? ORDER BY storage_key').bind(draft.id).all()).results;
  const originalLeft = await rows(left.saved), originalRight = await rows(right.saved);
  assert.equal(originalLeft.length, 1);
  assert.equal(originalRight.length, 1);

  const contenders = [upload(left.saved, tabA, images[0], 'first'), upload(left.saved, tabB, images[1], 'second')];
  let timer, prepared;
  try {
    await Promise.race([
      bothReady.promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Both uploads must prepare native R2 objects before D1 admission')), 10_000); }),
    ]);
    assert.deepEqual(arrivals.slice().sort(), ['/ready/first', '/ready/second']);
    prepared = await keys(left.saved);
    assert.equal(prepared.length, 3, 'the original and both candidate bytes reached private R2');
    assert.deepEqual(await rows(left.saved), originalLeft, 'no new D1 row before the barrier release');
  } finally {
    clearTimeout(timer);
    release.resolve();
  }
  const responses = await Promise.all(contenders);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
  const winnerIndex = responses.findIndex(response => response.status === 201);
  const winner = await json(responses[winnerIndex], 201);
  const refused = responses[1 - winnerIndex];
  assert.match(refused.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await json(refused, 409), { error: 'image_limit' });
  const retained = await rows(left.saved), retainedKeys = await keys(left.saved);
  assert.deepEqual(retained.map(row => row.id).sort(), [left.cover.id, winner.id].sort());
  assert.deepEqual(retainedKeys, retained.map(row => row.storage_key));
  const discarded = prepared.filter(key => !retainedKeys.includes(key));
  assert.equal(discarded.length, 1);
  assert.equal(await bucket.head(discarded[0]), null, 'losing upload bytes were cleaned');
  assert.deepEqual(await privateBytes(winner.url, tabB), images[winnerIndex]);
  assert.deepEqual(await privateBytes(left.cover.url, tabA), images[0]);

  assert.deepEqual(await rows(right.saved), originalRight, 'the other invitation is not charged a photo slot');
  const path = '/api/invitations/' + right.saved.id + '/uploads';
  const attempt = crypto.randomUUID();
  const uploadRequest = {method:'POST', cookie:tabB, image:images[1], attempt};
  const receipt = await json(await request(path, uploadRequest), 201);
  assert.deepEqual(await json(await request(path, {cookie:tabA, attempt}), 200), receipt);
  assert.deepEqual(await json(await request(path, uploadRequest), 201), receipt);
  assert.equal((await request(path, {...uploadRequest,image:images[0]})).status,409);
  assert.equal((await request(path, {...uploadRequest,attempt:crypto.randomUUID()})).status,409);
  assert.equal((await request(path, {...uploadRequest,attempt:'invalid'})).status,400);
  assert.equal((await request('/api/invitations/'+left.saved.id+'/uploads',{cookie:tabA,attempt})).status,404);
  assert.equal((await keys(right.saved)).length,2);
  assert.equal((await rows(right.saved)).length, 2, 'the second invitation still has its own final slot');
  for (const [index, item] of [left, right].entries()) {
    assert.deepEqual(await json(await request('/api/invitations/' + item.saved.id, { cookie: tabB }), 200), item.saved);
    assert.deepEqual(await privateBytes('/preview/' + item.saved.id + '/', tabB), previews[index]);
  }
  for (const table of ['revisions', 'preview_grants', 'payment_orders', 'publication_jobs']) {
    assert.equal(await db.prepare('SELECT count(*) AS n FROM ' + table).first('n'), 0, table);
  }
});
