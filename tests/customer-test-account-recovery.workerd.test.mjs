import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const origin = 'https://localhost:8788';
const root = fileURLToPath(new URL('..', import.meta.url));
const cover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQy9sHAAH4AUsjwV/pAAAAAElFTkSuQmCC', 'base64');

test('loopback TEST rehearsal recovers the exact private draft, preview and photo after account recovery', { timeout: 90_000 }, async t => {
  // The product capture mode intentionally works only in development + loopback.
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: randomBytes(36).toString('hex'), AUTH_EMAIL_OUTBOX_KEY: randomBytes(36).toString('hex'),
    MAX_UPLOAD_BYTES: '500000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '3',
  };
  const { outputFiles } = await build({
    stdin: { contents: "export { default } from './workers/application/index.mjs';", resolveDir: root },
    bundle: true, write: false, platform: 'browser', format: 'esm',
    conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const outbound = [];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: 'app-fixture', compatibilityDate: '2026-12-10', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'application.mjs', contents: outputFiles[0].text }],
      bindings, d1Databases: ['DB'], r2Buckets: ['DRAFTS'], outboundService: 'no-egress',
    },
    {
      name: 'no-egress', compatibilityDate: '2026-12-10', modules: true,
      script: 'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
      serviceBindings: {
        RECORD(request) {
          outbound.push(new URL(request.url).hostname);
          return new Response(null, { status: 502 });
        },
      },
    },
  ] }));
  t.after(async () => {
    await runtime.dispose();
    assert.deepEqual(outbound, [], 'no provider or network requests left the fixture');
  });
  const db = await runtime.getD1Database('DB', 'app-fixture');
  for (const name of ['0001_auth.sql', '0002_invitations.sql', '0003_payments.sql', '0004_publication.sql']) {
    const sql = await readFile(new URL('../workers/application/migrations/' + name, import.meta.url), 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(line => line.trim()).filter(Boolean);
    await db.batch(statements.map(statement => db.prepare(statement)));
  }

  function request(path, { method = 'GET', cookie, json, image } = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin, 'all requests stay in the disposable test application');
    return runtime.dispatchFetch(url, {
      method, redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}), ...(['GET', 'HEAD'].includes(method) ? {} : { origin }),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(image ? { 'content-type': 'image/png' } : {}),
      },
      ...(json ? { body: JSON.stringify(json) } : image ? { body: image } : {}),
    });
  }
  const post = (path, json, cookie) => request(path, { method: 'POST', cookie, json });
  const body = async (response, status, label) => {
    assert.equal(response.status, status, label);
    return response.json();
  };
  const email = 'recovery-owner@example.invalid';
  const oldPassword = 'Fictional original passphrase ' + randomBytes(12).toString('hex');
  const newPassword = 'Fictional replacement passphrase ' + randomBytes(12).toString('hex');
  const sessionCookie = response =>
    response.headers.getSetCookie().find(header => header.startsWith('__Secure-better-auth.session_token='));
  const captureLink = async purpose => {
    const rows = await db.prepare('SELECT * FROM auth_email_outbox WHERE purpose=?').bind(purpose).all();
    assert.equal(rows.results.length, 1, purpose);
    assert.equal(rows.results[0].state, 'queued');
    assert.equal(rows.results[0].attempts, 0, 'capture must not attempt a delivery');
    const mail = await readAuthEmail(bindings, rows.results[0]);
    assert.equal(mail.email, email);
    const link = new URL(mail.url);
    assert.equal(link.origin, origin);
    return link;
  };
  const capabilities = await body(await request('/api/auth/capabilities'), 200, 'only local capture auth is enabled');
  assert.deepEqual(capabilities, { google: false, password: true });
  const signup = await post('/api/auth/sign-up/email', { name: 'Fictional TEST owner', email, password: oldPassword });
  assert.equal(sessionCookie(signup), undefined, 'signup does not sign in an unverified account');
  const { user: { id: ownerId, emailVerified } } = await body(signup, 200, 'signup');
  assert.equal(emailVerified, false);
  const verifyLink = await captureLink('verify');
  assert.equal(verifyLink.pathname, '/api/auth/verify-email');
  const verified = await request(verifyLink);
  assert.ok([302, 303].includes(verified.status), 'verification uses the actual Better Auth link');
  assert.equal(sessionCookie(verified), undefined, 'verification does not silently establish a session');
  await verified.body?.cancel();

  async function signIn(password) {
    const response = await post('/api/auth/sign-in/email', { email, password });
    const created = sessionCookie(response);
    await body(response, 200, 'sign-in');
    assert.ok(created);
    assert.match(created, /;\s*HttpOnly\b/i);
    assert.match(created, /;\s*Secure\b/i);
    assert.match(created, /;\s*SameSite=Lax\b/i);
    assert.doesNotMatch(created, /;\s*Domain=/i, 'session cookie stays host-only');
    const cookie = created.split(';')[0];
    const session = await body(await request('/api/auth/get-session', { cookie }), 200, 'session');
    assert.equal(session.user.id, ownerId);
    assert.equal(session.user.emailVerified, true);
    return cookie;
  }
  const [formerFirst, formerSecond] = [await signIn(oldPassword), await signIn(oldPassword)];
  assert.notEqual(formerFirst, formerSecond, 'two ordinary former owner devices have distinct sessions');
  const localDraft = {
    templateId: 'naadu', expectedOwnerId: ownerId, localDraftId: randomUUID(),
    draft: { templateId: 'naadu', title: 'Fictional starting draft', eventDate: '2028-02-29' },
  };
  const claim = await body(await post('/api/invitations/claim-local', localDraft, formerFirst), 201, 'claim draft');
  const draftPath = '/api/invitations/' + claim.id;
  const previewPath = '/preview/' + claim.id + '/';
  const media = await body(await request(draftPath + '/uploads', { method: 'POST', cookie: formerFirst, image: cover }), 201, 'upload cover');
  const hiddenTitle = 'Fictional hidden rehearsal';
  const visibleTitle = 'Fictional saved invitation';
  const saved = await body(await request(draftPath, {
    method: 'PUT', cookie: formerFirst, json: { version: claim.version, draft: {
      ...claim.draft, title: visibleTitle, coverImageAssetId: media.id, coverImageAlt: 'Fictional test cover',
      ceremonies: [
        { id: 'visible-ceremony', enabled: true, title: 'Fictional welcome', date: '2028-02-29', time: '18:30', timeZone: 'Asia/Kolkata' },
        { id: 'hidden-ceremony', enabled: false, title: hiddenTitle },
      ],
    } },
  }), 200, 'save exact draft');
  assert.equal(saved.version, claim.version + 1);
  assert.equal(saved.draft.ceremonies[1].title, hiddenTitle, 'the hidden ceremony belongs to the owned saved draft');

  async function privateBytes(path, cookie) {
    const response = await request(path, { cookie });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    return Buffer.from(await response.arrayBuffer());
  }
  const before = await privateBytes(previewPath, formerSecond);
  const html = before.toString('utf8');
  assert.ok(html.includes(visibleTitle) && html.includes('Fictional welcome') && html.includes(media.url));
  assert.ok(!html.includes(hiddenTitle), 'the hidden ceremony is absent from private preview HTML');
  assert.deepEqual(await privateBytes(media.url, formerSecond), cover);

  // The regular public reset form produces only a local outbox record; a clean
  // device follows the exact reset route and then signs in to the same account.
  await body(await post('/api/auth/request-password-reset', { email, redirectTo: '/app/?mode=reset' }), 200, 'request password recovery');
  const resetLink = await captureLink('reset');
  assert.match(resetLink.pathname, /^\/api\/auth\/reset-password\//);
  const challenge = await request(resetLink);
  assert.ok([302, 303].includes(challenge.status), 'captured link opens the normal reset route');
  const destination = new URL(challenge.headers.get('location'), origin);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, '/app/');
  assert.equal(destination.searchParams.get('mode'), 'reset');
  const token = destination.searchParams.get('token');
  assert.ok(token);
  await challenge.body?.cancel();
  const completed = await post('/api/auth/reset-password', { token, newPassword });
  assert.equal(sessionCookie(completed), undefined, 'reset does not silently establish a session');
  await body(completed, 200, 'finish password recovery');

  const oldPasswordResult = await post('/api/auth/sign-in/email', { email, password: oldPassword });
  assert.equal(oldPasswordResult.status, 401);
  assert.equal(sessionCookie(oldPasswordResult), undefined);
  await oldPasswordResult.body?.cancel();

  for (const cookie of [undefined, formerFirst, formerSecond]) {
    assert.equal(await body(await request('/api/auth/get-session', { cookie }), 200, 'no active session'), null);
    for (const path of [draftPath, previewPath, media.url]) {
      const denied = await request(path, { cookie });
      assert.match(denied.headers.get('cache-control'), /no-store/);
      assert.deepEqual(await body(denied, 401, 'draft, preview and media require the replacement sign-in'), { error: 'sign_in_required' });
    }
  }
  const recovered = await signIn(newPassword);
  assert.notEqual(recovered, formerFirst);
  assert.notEqual(recovered, formerSecond);
  assert.deepEqual(await body(await request('/api/invitations', { cookie: recovered }), 200, 'recover exact list'), { invitations: [saved] });
  assert.deepEqual(await body(await request(draftPath, { cookie: recovered }), 200, 'recover exact saved draft'), saved);
  assert.deepEqual(await privateBytes(previewPath, recovered), before, 'owner preview HTML is byte-identical');
  assert.deepEqual(await privateBytes(media.url, recovered), cover, 'private cover is byte-identical');
  assert.deepEqual(await body(await post('/api/invitations/claim-local', localDraft, recovered), 200, 'recover idempotent original claim'), saved);
  assert.deepEqual((await db.prepare('SELECT id,owner_id,draft_version FROM invitations').all()).results,
    [{ id: saved.id, owner_id: ownerId, draft_version: saved.version }]);
  for (const table of ['revisions', 'preview_grants', 'payment_orders', 'publication_jobs']) {
    assert.equal(await db.prepare('SELECT count(*) AS n FROM ' + table).first('n'), 0, table);
  }
});
