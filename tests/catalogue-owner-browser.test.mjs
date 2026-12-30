import jsQR from 'jsqr';
import {apply as changeCommerce,overview,records} from '../workers/application/commerce.mjs';
import deliveryWorker from '../workers/delivery/index.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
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

async function catalogueOwner(t, withCheckout, mediaJourney = false, commerce = mediaJourney, recoveryJourney = false) {
  if (recoveryJourney) assert.ok(!withCheckout && !mediaJourney && !commerce);
  await fs.access(path.join(dist, 'index.html'));
  const server = withCheckout ? await localTlsServer(t) : http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const port = server.address().port;
  const origin = (withCheckout ? 'https' : 'http') + '://127.0.0.1:' + port;
  const providerOrigin = withCheckout ? 'https://localhost:' + port : null;
  const bindings = {
    APP_ORIGIN: origin,
    ...(commerce ? { TEST_COMMERCE:'enabled' } : {}),
    ...(mediaJourney ? {
      MAX_UPLOAD_BYTES: '1048576', MAX_IMAGE_DIMENSION: '2048', MAX_IMAGES_PER_INVITATION: '8',
      PUBLIC_ASSET_ORIGIN: origin,
      SHARED_PREVIEW_POLICY: JSON.stringify({scope:'preview',recipientVerification:'verified-email',
        ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
    } : {}),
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
  async function configure(version,amountPaisa,days,expected){
    for(const action of ['draft','submit','approve','activate']){
      await changeCommerce(db,action==='approve'?'reviewer':'author',{
        expected:expected++,action,target:version,amountPaisa,days,subscriptionDays:30,validUntil:Date.UTC(2099,0,1),reason:'Synthetic checkout'
      });
    }
  }
  if(commerce) await configure('test-garden-v1',12345,14,0);
  const publishedBucket = await mf.getR2Bucket('PUBLISHED_HTML','catalogue-owner');
  const worker = await mf.getWorker('catalogue-owner');
  const delivery = withCheckout ? await mf.getWorker('catalogue-delivery') : null;
  const assets = await mf.getR2Bucket('PUBLIC_ASSETS', 'catalogue-owner');
  const backendWrites = [];
  let intentionallyAbandonedReturn = null, interceptedReturns = 0;
  server.on('request', async (req, res) => {
    try {
      const requestOrigin = (withCheckout ? 'https' : 'http') + '://' + req.headers.host;
      const url = new URL(req.url, requestOrigin);
      if (url.origin !== requestOrigin || (requestOrigin !== origin && requestOrigin !== providerOrigin)) {
        res.writeHead(404).end();
        return;
      }
      if (requestOrigin === origin && url.href === intentionallyAbandonedReturn) {
        interceptedReturns++;
        res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
        return;
      }
      const name = url.pathname;
      if (mediaJourney && requestOrigin === origin && name.startsWith('/customers/') && req.method === 'GET') {
        const asset = await assets.get(name.slice(1));
        if (!asset) return res.writeHead(404).end();
        return res.writeHead(200, {'Content-Type':asset.httpMetadata.contentType}).end(Buffer.from(await asset.arrayBuffer()));
      }
      const gateway = requestOrigin === providerOrigin && ['/__fixture/checkout', '/__fixture/pay', '/__fixture/return-unpaid'].includes(name);
      const application = requestOrigin === origin && (name.startsWith('/api/') || name.startsWith('/preview/') || name.startsWith('/share-preview/'));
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
    if (recoveryJourney && (['image','media'].includes(route.request().resourceType()) || /\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))) return route.abort('blockedbyclient');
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

  if (recoveryJourney) {
    // Existing direct ordinary entry: no unrelated catalogue/demo/media journey.
    await page.goto(origin + '/app/?template=naadu');
  } else {
  await page.goto(origin + '/#collection');
  const collection = page.locator('#collection');
  const card = collection.locator('article').filter({ has: page.getByRole('heading', { name: 'Naadu', exact: true }) });
  await expect(collection.locator('a[href^="/app/?template="]')).toHaveCount(1);
  if (mediaJourney) {
    await collection.locator('[data-filter="birthday"]').click();
    await expect(card).toBeHidden();
    await collection.locator('[data-filter="wedding"]').click();
    await expect(card).toBeVisible();
  }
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
  }
  await expect(page.getByRole('heading', { name: 'Create your invitation' })).toBeVisible();
  await expect(page.locator('#auth')).toBeHidden();
  await page.locator('#guest-title').fill('A private invitation');
  await page.locator('#guest-celebrants').fill('ಮೀರಾ ಮತ್ತು ಕಿರಣ್');
  await page.getByRole('button', { name: 'Add a ceremony' }).click();
  await page.getByLabel('Ceremony 1 name').fill('Mehendi at home');
  await page.getByRole('button', { name: 'Add a ceremony' }).click();
  await page.getByLabel('Ceremony 2 name').fill('Private rehearsal');
  await page.getByLabel('Show ceremony 2').uncheck();
  let sample;
  if (mediaJourney) {
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      canvas.getContext('2d').fillRect(0,0,8,8);
      return canvas.toDataURL().split(',')[1];
    });
    sample = {name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
    await page.locator('#guest-local-photo-files').setInputFiles(sample);
    await expect(page.locator('#guest-local-photo-list img')).toHaveCount(1);
  }
  await page.locator('#guest-add-section').click();
  await page.getByLabel('Section 1 title', { exact: true }).fill('Arrival details');
  await page.getByLabel('Section 1 text', { exact: true }).fill('Meet at the garden gate');
  await page.getByRole('button', { name: 'Duplicate section 1', exact: true }).click();
  await page.getByLabel('Section 2 text', { exact: true }).fill('Private alternate entrance');
  await page.getByRole('button', { name: 'Move up section 2', exact: true }).click();
  await page.getByRole('button', { name: 'Remove section 1', exact: true }).click();
  await page.locator('#guest-undo-section').click();
  await expect(page.getByLabel('Show section 1', { exact: true })).not.toBeChecked();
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
  if (recoveryJourney) {
    assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n, 1);
    assert.equal(backendWrites.filter(name => name.endsWith('/claim-local')).length, 1);
    return { page, context, browser, db, origin, id, href, backendWrites, email, password };
  }
  if (mediaJourney) {
    assert.equal(backendWrites.filter(name=>name.endsWith('/uploads')).length, 0);
    await expect(page.locator('#guest-local-photo-list img')).toHaveCount(0);
    const upload = page.waitForResponse(r=>r.url().endsWith('/uploads') && r.request().method()==='POST');
    await page.locator('#cover-file').setInputFiles(sample);
    assert.equal((await upload).status(),201);
    await expect(page.locator('#cover-upload-feedback')).toContainText('Image added');
    await ownerEditor.locator('[name=coverImageAlt]').fill('Synthetic garden cover');
    await ownerEditor.getByRole('button',{name:'Save changes'}).click();
    await expect(ownerEditor.locator('#save-state')).toHaveText('Saved');
    await page.reload();
    await expect(ownerEditor.locator('[name=coverImageAlt]')).toHaveValue('Synthetic garden cover');
  }
  const preview = origin + '/preview/' + id + '/';
  const unsigned = await (withCheckout ? worker.fetch(preview) : fetch(preview));
  assert.equal(unsigned.status, 401, 'signed-out visitor cannot open the private preview');
  const privatePage = await context.newPage();
  assert.equal((await privatePage.goto(preview)).status(), 200);
  await expect(privatePage.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(privatePage.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n, 1);
  await expect(privatePage.getByText('Meet at the garden gate', { exact: true })).toBeVisible();
  await expect(privatePage.getByText('Private alternate entrance')).toHaveCount(0);
  const stored = await db.prepare('SELECT draft FROM invitations WHERE id=?').bind(id).first();
  const [copy, original] = JSON.parse(stored.draft).sections;
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.enabled, false);
  assert.equal(copy.text, 'Private alternate entrance');
  assert.equal(original.text, 'Meet at the garden gate');
  assert.equal(backendWrites.filter(name => name.endsWith('/claim-local')).length, 1);
  assert.ok(!backendWrites.some(name => /\/(?:orders|publish)\/?$/.test(name)));
  return { page, context, browser, worker, db, configure, publishedBucket, origin, providerOrigin, id, href, privatePage, backendWrites,
    sdkLoads: () => sdkLoads, readCapturedMail: message => readAuthEmail(bindings, message),
    leaveCheckoutReturnUnloaded(orderId) {
      assert.ok(withCheckout);
      assert.match(orderId, /^shv_[a-f0-9]{32}$/);
      intentionallyAbandonedReturn = origin + '/app/?order_id=' + orderId;
      return intentionallyAbandonedReturn;
    },
    interceptedReturns: () => interceptedReturns };
}

test('choose Naadu from the real catalogue, preview without signing in, claim and reopen as the owner', { timeout: 100_000 },
  t => catalogueOwner(t, false));

test('real catalogue to cross-site synthetic checkout return and frozen signed-out publication', { timeout: 120_000 }, async t => {
  const f = await catalogueOwner(t, true, true);
  const recipient = await f.browser.newContext({ignoreHTTPSErrors:true});
  await recipient.route('**/*',r=>new URL(r.request().url()).origin===f.origin?r.continue():r.abort());
  const email='recipient@example.test', password='Synthetic recipient password 77!';
  await f.page.locator('#share-preview [name=memberEmails]').fill(email);
  await f.page.locator('#share-preview button').click();
  const link=f.page.getByRole('link',{name:'Open shareable preview'});
  await expect(link).toBeVisible();
  const sharedUrl=new URL(await link.getAttribute('href'),f.origin).href;
  const sharedPage=await recipient.newPage();
  await sharedPage.goto(sharedUrl);
  await expect(sharedPage.getByText('A private invitation',{exact:true})).toHaveCount(0);
  const authPost=async (path,data)=>{
    const response=await recipient.request.post(f.origin+'/api/auth/'+path,{headers:{Origin:f.origin},data});
    assert.equal(response.status(),200);
  };
  await authPost('sign-up/email',{name:'Test recipient',email,password});
  const mail=await f.db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const verification=await f.readCapturedMail(mail);
  assert.equal(new URL(verification.url).origin,f.origin);
  await sharedPage.goto(verification.url);
  await authPost('sign-in/email',{email,password});
  assert.equal((await recipient.request.get(f.origin+'/api/invitations/'+f.id)).status(),404);
  const checkShared=async()=>{
    assert.equal((await sharedPage.goto(sharedUrl)).status(),200);
    await expect(sharedPage.getByText('A private invitation',{exact:true})).toBeVisible();
    await expect(sharedPage.getByText('Private alternate entrance')).toHaveCount(0);
    await expect.poll(()=>sharedPage.getByAltText('Synthetic garden cover').evaluate(img=>img.naturalWidth)).toBe(8);
  };
  await checkShared();
  const description=f.page.locator('#editor [name=description]');
  await description.fill('Only in the new draft');
  await f.page.locator('#editor').getByRole('button',{name:'Save changes'}).click();
  await expect(f.page.locator('#save-state')).toHaveText('Saved');
  await checkShared();
  await expect(sharedPage.getByText('Only in the new draft')).toHaveCount(0);
  const route = '/api/invitations/' + f.id;
  const checkout = f.page.locator('#checkout');
  await expect(checkout.getByText('Sandbox test only: ₹123.45. No real charge.')).toBeVisible();
  const plan = checkout.getByLabel('TEST hosting plan');
  assert.equal(await plan.evaluate(el=>el.checkValidity()),false);
  await plan.selectOption({label:'14 days from payment confirmation'});
  await expect(f.page.locator('#sandbox-price')).toContainText('New orders close');
  await checkout.getByLabel('Customer phone').fill('9000000000');
  await plan.evaluate(el=>{el.selectedOptions[0].value='test-old';});
  await checkout.getByRole('button', {name:'Continue to checkout'}).click();
  await expect(f.page.locator('#studio-error')).toContainText('The offer changed');
  await expect(plan).toHaveValue('');
  assert.equal((await f.db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
  await plan.selectOption({label:'14 days from payment confirmation'});
  const creation = f.page.waitForResponse(response => response.url() === f.origin + route + '/orders' && response.request().method() === 'POST');
  await checkout.getByRole('button', { name: 'Continue to checkout' }).click();
  const createResponse = await creation;
  assert.equal(createResponse.status(), 200);
  const order = await createResponse.json();
  assert.equal(order.status, 'active');
  assert.equal(order.amountPaisa, 12345);
  await f.configure('test-garden-v2',19900,28,4);
  const updatedCatalogue=await (await f.context.request.get(f.origin+'/api/templates')).json();
  assert.equal(updatedCatalogue.sandboxPrice.amountPaisa,19900);
  assert.equal(updatedCatalogue.hostingOffer.days,28);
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
  const privateSource = await frozen.getByAltText('Synthetic garden cover').getAttribute('src');
  assert.ok(privateSource.startsWith(route+'/uploads/'));
  const originalBytes = await (await f.context.request.get(f.origin+privateSource)).body();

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
  const qrUrl=f.origin+route+'/qr';
  await expect(f.page.getByRole('link',{name:'Download invitation QR'})).toHaveAttribute('href',route+'/qr');
  assert.equal((await guestContext.request.get(qrUrl)).status(),401);
  const qrResponse=await f.context.request.get(qrUrl+'?url=https://example.invalid');
  assert.equal(qrResponse.status(),200);
  assert.match(qrResponse.headers()['cache-control'],/no-store/);
  assert.match(qrResponse.headers()['content-disposition'],/attachment/);
  const scanner=await f.browser.newPage();
  const pixels=await scanner.evaluate(async svg=>{
    const image=new Image();
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=400;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0,400,400);
    return Array.from(ctx.getImageData(0,0,400,400).data);
  },await qrResponse.text());
  await scanner.close();
  assert.equal(jsQR(Uint8ClampedArray.from(pixels),400,400)?.data,f.origin+guestPath);
  const publishedSource = await guest.getByAltText('Synthetic garden cover').getAttribute('src');
  assert.ok(publishedSource.startsWith(f.origin+'/customers/'+f.id+'/'));
  assert.equal((await guestContext.request.get(f.origin+privateSource)).status(),401);
  assert.deepEqual(await (await guestContext.request.get(publishedSource)).body(),originalBytes);
  const publishedParts = [frozenParts[0].replace(privateSource,publishedSource),frozenParts[1]];
  assert.deepEqual(await parts(guest), publishedParts);
  await expect(guest.getByText('A private invitation', { exact: true })).toBeVisible();
  await expect(guest.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(guest.getByText('Private edit while payment was open', { exact: true })).toHaveCount(0);
  await expect(guest.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  await expect(guest.getByText('Private alternate entrance')).toHaveCount(0);
  const owner = f.page.locator('#editor');
  const revised = 'After publication · updated invitation';
  await owner.getByLabel('Invitation title').fill(revised);
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.locator('#save-state')).toHaveText('Saved');
  await guest.reload();
  assert.deepEqual(await parts(guest), publishedParts);
  const queued = f.page.waitForResponse(r => r.url() === f.origin + route + '/publish' && r.request().method() === 'POST');
  await f.page.getByRole('button', { name: 'Republish saved changes' }).click();
  assert.equal((await queued).status(), 202);
  await guest.reload();
  assert.deepEqual(await parts(guest), publishedParts);
  assert.equal((await f.worker.fetch(f.origin + '/__fixture/run-publication', { method: 'POST' })).status, 200);
  await guest.reload();
  assert.equal(guest.url(), f.origin + guestPath);
  await expect(guest.getByText(revised, { exact: true })).toBeVisible();
  await expect(guest.getByText('Private alternate entrance')).toHaveCount(0);
  await frozen.reload();
  assert.deepEqual(await parts(frozen), frozenParts);
  await expect.poll(()=>guest.getByAltText('Synthetic garden cover').evaluate(img=>img.naturalWidth)).toBe(8);
  await checkShared();
  const replay=await f.context.request.post(f.origin+route+'/publish',{
    headers:{Origin:f.origin},data:(await queued).request().postDataJSON()});
  assert.ok([200,202].includes(replay.status()));
  await f.worker.fetch(f.origin+'/__fixture/run-publication',{method:'POST'});
  await guest.reload();
  await expect(guest.getByText(revised,{exact:true})).toBeVisible();
  assert.deepEqual(await guestContext.cookies(f.origin), []);
  assert.deepEqual(await (await f.worker.fetch(f.origin + '/__fixture/evidence')).json(), { creates: 1, confirmations: 1, statusReads: 1, captureReads: 1 });
  assert.equal(f.sdkLoads(), 1);
  assert.equal(f.backendWrites.filter(name => name === route + '/orders').length, 2); // stale + valid
  const terms=await f.db.prepare('SELECT hosting_days,paid_at FROM payment_orders WHERE id=?').bind(order.orderId).first();
  assert.equal(terms.hosting_days,14);
  const history=await records(f.db,new URLSearchParams({view:'orders',q:order.orderId}));
  assert.equal(history.records.length,1);
  const [original]=history.records;
  assert.equal(original.amountPaisa,12345);
  assert.equal(original.days,14);
  assert.equal(original.entitled,1);
  assert.equal(original.captures,1);
  assert.equal(original.invitation,f.id);
  assert.ok(!('payment_session_id' in original));
  const jobs=await f.db.prepare("SELECT expires_at FROM publication_jobs WHERE invitation_id=? AND kind='live'").bind(f.id).all();
  assert.ok(jobs.results.length>=2);
  const cutoff=terms.paid_at+14*86400000;
  for(const job of jobs.results)assert.equal(job.expires_at,cutoff);
  const live=await f.db.prepare('SELECT l.generation,i.owner_id FROM publication_live l JOIN invitations i ON l.invitation_id=i.id WHERE i.id=?').bind(f.id).first();
  const renewal={action:'renew',expected:8,target:f.id,reference:'test-renewal',payer:live.owner_id,
    generation:live.generation,reason:'Synthetic renewal'};
  await assert.rejects(changeCommerce(f.db,'operator',{...renewal,payer:'someone-else'}),{status:409});
  const readGuest=()=>deliveryWorker.fetch(new Request(f.origin+guestPath),{PUBLISHED_HTML:f.publishedBucket});
  const clock=t.mock.method(Date,'now',()=>cutoff-1);
  assert.equal((await overview(f.db)).counts.expiredSites,0);
  const hosting=async()=> (await records(f.db,new URLSearchParams({view:'hosting',q:f.id}))).records[0];
  assert.equal((await hosting()).status,'live');
  const beforeExpiry=await readGuest();
  assert.equal(beforeExpiry.status,200);
  await beforeExpiry.body.cancel();
  clock.mock.mockImplementation(()=>cutoff);
  assert.equal((await readGuest()).status,404);
  assert.equal((await overview(f.db)).counts.expiredSites,1);
  assert.equal((await hosting()).status,'expired');
  clock.mock.restore();
  const extended=await changeCommerce(f.db,'operator',renewal,cutoff);
  assert.equal(extended.terms.until,cutoff+14*86400000);
  await assert.rejects(changeCommerce(f.db,'operator',renewal,cutoff),{status:409});
  // Only advance the fixture scheduler. The Worker clock remains real.
  await f.db.prepare('UPDATE publication_jobs SET next_attempt_at=? WHERE invitation_id=? AND generation=?')
    .bind(Date.now(),f.id,live.generation+1).run();
  assert.equal((await f.worker.fetch(f.origin+'/__fixture/run-publication',{method:'POST'})).status,200);
  const restoredClock=t.mock.method(Date,'now',()=>cutoff+1);
  assert.equal((await overview(f.db)).counts.expiredSites,0);
  assert.equal((await hosting()).deadline,extended.terms.until);
  assert.equal((await hosting()).status,'live');
  const restored=await readGuest();
  assert.equal(restored.status,200);
  assert.ok((await restored.text()).includes(revised));
  restoredClock.mock.restore();
  await changeCommerce(f.db,'operator',{action:'subscribe',expected:9,target:live.owner_id,
    offer:'test-garden-v2',reference:'test-account',reason:'Synthetic subscription'});
  await f.page.locator('#show-account').click();
  await expect(f.page.locator('#subscription-status')).toContainText('Active until');
  await f.page.locator('#orders-load').click();
  const purchases=f.page.locator('#account-orders');
  await expect(purchases).toContainText(order.orderId);
  await expect(purchases).toContainText('14 hosting days purchased');
  await expect(purchases).toContainText('123.45');
  await expect(purchases).toContainText('Publication live');
  await f.page.locator('[data-action="close-account"]').click();
  await expect(purchases).toBeEmpty();
  await changeCommerce(f.db,'operator',{action:'suspend',expected:10,target:live.owner_id,reason:'Synthetic hold'});
  await f.page.locator('#show-account').click();
  await expect(f.page.locator('#subscription-status')).toContainText('Suspended');
  await f.page.locator('[data-action="close-account"]').click();
  const stillPublished=await readGuest();
  assert.equal(stillPublished.status,200);
  await stillPublished.body.cancel();
  await changeCommerce(f.db,'operator',{action:'cancel',expected:11,target:live.owner_id,reason:'Synthetic cancellation'});
  await f.page.locator('#show-account').click();
  await expect(f.page.locator('#subscription-status')).toContainText('Cancelled');
  const publishAction=action=>f.context.request.post(f.origin+route+'/'+action,{
    headers:{Origin:f.origin},data:{idempotencyKey:crypto.randomUUID()}});
  const runPublication=()=>f.worker.fetch(f.origin+'/__fixture/run-publication',{method:'POST'});
  assert.equal((await publishAction('publish')).status(),202);
  await runPublication();
  const status=await (await f.context.request.get(f.origin+route+'/publication')).json();
  assert.equal(status.hostingExpiresAt,extended.terms.until);
  assert.equal(status.liveGeneration,live.generation+2);
  assert.equal((await publishAction('unpublish')).status(),202);
  assert.equal((await f.context.request.get(qrUrl)).status(),404);
  const withdrawn={...renewal,expected:12,reference:'test-withdrawn',generation:status.liveGeneration};
  await assert.rejects(changeCommerce(f.db,'operator',withdrawn),{status:409});
  await runPublication();
  assert.equal((await f.context.request.get(qrUrl)).status(),404);
  assert.equal((await readGuest()).status,404);
  await assert.rejects(changeCommerce(f.db,'operator',withdrawn),{status:409});
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM payment_orders').first()).n,1);
  assert.equal(f.backendWrites.filter(name => name === '/api/orders/' + order.orderId).length, 1);
  assert.equal(f.backendWrites.filter(name => name === '/api/webhooks/cashfree').length, 0);
  assert.equal((await f.db.prepare('SELECT count(*) AS n FROM entitlements WHERE order_id=?').bind(order.orderId).first()).n, 1);
});

test('a signed-out checkout return survives a captured password reset and rechecks only the original order', { timeout: 120_000 }, async t => {
  const f = await catalogueOwner(t, true);
  const { page, db, origin } = f;
  const auth = page.locator('#auth');
  const checkout = page.locator('#checkout');
  const route = '/api/invitations/' + f.id;
  const newOrder = page.waitForResponse(response =>
    response.url() === origin + route + '/orders' && response.request().method() === 'POST');
  await checkout.getByLabel('Customer phone').fill('9000000000');
  await checkout.getByRole('button', { name: 'Continue to checkout' }).click();
  const created = await newOrder;
  assert.equal(created.status(), 200);
  const { orderId, revisionId } = await created.json();
  assert.match(orderId, /^shv_[a-f0-9]{32}$/);
  const orderPath = '/api/orders/' + orderId;
  const returnPath = '/app/?order_id=' + orderId;
  const orderReads = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith('/api/orders/'))
      orderReads.push({ path: url.pathname, method: request.method() });
  });
  const evidence = async () => (await f.worker.fetch(origin + '/__fixture/evidence')).json();
  const entitlements = async () => (await db.prepare('SELECT count(*) AS n FROM entitlements').first()).n;

  // Lose the browser's existing session before the provider redirects, as on an expired session.
  await expect(page.getByRole('heading', { name: 'Local checkout fixture' })).toBeVisible();
  await f.context.clearCookies();
  await page.getByRole('button', { name: 'Confirm synthetic payment' }).click();
  await expect(page).toHaveURL(origin + returnPath);
  await expect(auth.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('#editor')).toBeHidden();
  await auth.getByRole('button', { name: 'Forgot password?' }).click();
  await auth.getByLabel('Email', { exact: true }).fill('catalogue-owner@example.test');
  await auth.getByRole('button', { name: 'Send recovery email' }).click();
  await expect(auth.locator('#auth-result')).toContainText('check your inbox');
  const resetMessage = await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose = 'reset'").first();
  assert.ok(resetMessage, 'actual account recovery produced a locally captured message');
  const resetLink = new URL((await f.readCapturedMail(resetMessage)).url);
  assert.equal(resetLink.origin, origin);
  assert.ok(resetLink.pathname.startsWith('/api/auth/reset-password/'));
  const destination = new URL(resetLink.searchParams.get('callbackURL'), origin);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, '/app/');
  assert.equal(destination.searchParams.get('mode'), 'reset');
  assert.equal(destination.searchParams.get('order_id'), orderId, 'locally captured recovery email preserves the exact checkout reference');

  await page.goto(resetLink.href);
  await expect(auth.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await expect(page).toHaveURL(origin + '/app/?mode=reset&order_id=' + orderId);
  const newPassword = 'A different long synthetic owner password!';
  await auth.getByLabel('Password', { exact: true }).fill(newPassword);
  await auth.getByRole('button', { name: 'Update password' }).click();
  await expect(auth.locator('#auth-result')).toHaveText('Password updated. Sign in with your new password.');
  await expect(page).toHaveURL(origin + returnPath);
  await page.reload();
  await expect(auth.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('#editor')).toBeHidden();
  assert.deepEqual(orderReads, []);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 1, statusReads: 0, captureReads: 0 });
  assert.equal(await entitlements(), 0, 'neither the return link nor a password reset verifies payment');

  await auth.getByLabel('Email', { exact: true }).fill('catalogue-owner@example.test');
  await auth.getByLabel('Password', { exact: true }).fill(newPassword);
  const payment = page.waitForResponse(response =>
    response.url() === origin + orderPath && response.request().method() === 'POST');
  await auth.getByRole('button', { name: 'Sign in', exact: true }).click();
  const confirmed = await payment;
  assert.equal(confirmed.status(), 200);
  const paid = await confirmed.json();
  assert.equal(paid.orderId, orderId);
  assert.equal(paid.revisionId, revisionId);
  assert.equal(paid.entitled, true);
  await expect(page.locator('#editor').getByLabel('Invitation title')).toHaveValue('A private invitation');
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  assert.deepEqual(orderReads, [{ path: orderPath, method: 'GET' }, { path: orderPath, method: 'POST' }]);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 1, statusReads: 1, captureReads: 1 });
  assert.equal(await entitlements(), 1);
  assert.equal(f.sdkLoads(), 1);
});

test('unpaid return, explicit resume and pending confirmation preserve the same order through both cooldowns', { timeout: 120_000 }, async t => {
  const f = await catalogueOwner(t, true, false, true);
  const { page, db, origin } = f;
  const ownerEditor = page.locator('#editor');
  const checkout = page.locator('#checkout');
  const checkPayment = page.getByRole('button', { name: 'Check payment status' });
  const newCheckout = page.getByRole('button', { name: 'Continue to checkout' });
  const resume = page.getByRole('button', { name: 'Resume existing checkout' });
  const guestLink = page.getByRole('link', { name: 'Open permanent invitation' });
  const orders = '/api/invitations/' + f.id + '/orders';
  const postsTo = path => page.waitForResponse(response => response.url() === origin + path && response.request().method() === 'POST');
  const evidence = async () => (await f.worker.fetch(origin + '/__fixture/evidence')).json();
  const rights = async () => (await db.prepare('SELECT COUNT(*) AS n FROM entitlements').first()).n;
  const stored = await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(f.id).first();
  const guestPath = '/i/' + stored.public_id + '/';
  const count = async () => (await db.prepare('SELECT COUNT(*) AS n FROM payment_orders WHERE invitation_id=?').bind(f.id).first()).n;
  await page.locator('#hosting-plan').selectOption({label:'14 days from payment confirmation'});
  const createdResponse = postsTo(orders);
  await checkout.getByLabel('Customer phone').fill('9000000000');
  await newCheckout.click();
  const response = await createdResponse;
  assert.equal(response.status(), 200);
  const { orderId, revisionId, paymentSessionId } = await response.json();
  assert.match(orderId, /^shv_[a-f0-9]{32}$/);
  const path = '/api/orders/' + orderId;
  const returnUrl = origin + '/app/?order_id=' + orderId;
  const frozenUrl = origin + '/preview/' + f.id + '/checkout/' + orderId + '/';
  const providerPage = f.providerOrigin + '/__fixture/checkout?session=' + paymentSessionId;

  await expect(page).toHaveURL(providerPage);
  await changeCommerce(db,'author',{action:'retire',expected:4,target:'test-garden-v1',reason:'Synthetic retirement'});
  const retired=await (await f.context.request.get(origin+'/api/templates')).json();
  assert.equal(retired.checkoutEnabled,false);
  assert.equal(retired.resumeOnly,true);
  const unpaidCheck = postsTo(path);
  // This is a synthetic exit without payment, not a claim that real Cashfree returns on cancel.
  await page.getByRole('button', { name: 'Return without paying' }).click();
  const unpaid = await unpaidCheck;
  assert.equal(unpaid.status(), 200);
  const active = await unpaid.json();
  assert.equal(active.orderId, orderId);
  assert.equal(active.status, 'active');
  assert.equal(active.entitled, false);
  await expect(page).toHaveURL(returnUrl);
  await expect(ownerEditor.getByLabel('Invitation title')).toHaveValue('A private invitation');
  await expect(resume).toBeVisible();
  await expect(guestLink).toBeHidden();
  await expect(newCheckout).toBeHidden();
  assert.equal(await rights(), 0);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 0, statusReads: 1, captureReads: 0 });

  // Save new content privately. The original provider session and paid candidate must stay frozen.
  await ownerEditor.getByLabel('Invitation title').fill('Private update after leaving checkout');
  await ownerEditor.getByRole('button', { name: 'Save changes' }).click();
  await expect(ownerEditor.locator('#save-state')).toHaveText('Saved');
  const previewLink = page.getByRole('link', { name: 'Preview checkout version (private)' });
  await expect(previewLink).toHaveAttribute('href', new URL(frozenUrl).pathname);
  const resumed = postsTo(orders);
  await resume.click();
  const same = await resumed;
  assert.equal(same.status(), 200);
  assert.equal(same.request().postDataJSON().resumeOrderId, orderId);
  const existing = await same.json();
  assert.equal(existing.orderId, orderId);
  assert.equal(existing.revisionId, revisionId);
  assert.equal(existing.paymentSessionId, paymentSessionId);
  await expect(page).toHaveURL(providerPage);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 0, statusReads: 2, captureReads: 0 });

  // The second provider return is rapid. The public 429 and readback must not offer another payment.
  const initialHold = postsTo(path);
  await page.getByRole('button', { name: 'Confirm synthetic payment' }).click();
  assert.equal((await initialHold).status(), 429);
  await expect(page.locator('#studio-error')).toContainText('Wait a moment');
  await expect(checkPayment).toBeVisible();
  await expect(resume).toBeHidden();
  await expect(newCheckout).toBeHidden();
  await expect(guestLink).toBeHidden();
  assert.equal(await rights(), 0);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 1, statusReads: 2, captureReads: 0 });

  // Fast-forward the UI cooldown only. A later resume/provider check leaves the provider window fresh.
  await db.prepare('UPDATE reconciliation_cooldowns SET available_at=? WHERE order_id=?').bind(Date.now() - 1000, orderId).run();
  await db.prepare('UPDATE payment_orders SET last_checked_at=? WHERE id=?').bind(Date.now(), orderId).run();
  const ambiguous = postsTo(path);
  await checkPayment.click();
  const ambiguousStatus = (await ambiguous).status();
  await expect(checkPayment).toBeEnabled();
  assert.deepEqual({
    status: ambiguousStatus, resumeOffered: await resume.isVisible(), statusReads: (await evidence()).statusReads,
  }, { status: 429, resumeOffered: false, statusReads: 2 },
  'a check that never reached the provider must not look like a fresh unpaid result or offer checkout');
  await expect(page.locator('#studio-error')).toContainText('Wait a moment');
  await expect(resume).toBeHidden();
  await expect(newCheckout).toBeHidden();
  await expect(guestLink).toBeHidden();
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 1, statusReads: 2, captureReads: 0 });

  // Advance only the existing provider throttle. An ineligible check must not have consumed a new public cooldown.
  await db.prepare('UPDATE payment_orders SET last_checked_at=? WHERE id=?').bind(Date.now() - 60000, orderId).run();
  const successfulCheck = postsTo(path);
  await checkPayment.click();
  const paid = await successfulCheck;
  assert.equal(paid.status(), 200);
  const verified = await paid.json();
  assert.equal(verified.orderId, orderId);
  assert.equal(verified.revisionId, revisionId);
  assert.equal(verified.entitled, true);
  await expect(page.locator('#payment-status')).toContainText('Payment confirmed');
  await expect(guestLink).toBeHidden();
  assert.equal(await rights(), 1);
  assert.equal(await count(), 1);
  assert.deepEqual(await evidence(), { creates: 1, confirmations: 1, statusReads: 3, captureReads: 1 });

  const isolated = await f.browser.newContext({ ignoreHTTPSErrors: true });
  await isolated.route('**/*', request => new URL(request.request().url()).origin === origin
    ? request.continue() : request.abort('blockedbyclient'));
  try {
    const guest = await isolated.newPage();
    assert.equal((await guest.goto(origin + guestPath)).status(), 404);
    assert.equal((await f.worker.fetch(origin + '/__fixture/run-publication', { method: 'POST' })).status, 200);
    await page.getByRole('button', { name: 'Check publishing status' }).click();
    await expect(guestLink).toHaveAttribute('href', origin + guestPath);
    assert.equal((await guest.goto(origin + guestPath)).status(), 200);
    await expect(guest.getByText('A private invitation', { exact: true })).toBeVisible();
    await expect(guest.getByText('Private update after leaving checkout', { exact: true })).toHaveCount(0);
    assert.equal((await guest.goto(frozenUrl)).status(), 401);
    assert.deepEqual(await isolated.cookies(origin), []);
  } finally { await isolated.close(); }
  assert.equal(f.backendWrites.filter(name => name === orders).length, 2, 'new checkout followed by one explicit resume');
  assert.equal(f.backendWrites.filter(name => name === '/api/webhooks/cashfree').length, 0);
  assert.equal(f.sdkLoads(), 2);
});

test('AT-C04 recovers the original paid order after an abandoned checkout return and delayed capture', { timeout: 120_000 }, async t => {
  const f = await catalogueOwner(t, true);
  const { page, db, origin, providerOrigin, context, worker } = f;
  await f.privatePage.close();
  const invitationPath = '/api/invitations/' + f.id;
  const orders = invitationPath + '/orders';
  const titleA = 'A private invitation';
  const titleB = 'Later private draft after leaving checkout';
  const stats = async () => (await worker.fetch(origin + '/__fixture/evidence')).json();
  const counts = async () => Promise.all(['payment_orders', 'payment_captures', 'entitlements', 'publication_jobs']
    .map(table => db.prepare('SELECT count(*) AS n FROM ' + table).first('n')));
  const orderResponse = page.waitForResponse(response => response.url() === origin + orders && response.request().method() === 'POST');
  await page.locator('#checkout').getByLabel('Customer phone').fill('9000000000');
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  const initial = await orderResponse;
  assert.equal(initial.status(), 200);
  const order = await initial.json();
  assert.equal(order.status, 'active');
  assert.equal(order.entitled, false);
  assert.match(order.paymentSessionId, /^local_shv_[a-f0-9]{32}$/);
  await expect(page).toHaveURL(providerOrigin + '/__fixture/checkout?session=' + order.paymentSessionId);
  assert.deepEqual(await counts(), [1, 0, 0, 0]);

  // Intercept the exit redirect before it reaches the app, return an empty
  // response so no dashboard document loads, then abandon the provider tab.
  const abandoned = f.leaveCheckoutReturnUnloaded(order.orderId);
  const dropped = page.waitForResponse(response => response.url() === abandoned, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Return without paying' }).click({ noWaitAfter: true });
  assert.equal((await dropped).status(), 204);
  assert.equal(f.interceptedReturns(), 1);
  await page.close();
  // Use the same owner's ordinary authenticated API to save a later draft
  // without navigating either the abandoned callback or a dashboard.
  const owned = await context.request.get(origin + invitationPath);
  assert.equal(owned.status(), 200);
  const current = await owned.json();
  assert.equal(current.draft.title, titleA);
  const edited = await context.request.put(origin + invitationPath, {
    headers: { origin }, data: { version: current.version, draft: { ...current.draft, title: titleB } },
  });
  assert.equal(edited.status(), 200);
  assert.equal((await edited.json()).draft.title, titleB);
  const ownerSession = await context.storageState();
  await context.close();
  assert.equal(f.browser.contexts().length, 0, 'no browser context was open for the delayed notification');
  const exactOrderRoute = '/api/orders/' + order.orderId;
  assert.equal(f.backendWrites.filter(path => path === exactOrderRoute).length, 0);
  assert.deepEqual(await stats(), { creates: 1, confirmations: 0, statusReads: 0, captureReads: 0 });
  assert.deepEqual(await counts(), [1, 0, 0, 0]);

  // The fictional gateway settles the original attempt and emits a valid
  // timestamped notice using its known local key, without any browser return.
  const providerNotice = await worker.fetch(providerOrigin + '/__fixture/pay', {
    method: 'POST', redirect: 'manual', headers: { origin: providerOrigin },
    body: new URLSearchParams({ session: order.paymentSessionId }),
  });
  assert.equal(providerNotice.status, 303);
  await providerNotice.body?.cancel();
  const prepared = await worker.fetch(origin + '/__fixture/delayed-notice?order=' + order.orderId);
  assert.equal(prepared.status, 200);
  const raw = await prepared.text();
  assert.equal(JSON.parse(raw).data.order.order_id, order.orderId);
  const timestamp = String(Date.now());
  const webhook = await worker.fetch(origin + '/api/webhooks/cashfree', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-timestamp': timestamp,
      'x-webhook-signature': createHmac('sha256', 'local-checkout-fixture-secret').update(timestamp).update(raw).digest('base64') },
    body: raw,
  });
  assert.equal(webhook.status, 200);
  assert.deepEqual(await webhook.json(), { received: true, verified: true });
  assert.equal(f.browser.contexts().length, 0);
  assert.deepEqual(await counts(), [1, 1, 1, 1]);
  const job = await db.prepare('SELECT generation,revision_id,work_state FROM publication_jobs WHERE invitation_id=?').bind(f.id).first();
  assert.deepEqual(job, { generation: 1, revision_id: order.revisionId, work_state: 'queued' });
  const { public_id: publicId } = await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(f.id).first();

  const reopenedOwner = await f.browser.newContext({
    storageState: ownerSession, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', ignoreHTTPSErrors: true,
  });
  t.after(() => reopenedOwner.close());
  await reopenedOwner.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort('blockedbyclient'));
  const dashboard = await reopenedOwner.newPage();
  await dashboard.goto(origin + f.href);
  await expect(dashboard.locator('#editor').getByLabel('Invitation title')).toHaveValue(titleB);
  await expect(dashboard.locator('#payment-status')).toContainText('Payment confirmed');
  const guestLink = dashboard.getByRole('link', { name: 'Open permanent invitation' });
  await expect(guestLink).toBeHidden();
  await expect(dashboard.getByRole('button', { name: 'Continue to checkout' })).toBeHidden();
  await expect(dashboard.getByRole('button', { name: 'Resume existing checkout' })).toBeHidden();
  const signedOut = await f.browser.newContext({ ignoreHTTPSErrors: true });
  await signedOut.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort('blockedbyclient'));
  try {
    const guest = await signedOut.newPage();
    const publicPath = origin + '/i/' + publicId + '/';
    assert.equal((await guest.goto(publicPath)).status(), 404);
    const work = await worker.fetch(origin + '/__fixture/run-publication', { method: 'POST' });
    assert.equal(work.status, 200);
    await work.body?.cancel();
    await dashboard.getByRole('button', { name: 'Check publishing status' }).click();
    await expect(guestLink).toHaveAttribute('href', publicPath);
    assert.equal((await guest.goto(publicPath)).status(), 200);
    await expect(guest.getByText(titleA, { exact: true })).toBeVisible();
    await expect(guest.getByText(titleB, { exact: true })).toHaveCount(0);
    await expect(dashboard.locator('#editor').getByLabel('Invitation title')).toHaveValue(titleB);
    assert.deepEqual(await signedOut.cookies(origin), []);
  } finally {
    await signedOut.close();
  }
  assert.deepEqual(await counts(), [1, 1, 1, 1]);
  assert.equal(f.backendWrites.filter(path => path === orders).length, 1);
  assert.equal(f.backendWrites.filter(path => path === exactOrderRoute).length, 0);
  assert.equal(f.sdkLoads(), 1);
  assert.deepEqual(await stats(), { creates: 1, confirmations: 1, statusReads: 1, captureReads: 1 });
});


// AT-B01: only the genuine local ordinary editor, no checkout/commerce or media.
test('AT-B01 reload before save acknowledgement and independently reopen the same fictional account', { timeout: 150_000 }, async t => {
  const f = await catalogueOwner(t, false, false, false, true);
  const {page,context,browser,db,origin,id,href,backendWrites,email,password}=f;
  const apiPath='/api/invitations/'+id, apiUrl=origin+apiPath;
  const title=page.locator('#editor').getByLabel('Invitation title');
  const status=page.locator('#save-state');
  const confirmed=async()=>{
    const row=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(id).first();
    assert.ok(row);return {version:row.version,draft:JSON.parse(row.draft)};
  };
  const read=async(ctx)=>{
    const response=await ctx.request.get(apiUrl);assert.equal(response.status(),200);
    const value=await response.json();return {version:value.version,draft:value.draft};
  };
  const countWrites=()=>backendWrites.filter(name=>name===apiPath).length;
  const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject};};
  const initial=await confirmed();assert.deepEqual(await read(context),initial);
  const oldTitle=initial.draft.title,attempted='Fictional edit interrupted before save acknowledgement';
  const beforeWrites=countWrites();
  await expect(title).toHaveValue(oldTitle);
  await expect(status).toHaveText('Saved');

  // Hold the exact ordinary PUT before it reaches any native Worker.
  const entered=deferred(),drop=deferred();
  const beforeCommit=async route=>{
    if(route.request().method()!=='PUT')return route.fallback();
    try{assert.equal(route.request().url(),apiUrl);
      assert.deepEqual(route.request().postDataJSON(),{version:initial.version,draft:{...initial.draft,title:attempted}});
      entered.resolve();await drop.promise;await route.abort('failed');
    }catch(error){entered.reject(error);throw error;}
  };
  await page.route(apiUrl,beforeCommit);
  await title.click();await title.fill(attempted);
  await expect(status).toHaveText('Unsaved changes');
  await entered.promise;
  await expect(status).toHaveText('Saving…');
  assert.equal(countWrites(),beforeWrites);
  assert.deepEqual(await confirmed(),initial);
  drop.resolve();
  await expect(status).toHaveText('Not saved');
  await expect(title).toHaveValue(attempted);
  await expect(page.locator('#draft-save-failure')).toBeVisible();
  await expect(page.locator('#draft-save-failure-message')).toHaveText('Changes couldn’t be saved. Try again. Your edits are still in this tab.');
  assert.deepEqual(await confirmed(),initial);
  await page.unroute(apiUrl,beforeCommit);

  // The declared policy retains unacknowledged edits only in the open tab.
  // Explicitly accept discard through the real browser beforeunload event.
  async function reloadAfterWarning(afterAccept=()=>{}){
    const seen=deferred();
    page.once('dialog',async dialog=>{
      try{assert.equal(dialog.type(),'beforeunload');await dialog.accept();afterAccept();seen.resolve();}
      catch(error){seen.reject(error);}
    });
    await Promise.all([page.reload(),seen.promise]);
  }
  await reloadAfterWarning();
  await expect(title).toHaveValue(oldTitle);
  await expect(status).toHaveText('Saved');
  assert.deepEqual(await read(context),initial);
  assert.equal(countWrites(),beforeWrites,'reload must not automatically resubmit discarded text');

  // New browser context with ordinary independent local sign-in, not copied
  // cookies/storage state or a new owner. This is not a second physical device.
  const other=await browser.newContext({viewport:{width:320,height:800},reducedMotion:'reduce'});
  t.after(()=>other.close());
  await other.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin || ['image','media'].includes(req.resourceType()) || /\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort('blockedbyclient');
    return route.continue();
  });
  assert.deepEqual(await other.cookies(origin),[]);
  const login=await other.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email,password}});
  assert.equal(login.status(),200);
  const token=async ctx=>(await ctx.cookies(origin)).find(cookie=>cookie.name.endsWith('session_token'))?.value;
  const originalToken=await token(context),otherToken=await token(other);
  assert.ok(originalToken&&otherToken&&originalToken!==otherToken,'separate actual verified sessions required');
  const otherPage=await other.newPage();
  await otherPage.goto(origin+href);
  const otherTitle=otherPage.locator('#editor').getByLabel('Invitation title');
  await expect(otherTitle).toHaveValue(oldTitle);
  assert.deepEqual(await read(other),initial);

  // Reapply the intended fictional text manually. The actual native Worker
  // commits exactly one next draft version, but its acknowledgement is held.
  const committed=deferred(),discardAck=deferred();
  const afterCommit=async route=>{
    if(route.request().method()!=='PUT')return route.fallback();
    try{
      assert.deepEqual(route.request().postDataJSON(),{version:initial.version,draft:{...initial.draft,title:attempted}});
      const response=await route.fetch();
      assert.equal(response.status(),200);
      const value=await response.json();assert.equal(value.version,initial.version+1);
      assert.equal(value.draft.title,attempted);
      committed.resolve();await discardAck.promise;
      // Never provide the held 200 to the old editor; reload cancels it.
      await route.abort('failed').catch(()=>{});
    }catch(error){committed.reject(error);throw error;}
  };
  await page.route(apiUrl,afterCommit);
  await title.click();await title.fill(attempted);
  await expect(status).toHaveText('Unsaved changes');
  await committed.promise;
  await expect(status).toHaveText('Saving…');
  const final=await confirmed();
  assert.deepEqual(final,{version:initial.version+1,draft:{...initial.draft,title:attempted}});
  assert.equal(countWrites(),beforeWrites+1);
  await otherPage.reload();
  await expect(otherTitle).toHaveValue(attempted);
  assert.deepEqual(await read(other),final);
  await expect(status).toHaveText('Saving…');
  await reloadAfterWarning(()=>discardAck.resolve());
  await page.unroute(apiUrl,afterCommit);
  await expect(title).toHaveValue(attempted);
  await expect(status).toHaveText('Saved');
  assert.deepEqual(await read(context),final);
  assert.deepEqual(await confirmed(),final);
  assert.equal(countWrites(),beforeWrites+1,'no duplicate revision or stale auto-save after reload');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n,1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
  assert.ok(!backendWrites.some(name=>/\/(?:orders|publish)\/?$/.test(name)));
  t.diagnostic('AT-B01 local: before-commit failure discarded by confirmed reload; independent same-account reopen retained last confirmed revision; held acknowledgement reload recovered exactly one committed draft version.');
});
