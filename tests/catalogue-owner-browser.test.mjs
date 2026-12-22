import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { chromium, expect } from '@playwright/test';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(root, 'dist');
const types = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

const run = promisify(execFile);
async function localTlsServer(t) {
  const temp = await fs.mkdtemp(path.join(tmpdir(), 'shubhavele-checkout-tls-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const key = path.join(temp, 'key.pem');
  const cert = path.join(temp, 'cert.pem');
  await run('openssl', [
    'req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
    '-keyout', key, '-out', cert,
  ]);
  return https.createServer({ key: await fs.readFile(key), cert: await fs.readFile(cert) });
}

async function catalogueOwner(t, withCheckout) {
  await fs.access(path.join(dist, 'index.html'));
  const server = withCheckout ? await localTlsServer(t) : http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  const origin = (withCheckout ? 'https' : 'http') + '://127.0.0.1:' + port;
  const providerOrigin = withCheckout ? 'https://localhost:' + port : null;
  const bindings = {
    APP_ORIGIN: origin,
    APP_ENV: 'development',
    AUTH_LOCAL_DEV: 'true',
    AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: 'synthetic-catalogue-owner-secret-at-least-32',
    AUTH_EMAIL_OUTBOX_KEY: 'synthetic-catalogue-outbox-key-at-least-32',
    ...(withCheckout ? {
      TEST_GATEWAY_ORIGIN: providerOrigin, CASHFREE_MODE: 'sandbox', CASHFREE_CLIENT_ID: 'local-checkout-fixture',
      CASHFREE_CLIENT_SECRET: 'local-checkout-fixture-secret', PAYMENT_PRICE_PAISA: '12345',
    } : {}),
  };
  const compiled = await build({
    stdin: {
      contents: withCheckout
        ? `import app from './workers/application/index.mjs';
          import { checkoutFixture } from './tests/fixtures/checkout-provider.workerd.mjs';
          export default checkoutFixture(app);`
        : `import app from './workers/application/index.mjs';
          globalThis.fetch = async () => { throw new Error('No outbound network in this fixture'); };
          export default app;`,
      resolveDir: root,
    },
    bundle: true, write: false, platform: 'browser', format: 'esm',
    conditions: ['workerd', 'worker', 'module'], external: ['node:*', 'cloudflare:*'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{
      name: 'catalogue-owner', compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'],
      modules: [{ type: 'ESModule', path: 'app.mjs', contents: compiled.outputFiles[0].text }],
      bindings, d1Databases: { DB: 'catalogue-owner-db' },
      r2Buckets: { DRAFTS: 'catalogue-owner-drafts', PUBLISHED_HTML: 'catalogue-owner-html', PUBLIC_ASSETS: 'catalogue-owner-assets' },
    }, ...(withCheckout ? [{
      name: 'catalogue-delivery', compatibilityDate: '2026-12-01',
      modules: [{ type: 'ESModule', path: 'delivery.mjs', contents: await fs.readFile(path.join(root, 'workers/delivery/index.mjs'), 'utf8') }],
      r2Buckets: { PUBLISHED_HTML: 'catalogue-owner-html' },
    }] : [])],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'catalogue-owner');
  const migrations = path.join(root, 'workers/application/migrations');
  for (const file of (await fs.readdir(migrations)).sort()) {
    const sql = (await fs.readFile(path.join(migrations, file), 'utf8')).replace(/^\s*--.*$/gm, '');
    await db.batch(sql.split(';').map(text => text.trim()).filter(Boolean).map(text => db.prepare(text)));
  }
  const worker = await mf.getWorker('catalogue-owner');
  const delivery = withCheckout ? await mf.getWorker('catalogue-delivery') : null;
  const backendWrites = [];
  server.on('request', async (req, res) => {
    try {
      const requestOrigin = (withCheckout ? 'https' : 'http') + '://' + req.headers.host;
      const url = new URL(req.url, requestOrigin);
      if (url.origin !== requestOrigin || (requestOrigin !== origin && requestOrigin !== providerOrigin)) {
        res.writeHead(404).end();
        return;
      }
      const name = url.pathname;
      const gateway = requestOrigin === providerOrigin && ['/__fixture/checkout', '/__fixture/pay'].includes(name);
      const application = requestOrigin === origin && (name.startsWith('/api/') || name.startsWith('/preview/'));
      const guest = requestOrigin === origin && delivery && name.startsWith('/i/');
      if (gateway || application || guest) {
        if (application && ['POST', 'PUT', 'DELETE'].includes(req.method)) backendWrites.push(name);
        if (!withCheckout && /\/(?:orders|publish)\/?$/.test(name) && req.method !== 'GET') {
          res.writeHead(501).end('Payments and publishing are not exercised here.');
          return;
        }
        const body = [];
        for await (const chunk of req) body.push(chunk);
        const result = await (guest ? delivery : worker).fetch(url, {
          method: req.method, headers: req.headers, redirect: 'manual',
          ...(body.length ? { body: Buffer.concat(body) } : {}),
        });
        const headers = Object.fromEntries(result.headers);
        const cookies = result.headers.getSetCookie();
        if (cookies.length) headers['set-cookie'] = cookies;
        res.writeHead(result.status, headers).end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      if (requestOrigin !== origin) return res.writeHead(404).end();
      const file = path.resolve(dist, '.' + decodeURIComponent(name) + (name.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(dist + path.sep)) return res.writeHead(404).end();
      const body = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(body);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', ignoreHTTPSErrors: withCheckout });
  let sdkLoads = 0;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.origin === providerOrigin) return route.continue();
    if (withCheckout && url.href === 'https://sdk.cashfree.com/js/v3/cashfree.js') {
      sdkLoads++;
      return route.fulfill({ contentType: 'text/javascript', body: `
        window.Cashfree=({mode})=>({checkout({paymentSessionId,redirectTarget}){
          if(mode!=='sandbox'||redirectTarget!=='_self'||!paymentSessionId.startsWith('local_shv_'))
            throw new Error('Non-fixture checkout settings');
          location.assign(${JSON.stringify(providerOrigin)}+'/__fixture/checkout?session='+encodeURIComponent(paymentSessionId));
          return new Promise(()=>{});
        }});` });
    }
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();

  await page.goto(origin + '/#collection');
  const collection = page.locator('#collection');
  const card = collection.locator('article').filter({ has: page.getByRole('heading', { name: 'Naadu', exact: true }) });
  await expect(collection.locator('a[href^="/app/?template="]')).toHaveCount(1);
  const entry = card.getByRole('link', { name: 'Customize Naadu' });
  await expect(entry).toHaveAttribute('href', '/app/?template=naadu');
  await entry.scrollIntoViewIfNeeded();
  await expect(entry).toBeInViewport();
  assert.ok((await entry.boundingBox()).height >= 44);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

  await card.getByRole('link', { name: /Naadu.*Open demo/ }).click();
  await expect(page).toHaveURL(origin + '/invitations/naadu/');
  await page.getByRole('link', { name: 'Customize Naadu' }).click();
  await expect(page).toHaveURL(origin + '/app/?template=naadu');
  await expect(page.getByRole('heading', { name: 'Start your invitation' })).toBeVisible();
  await expect(page.locator('#auth')).toBeHidden();
  await page.locator('#guest-title').fill('A private invitation');
  await page.locator('#guest-celebrants').fill('ಮೀರಾ ಮತ್ತು ಕಿರಣ್');
  await page.getByRole('button', { name: 'Add a ceremony' }).click();
  await page.getByLabel('Ceremony 1 name').fill('Mehendi at home');
  await page.getByRole('button', { name: 'Add a ceremony' }).click();
  await page.getByLabel('Ceremony 2 name').fill('Private rehearsal');
  await page.getByLabel('Show ceremony 2').uncheck();
  await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
  await page.getByRole('button', { name: 'Preview invitation' }).click();
  const localPreview = page.frameLocator('#guest-preview');
  await expect(localPreview.getByText('A private invitation', { exact: true })).toBeVisible();
  await expect(localPreview.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(localPreview.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  assert.deepEqual(backendWrites, [], 'guest edits and preview sent no writes');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n, 0);

  await page.getByRole('button', { name: 'Sign in to save', exact: true }).click();
  const auth = page.locator('#auth');
  await auth.getByRole('button', { name: 'Create an account' }).click();
  const email = 'catalogue-owner@example.test';
  const password = 'A fictional catalogue owner 65!';
  await auth.getByLabel('Name', { exact: true }).fill('Catalogue fixture');
  await auth.getByLabel('Email', { exact: true }).fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.locator('#auth-submit').click();
  await expect(auth.locator('#auth-result')).toContainText('Check your inbox');
  const outbox = await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose = 'verify'").first();
  assert.ok(outbox, 'actual signup created a local verification message');
  const verification = await readAuthEmail(bindings, outbox);
  assert.equal(new URL(verification.url).origin, origin);
  await page.goto(verification.url);
  await expect(page).toHaveURL(origin + '/app/?template=naadu');
  await expect(page.locator('#guest-title')).toHaveValue('A private invitation');

  // Email verification can establish a session or require a separate sign-in.
  const claim = page.getByRole('button', { name: 'Save draft to this account' });
  await expect(claim.or(page.getByRole('button', { name: 'Sign in to save', exact: true }))).toBeVisible();
  if (!(await claim.isVisible())) {
    await page.getByRole('button', { name: 'Sign in to save', exact: true }).click();
    await auth.getByLabel('Email', { exact: true }).fill(email);
    await auth.getByLabel('Password', { exact: true }).fill(password);
    await auth.locator('#auth-submit').click();
  }
  await expect(claim).toBeEnabled();
  await claim.click();
  const savedLink = page.getByRole('link', { name: 'Open saved draft' });
  await expect(savedLink).toBeVisible();
  const href = await savedLink.getAttribute('href');
  assert.match(href, /^\/app\/\?invitation=[a-f0-9-]{36}$/);
  await savedLink.click();
  await expect(page).toHaveURL(origin + href);
  const ownerEditor = page.locator('#editor');
  await expect(ownerEditor.getByLabel('Invitation title')).toHaveValue('A private invitation');
  await expect(ownerEditor.getByLabel('Who are we celebrating?')).toHaveValue('ಮೀರಾ ಮತ್ತು ಕಿರಣ್');
  await expect(page.locator('#owner-ceremony-list').getByLabel('Show ceremony 2')).not.toBeChecked();
  await page.reload();
  await expect(ownerEditor.getByLabel('Invitation title')).toHaveValue('A private invitation');

  const id = new URL(href, origin).searchParams.get('invitation');
  const preview = origin + '/preview/' + id + '/';
  const unsigned = await (withCheckout ? worker.fetch(preview) : fetch(preview));
  assert.equal(unsigned.status, 401, 'signed-out visitor cannot open the private preview');
  const privatePage = await context.newPage();
  assert.equal((await privatePage.goto(preview)).status(), 200);
  await expect(privatePage.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(privatePage.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n, 1);
  assert.equal(backendWrites.filter(name => name.endsWith('/claim-local')).length, 1);
  assert.ok(!backendWrites.some(name => /\/(?:orders|publish)\/?$/.test(name)));
  return { page, context, browser, worker, db, origin, providerOrigin, id, href, privatePage, backendWrites, sdkLoads: () => sdkLoads };
}

test('choose Naadu from the real catalogue, preview without signing in, claim and reopen as the owner', { timeout: 100_000 },
  t => catalogueOwner(t, false));

test('real catalogue to cross-site synthetic checkout return and frozen signed-out publication', { timeout: 120_000 }, async t => {
  const f = await catalogueOwner(t, true);
  const route = '/api/invitations/' + f.id;
  const checkout = f.page.locator('#checkout');
  await expect(checkout.getByText('Sandbox test only: ₹123.45. No real charge.')).toBeVisible();
  await checkout.getByLabel('Customer phone').fill('9000000000');
  const creation = f.page.waitForResponse(response => response.url() === f.origin + route + '/orders' && response.request().method() === 'POST');
  await checkout.getByRole('button', { name: 'Continue to checkout' }).click();
  const createResponse = await creation;
  assert.equal(createResponse.status(), 200);
  const order = await createResponse.json();
  assert.equal(order.status, 'active');
  assert.equal(order.amountPaisa, 12345);
  assert.equal(order.currency, 'INR');
  assert.equal(order.paymentMode, 'sandbox');
  await expect(f.page).toHaveURL(new RegExp('/__fixture/checkout\\?session=local_shv_'));
  assert.equal(new URL(f.page.url()).origin, f.providerOrigin);
  await expect(f.page.getByRole('heading', { name: 'Local checkout fixture' })).toBeVisible();
  await expect(f.page.getByText('INR 123.45', { exact: true })).toBeVisible();

  await f.privatePage.goto(f.origin + f.href);
  const originalPreview = f.privatePage.getByRole('link', { name: 'Preview checkout version (private)' });
  await expect(originalPreview).toBeVisible();
  const frozenPath = new URL(await originalPreview.getAttribute('href'), f.origin);
  assert.equal(frozenPath.pathname, '/preview/' + f.id + '/checkout/' + order.orderId + '/');
  const frozen = await f.context.newPage();
  assert.equal((await frozen.goto(frozenPath.href)).status(), 200);
  await expect(frozen.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(frozen.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  const parts = async page => Promise.all([
    page.locator('main').evaluate(node => node.outerHTML), page.locator('style').first().textContent(),
  ]);
  const frozenParts = await parts(frozen);

  const editing = f.privatePage.locator('#editor');
  await editing.getByLabel('Invitation title').fill('Private edit while payment was open');
  await editing.getByRole('button', { name: 'Save changes' }).click();
  await expect(editing.locator('#save-state')).toHaveText('Saved');
  const stored = await f.db.prepare('SELECT draft,public_id FROM invitations WHERE id=?').bind(f.id).first();
  assert.equal(JSON.parse(stored.draft).title, 'Private edit while payment was open');

  const statusUrl = f.origin + '/api/orders/' + order.orderId;
  const before = f.page.waitForResponse(response => response.url() === statusUrl && response.request().method() === 'GET');
  const check = f.page.waitForResponse(response => response.url() === statusUrl && response.request().method() === 'POST');
  await f.page.getByRole('button', { name: 'Confirm synthetic payment' }).click();
  assert.equal((await (await before).json()).entitled, false, 'the return URL alone does not grant paid rights');
  const confirmed = await check;
  assert.equal(confirmed.status(), 200);
  const paid = await confirmed.json();
  assert.equal(paid.entitled, true);
  assert.equal(paid.orderId, order.orderId);
  assert.equal(paid.revisionId, order.revisionId);
  await expect(f.page).toHaveURL(f.origin + '/app/?order_id=' + order.orderId);
  await expect(f.page.locator('#payment-status')).toContainText('Payment confirmed');
  await expect(f.page.locator('#publication-status')).toContainText('Your invitation is being published');
  const guestLink = f.page.getByRole('link', { name: 'Open permanent invitation' });
  await expect(guestLink).toBeHidden();

  const guestPath = '/i/' + stored.public_id + '/';
  const guestContext = await f.browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  await guestContext.route('**/*', request => new URL(request.request().url()).origin === f.origin
    ? request.continue() : request.abort('blockedbyclient'));
  const guest = await guestContext.newPage();
  assert.equal((await guest.goto(frozenPath.href)).status(), 401);
  assert.equal((await guest.goto(f.origin + guestPath)).status(), 404);
  assert.equal((await f.worker.fetch(f.origin + '/__fixture/run-publication', { method: 'POST' })).status, 200);
  await f.page.getByRole('button', { name: 'Check publishing status' }).click();
  await expect(guestLink).toHaveAttribute('href', f.origin + guestPath);
  assert.equal((await guest.goto(f.origin + guestPath)).status(), 200);
  assert.deepEqual(await parts(guest), frozenParts);
  await expect(guest.getByText('A private invitation', { exact: true })).toBeVisible();
  await expect(guest.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(guest.getByText('Private edit while payment was open', { exact: true })).toHaveCount(0);
  await expect(guest.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  assert.deepEqual(await guestContext.cookies(f.origin), []);
  assert.deepEqual(await (await f.worker.fetch(f.origin + '/__fixture/evidence')).json(), { creates: 1, confirmations: 1 });
  assert.equal(f.sdkLoads(), 1);
  assert.equal(f.backendWrites.filter(name => name === route + '/orders').length, 1);
  assert.equal(f.backendWrites.filter(name => name === '/api/orders/' + order.orderId).length, 1);
  assert.equal(f.backendWrites.filter(name => name === '/api/webhooks/cashfree').length, 0);
  assert.equal((await f.db.prepare('SELECT count(*) AS n FROM entitlements WHERE order_id=?').bind(order.orderId).first()).n, 1);
});
