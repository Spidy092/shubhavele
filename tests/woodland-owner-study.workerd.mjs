import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';
import { freezeWoodlandStudyDraft, renderWoodlandStorybookStudy } from '../src/studio/woodland-storybook-study.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('opted-in local Woodland storybook uses the durable owner draft and never becomes the v1 or public renderer', { timeout: 100_000 }, async t => {
  const server = http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const bindings = {
    APP_ORIGIN: origin, APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: 'synthetic-local-woodland-owner-signin-secret',
    AUTH_EMAIL_OUTBOX_KEY: 'synthetic-local-woodland-owner-mail-secret',
    WOODLAND_STORYBOOK_STUDY: 'true',
    MAX_UPLOAD_BYTES: '2000000', MAX_IMAGE_DIMENSION: '1000', MAX_IMAGES_PER_INVITATION: '3',
    SHARED_PREVIEW_POLICY: JSON.stringify({ scope: 'preview', recipientVerification: 'verified-email', ownerCounts: false, pendingReserves: true, replacements: false, clock: 'issuance', replenish: false }),
  };
  const code = await build({
    stdin: {
      contents: `import app from './workers/application/index.mjs';
        globalThis.fetch = async () => { throw new Error('No outbound calls in this fixture'); };
        export default app;`,
      resolveDir: root,
    },
    bundle: true, write: false, platform: 'browser', format: 'esm',
    conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [
      ['woodland-owner', {}],
      ['woodland-off', { WOODLAND_STORYBOOK_STUDY: 'false' }],
      ['woodland-production', { APP_ENV: 'production' }],
      ['woodland-no-auth-local', { AUTH_LOCAL_DEV: 'false' }],
    ].map(([name, override]) => ({
      name, compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'app.mjs', contents: code.outputFiles[0].text }],
      bindings: { ...bindings, ...override }, d1Databases: { DB: 'woodland-owner-db' },
      r2Buckets: { DRAFTS: 'woodland-drafts', PUBLISHED_HTML: 'woodland-published', PUBLIC_ASSETS: 'woodland-assets' },
    })),
  }));
  t.after(() => mf.dispose());
  const worker = await mf.getWorker('woodland-owner');
  const db = await mf.getD1Database('DB', 'woodland-owner');
  const privateObjects = await mf.getR2Bucket('DRAFTS', 'woodland-owner');
  const migrations = path.join(root, 'workers/application/migrations');
  for (const file of (await fs.readdir(migrations)).sort()) {
    const sql = (await fs.readFile(path.join(migrations, file), 'utf8')).replace(/^\s*--.*$/gm, '');
    await db.batch(sql.split(';').map(value => value.trim()).filter(Boolean).map(value => db.prepare(value)));
  }
  const call = (route, cookie = '', body, method = body === undefined ? 'GET' : 'POST') =>
    worker.fetch(origin + route, {
      method, redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { Origin: origin, 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function account(email) {
    const password = 'Synthetic woodland birthday account 32!';
    const signup = await call('/api/auth/sign-up/email', '', { name: 'Local account fixture', email, password });
    assert.equal(signup.status, 200, await signup.clone().text());
    const outbox = await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
    const messages = await Promise.all(outbox.results.map(row => readAuthEmail(bindings, row)));
    const message = messages.find(value => value.email === email);
    assert.ok(message);
    assert.equal(new URL(message.url).origin, origin);
    const verify = await worker.fetch(message.url, { redirect: 'manual' });
    assert.ok([200, 302, 303].includes(verify.status), await verify.clone().text());
    const signIn = await call('/api/auth/sign-in/email', '', { email, password });
    assert.equal(signIn.status, 200, await signIn.clone().text());
    const cookie = signIn.headers.getSetCookie().map(header => header.split(';')[0]).join('; ');
    assert.ok(cookie);
    const session = await (await call('/api/auth/get-session', cookie)).json();
    assert.equal(session.user.emailVerified, true);
    return { cookie, id: session.user.id };
  }
  const owner = await account('woodland-owner@example.test');
  const other = await account('woodland-other@example.test');
  let draft = await (await call('/api/invitations', owner.cookie, { templateId: 'woodland-birthday' })).json();
  const invitation = '/api/invitations/' + draft.id;
  const standard = '/preview/' + draft.id + '/';
  const study = standard + 'woodland-storybook/';
  const updates = {
    ...draft.draft, title: 'A private Woodland birthday', celebrants: 'ಅನನ್ಯ', eventDate: '2028-02-29', eventTime: '15:30',
    venue: 'Fictional Oak Garden',
    sections: [
      { id: 'trail', type: 'text', enabled: true, title: 'The fox trail', text: 'Follow the leaves.' },
      { id: 'private', type: 'text', enabled: false, title: 'Private family note', text: 'Not shown to guests.' },
    ],
  };
  const save = async value => {
    const result = await call(invitation, owner.cookie, { version: draft.version, draft: value }, 'PUT');
    assert.equal(result.status, 200, await result.clone().text());
    draft = await result.json();
  };
  await save(updates);
  const rejectedClaim = await call('/api/invitations/claim-local', owner.cookie, {
    templateId: 'woodland-birthday', expectedOwnerId: owner.id, localDraftId: '32cb9ea1-33dd-410b-a9c1-ce8c9819f39a', draft: updates,
  });
  assert.equal(rejectedClaim.status, 400);
  assert.equal((await rejectedClaim.json()).error, 'invalid_template');

  for (const variant of ['woodland-off', 'woodland-production', 'woodland-no-auth-local']) {
    assert.equal((await (await mf.getWorker(variant)).fetch(origin + study)).status, 404, variant);
  }
  assert.equal((await worker.fetch('http://localhost:9' + study)).status, 404, 'request origin must match configured loopback');
  assert.equal((await call(study)).status, 401);
  assert.equal((await call(study, other.cookie)).status, 404);
  const setVerified = value => db.prepare('UPDATE "user" SET "emailVerified"=? WHERE id=?').bind(value, owner.id).run();
  await setVerified(0);
  assert.equal((await call(study, owner.cookie)).status, 404, 'the owner still needs a verified email');
  await setVerified(1);
  const oldPreview = await call(standard, owner.cookie);
  assert.equal(oldPreview.status, 200);
  const oldHTML = await oldPreview.text();
  assert.match(oldHTML, /data-layout="storybook"/);
  assert.doesNotMatch(oldHTML, /data-woodland-study/);
  const protectedPreview = await call(study, owner.cookie);
  assert.equal(protectedPreview.status, 200);
  assert.match(protectedPreview.headers.get('cache-control'), /private, no-store/);
  assert.match(protectedPreview.headers.get('x-robots-tag'), /noindex/);
  const studyHTML = await protectedPreview.text();
  assert.equal(studyHTML, renderWoodlandStorybookStudy(freezeWoodlandStudyDraft(draft.draft), { preview: true }));
  assert.doesNotMatch(studyHTML, /Not shown to guests|Tara|Cubbon Park/);
  const head = await call(study, owner.cookie, undefined, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM revisions').first()).n, 0, 'local study does not spend credit or create a revision');

  const frozenVersion = draft.version;
  const privateFrozen = study + 'frozen/' + frozenVersion + '/';
  assert.equal((await call(privateFrozen, owner.cookie)).status, 404, 'an unfrozen version cannot be rendered from the draft');
  assert.equal((await call(study, owner.cookie, { version: 0 })).status, 400);
  assert.equal((await call(study, other.cookie, { version: frozenVersion })).status, 404);
  const saved = await Promise.all([call(study, owner.cookie, { version: frozenVersion }), call(study, owner.cookie, { version: frozenVersion })]);
  assert.deepEqual(saved.map(response => response.status).sort(), [200, 201]);
  const expectedReceipt = { version: frozenVersion, templateId: 'woodland-birthday', _versions: { schema: 1, template: 2, renderer: 2 }, url: privateFrozen };
  for (const response of saved) {
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    assert.deepEqual(await response.json(), expectedReceipt);
  }
  const staged = (await privateObjects.list({ prefix: 'private-studies/woodland/1-2-2/' })).objects;
  assert.equal(staged.length, 1, 'concurrent local freezes keep one immutable object');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM revisions').first()).n, 0, 'private freeze does not create a checkout-compatible revision');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM preview_grants').first()).n, 0, 'private freeze does not issue a shared grant');
  const exactRead = await call(privateFrozen, owner.cookie);
  assert.equal(exactRead.status, 200);
  assert.match(exactRead.headers.get('cache-control'), /private, no-store/);
  assert.match(exactRead.headers.get('x-robots-tag'), /noindex/);
  const originalStudy = await exactRead.text();
  assert.equal(originalStudy, studyHTML, 'the live and frozen private study run the exact same renderer and pins');
  assert.doesNotMatch(originalStudy, /Private family note|Tara|Cubbon Park/);
  assert.equal((await call(privateFrozen, undefined)).status, 401);
  assert.equal((await call(privateFrozen, other.cookie)).status, 404);
  for (const variant of ['woodland-off', 'woodland-production', 'woodland-no-auth-local']) {
    assert.equal((await (await mf.getWorker(variant)).fetch(origin + privateFrozen)).status, 404, variant);
  }
  assert.equal((await worker.fetch('http://localhost:9' + privateFrozen)).status, 404);
  const frozenHead = await call(privateFrozen, owner.cookie, undefined, 'HEAD');
  assert.equal(frozenHead.status, 200);
  assert.equal(await frozenHead.text(), '');

  const grantResp = await call(invitation + '/previews', owner.cookie, { idempotencyKey: 'woodland-standard-v1-preview', memberEmails: [] });
  assert.equal(grantResp.status, 201, await grantResp.clone().text());
  const grant = await grantResp.json();
  const frozen = await (await call(grant.url, owner.cookie)).text();
  assert.match(frozen, /A private Woodland birthday/);
  assert.doesNotMatch(frozen, /data-woodland-study/);
  const revision = await db.prepare('SELECT snapshot FROM revisions WHERE invitation_id=?').bind(draft.id).first();
  assert.deepEqual(JSON.parse(revision.snapshot)._versions, { schema: 1, template: 1, renderer: 1 });

  server.on('request', async (req, res) => {
    // Only the owner preview endpoints are proxied to the local Workerd process.
    const name = new URL(req.url, origin).pathname;
    if (![study, standard, privateFrozen].includes(name)) return res.writeHead(404).end();
    try {
      const result = await worker.fetch(origin + name, { method: req.method, headers: req.headers });
      res.writeHead(result.status, Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
    } catch {
      res.writeHead(500).end();
    }
  });
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const external = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  await context.addCookies(owner.cookie.split('; ').map(header => {
    const pos = header.indexOf('=');
    return { name: header.slice(0, pos), value: header.slice(pos + 1), url: origin };
  }));
  const page = await context.newPage();
  assert.equal((await page.goto(origin + study)).status(), 200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(updates.title);
  await expect(page.getByRole('img', { name: /orange fox/ })).toBeVisible();
  const turn = page.getByRole('link', { name: 'Turn the page to party details' });
  await turn.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#party')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'The fox trail' })).toBeVisible();
  await expect(page.getByText('Private family note')).toHaveCount(0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal((await page.goto(origin + privateFrozen)).status(), 200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(updates.title);
  await page.getByRole('link', { name: 'Turn the page to party details' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#party')).toBeFocused();
  assert.deepEqual(external, []);

  await save({ ...draft.draft, title: 'Changed after opening the private study' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(updates.title);
  assert.equal(await (await call(privateFrozen, owner.cookie)).text(), originalStudy);
  assert.equal((await page.goto(origin + study)).status(), 200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changed after opening the private study');
  const stale = await call(study, owner.cookie, { version: frozenVersion });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error, 'woodland_study_version_changed');
  assert.equal(await (await call(grant.url, owner.cookie)).text(), frozen, 'a newer draft did not alter the prior frozen v1 grant');
  const wroteOrders = await db.prepare('SELECT count(*) AS n FROM payment_orders').first();
  assert.equal(wroteOrders.n, 0);
  await save({ ...draft.draft, sections: [{ id: 'unsupported', type: 'schedule', title: 'Schedule', text: 'No silent conversion.' }] });
  const unsupported = await call(study, owner.cookie);
  assert.equal(unsupported.status, 409);
  assert.equal((await unsupported.json()).error, 'woodland_study_unsupported_draft');
  assert.equal((await call(standard, owner.cookie)).status, 200, 'unsupported study fields do not break the current owner renderer');
  const unsupportedFreeze = await call(study, owner.cookie, { version: draft.version });
  assert.equal(unsupportedFreeze.status, 409);
  assert.equal((await unsupportedFreeze.json()).error, 'woodland_study_unsupported_draft');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhoAAAAASUVORK5CYII=', 'base64');
  const upload = await worker.fetch(origin + invitation + '/uploads', {
    method: 'POST', headers: { Cookie: owner.cookie, Origin: origin, 'Content-Type': 'image/png' }, body: png,
  });
  assert.equal(upload.status, 201, await upload.clone().text());
  await save({ ...draft.draft, coverImageAssetId: (await upload.json()).id, sections: [] });
  const mediaFreeze = await call(study, owner.cookie, { version: draft.version });
  assert.equal(mediaFreeze.status, 409);
  assert.equal((await mediaFreeze.json()).error, 'woodland_study_unsupported_draft');
  assert.equal((await call(study + 'frozen/' + draft.version + '/', owner.cookie)).status, 404);
  assert.equal((await privateObjects.list({ prefix: 'private-studies/woodland/1-2-2/' })).objects.length, 1);
  assert.equal(await (await call(grant.url, owner.cookie)).text(), frozen, 'the v1 render is still byte-identical');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM revisions').first()).n, 1, 'only v1 created a revision');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM preview_grants').first()).n, 1, 'only v1 issued a grant');
  const naadu = await (await call('/api/invitations', owner.cookie, { templateId: 'naadu' })).json();
  const otherTemplate = '/preview/' + naadu.id + '/woodland-storybook/';
  assert.equal((await call(otherTemplate, owner.cookie)).status, 404);
  assert.equal((await call(otherTemplate, owner.cookie, { version: naadu.version })).status, 404);
});
