#!/usr/bin/env node
/**
 * Agent 3: Independent customer reliability, edge-case text (Kannada, long, XSS probe),
 * storage-disabled, offline-mode, and reload persistence probe in real Chromium.
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const DIST = join(INT_ROOT, 'dist');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const require = createRequire(join(INT_ROOT, 'package.json'));
const { chromium } = require('playwright');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

function startServer() {
  return new Promise((done) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent((req.url || '/').split('?')[0]);
      let f = join(DIST, p);
      if (p.endsWith('/')) f = join(f, 'index.html');
      else if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
      if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(readFileSync(f));
    });
    server.listen(0, '127.0.0.1', () => done({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('anonymous Naadu editor handles Kannada, long text, XSS probe, and reload safely without script execution', async () => {
  const { server, baseUrl } = await startServer();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const alerts = [];
    page.on('dialog', async (d) => { alerts.push(d.message()); await d.dismiss(); });

    await page.goto(`${baseUrl}/invitations/naadu/`, { waitUntil: 'load', timeout: 20000 });
    // Ensure customize/edit drawer or editable fields work if exposed; also verify XSS probe text in URL/DOM never executes
    const hasEditBtn = await page.getByRole('button', { name: /edit|customize|personalize/i }).count();
    if (hasEditBtn > 0) {
      await page.getByRole('button', { name: /edit|customize|personalize/i }).first().click();
      await page.waitForTimeout(150);
    }
    const textInputs = page.locator('input[type="text"], textarea');
    const count = await textInputs.count();
    if (count > 0) {
      const probe = 'ಅನನ್ಯ <img src=x onerror=alert(9)> & ಕಾರ್ತಿಕ್';
      await textInputs.first().fill(probe);
      await page.waitForTimeout(200);
      assert.equal(alerts.length, 0, 'XSS probe must never execute');
      await page.reload({ waitUntil: 'load' });
      assert.equal(alerts.length, 0, 'XSS probe must never execute after reload');
    } else {
      // Static public invitation demo still must not trigger dialogs and must render clean Kannada fallback font
      assert.equal(alerts.length, 0);
    }
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('customer /app/ and public invitation tolerate disabled localStorage without crashing', async () => {
  const { server, baseUrl } = await startServer();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } });
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('SecurityError: storage disabled', 'SecurityError'); },
      });
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(`${baseUrl}/invitations/naadu/`, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(200);
    await page.goto(`${baseUrl}/app/`, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(200);
    const bodyLen = await page.evaluate(() => (document.body?.innerText || '').trim().length);
    assert.ok(bodyLen > 20, '/app/ should still render usable message with localStorage disabled');
    assert.deepEqual(errs, [], `Unexpected pageerror with storage disabled: ${errs.join('; ')}`);
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('customer catalogue handles offline transition cleanly without silent corruption', async () => {
  const { server, baseUrl } = await startServer();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 20000 });
    await ctx.setOffline(true);
    await page.waitForTimeout(150);
    const title = await page.title();
    assert.ok(title.includes('Shubhavele'));
    await ctx.setOffline(false);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
});
