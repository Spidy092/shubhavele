import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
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

test('choose Naadu from the real catalogue, preview without signing in, claim and reopen as the owner', { timeout: 100_000 }, async t => {
  await fs.access(path.join(dist, 'index.html'));
  const server = http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const bindings = {
    APP_ORIGIN: origin,
    APP_ENV: 'development',
    AUTH_LOCAL_DEV: 'true',
    AUTH_EMAIL_MODE: 'capture',
    BETTER_AUTH_SECRET: 'synthetic-catalogue-owner-secret-at-least-32',
    AUTH_EMAIL_OUTBOX_KEY: 'synthetic-catalogue-outbox-key-at-least-32',
  };
  const compiled = await build({
    stdin: {
      contents: `import app from './workers/application/index.mjs';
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
    }],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'catalogue-owner');
  const migrations = path.join(root, 'workers/application/migrations');
  for (const file of (await fs.readdir(migrations)).sort()) {
    const sql = (await fs.readFile(path.join(migrations, file), 'utf8')).replace(/^\s*--.*$/gm, '');
    await db.batch(sql.split(';').map(text => text.trim()).filter(Boolean).map(text => db.prepare(text)));
  }
  const worker = await mf.getWorker('catalogue-owner');
  const backendWrites = [];
  server.on('request', async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      const name = url.pathname;
      if (name.startsWith('/api/') || name.startsWith('/preview/')) {
        if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') backendWrites.push(name);
        if (/\/(?:orders|publish)\/?$/.test(name) && req.method !== 'GET') {
          res.writeHead(501).end('Payments and publishing are not exercised here.');
          return;
        }
        const body = [];
        for await (const chunk of req) body.push(chunk);
        const result = await worker.fetch(url, {
          method: req.method, headers: req.headers, redirect: 'manual',
          ...(body.length ? { body: Buffer.concat(body) } : {}),
        });
        const headers = Object.fromEntries(result.headers);
        const cookies = result.headers.getSetCookie();
        if (cookies.length) headers['set-cookie'] = cookies;
        res.writeHead(result.status, headers).end(Buffer.from(await result.arrayBuffer()));
        return;
      }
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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort('blockedbyclient'));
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
  assert.equal((await fetch(preview)).status, 401, 'signed-out visitor cannot open the private preview');
  const privatePage = await context.newPage();
  assert.equal((await privatePage.goto(preview)).status(), 200);
  await expect(privatePage.getByText('Mehendi at home', { exact: true })).toBeVisible();
  await expect(privatePage.getByText('Private rehearsal', { exact: true })).toHaveCount(0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invitations').first()).n, 1);
  assert.equal(backendWrites.filter(name => name.endsWith('/claim-local')).length, 1);
  assert.ok(!backendWrites.some(name => /\/(?:orders|publish)\/?$/.test(name)));
});
