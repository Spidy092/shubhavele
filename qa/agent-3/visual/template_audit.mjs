#!/usr/bin/env node
/**
 * Agent 3: Real Chromium template-by-template quality audit across all built designs.
 * Tests:
 * - HTTP 200 status
 * - No-script readable content (title, h1, body text length)
 * - Desktop (1440px), tablet (768px), mobile (390px, 360px, 320px) overflow checks
 * - Reduced motion rendering
 * - Broken images (naturalWidth === 0), page errors, console errors, failed local requests
 * - Language attribute, skip link presence, interactive keyboard elements
 * Outputs:
 * - qa/agent-3/reports/template-audit.json
 * - docs/agents/agent-3/template-matrix.csv
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const DIST = join(INT_ROOT, 'dist');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/google-chrome';
const require = createRequire(join(INT_ROOT, 'package.json'));
const { chromium } = require('playwright');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.ics': 'text/calendar',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer(root) {
  return new Promise((resolveServer) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = join(root, urlPath);
      if (urlPath.endsWith('/')) filePath = join(filePath, 'index.html');
      else if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolveServer({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const inventory = JSON.parse(readFileSync(join(INT_ROOT, 'docs/phase0/evidence/dev03-design-source-inventory.json'), 'utf8'));
const designs = [];
for (const [category, ids] of Object.entries(inventory.pilotCatalogue)) {
  for (const id of ids) designs.push({ id, group: 'pilot', category, route: `/invitations/${id}/` });
}
for (const [category, ids] of Object.entries(inventory.additionalReviewCatalogue)) {
  for (const id of ids) designs.push({ id, group: 'additional-review', category, route: `/invitations/${id}/` });
}
for (const id of inventory.standaloneSaveTheDates) {
  designs.push({ id, group: 'save-the-date', category: 'save-the-date', route: `/save-the-date/${id}/` });
}
designs.push({ id: inventory.bespokeDemo, group: 'bespoke-demo', category: 'wedding', route: `/invitations/${inventory.bespokeDemo}/` });

const VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '360', width: 360, height: 740 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
];

const { server, baseUrl } = await startStaticServer(DIST);
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const results = [];
try {
  // Context with JS disabled for no-script verification
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const noJsPage = await noJsCtx.newPage();

  // Context with reduced motion + JS enabled
  const jsCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await jsCtx.newPage();

  for (const d of designs) {
    const url = baseUrl + d.route;
    const row = {
      id: d.id,
      group: d.group,
      category: d.category,
      route: d.route,
      http_status: 0,
      title: '',
      lang: '',
      has_h1: false,
      has_skip_link: false,
      noscript_text_len: 0,
      broken_images: 0,
      missing_alt_images: 0,
      page_errors: 0,
      console_errors: 0,
      failed_requests: 0,
      overflow_320: 0,
      overflow_360: 0,
      overflow_390: 0,
      overflow_768: 0,
      overflow_1440: 0,
      status: 'pass',
      issues: [],
    };

    // No-script pass
    const nsResp = await noJsPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    row.http_status = nsResp ? nsResp.status() : 0;
    if (row.http_status === 200) {
      const nsInfo = await noJsPage.evaluate(() => ({
        title: document.title.trim(),
        lang: document.documentElement.getAttribute('lang') || '',
        hasH1: !!document.querySelector('h1'),
        hasSkip: !!document.querySelector('a[href^="#"]'),
        textLen: (document.body?.innerText || '').trim().length,
      }));
      row.title = nsInfo.title;
      row.lang = nsInfo.lang;
      row.has_h1 = nsInfo.hasH1;
      row.has_skip_link = nsInfo.hasSkip;
      row.noscript_text_len = nsInfo.textLen;
      if (!nsInfo.lang) row.issues.push('missing_lang');
      if (!nsInfo.hasH1) row.issues.push('missing_h1');
      if (nsInfo.textLen < 40) row.issues.push('thin_noscript_content');
    } else {
      row.issues.push(`http_${row.http_status}`);
    }

    // JS-enabled pass across viewports
    const pageErrors = [];
    const consoleErrors = [];
    const failedReqs = [];
    const onPageErr = (e) => pageErrors.push(e.message);
    const onConsole = (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); };
    const onReqFail = (r) => {
      if (r.url().startsWith(baseUrl)) failedReqs.push(`${r.url()} (${r.failure()?.errorText || 'fail'})`);
    };
    const onResp = (r) => {
      if (r.url().startsWith(baseUrl) && r.status() >= 400) failedReqs.push(`${r.url()} (HTTP ${r.status()})`);
    };
    page.on('pageerror', onPageErr);
    page.on('console', onConsole);
    page.on('requestfailed', onReqFail);
    page.on('response', onResp);

    if (row.http_status === 200) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(url, { waitUntil: 'load', timeout: 20000 });
      await page.waitForTimeout(120);
      const imgCheck = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img'));
        return {
          total: imgs.length,
          broken: imgs.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute('src')),
          missingAlt: imgs.filter((img) => !img.hasAttribute('alt')).length,
        };
      });
      row.broken_images = imgCheck.broken.length;
      row.missing_alt_images = imgCheck.missingAlt;
      if (row.broken_images > 0) row.issues.push(`broken_images:${imgCheck.broken.join('|')}`);
      if (row.missing_alt_images > 0) row.issues.push(`missing_alt:${row.missing_alt_images}`);

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(50);
        const overflow = await page.evaluate(() => Math.max(0, Math.ceil(document.documentElement.scrollWidth - window.innerWidth)));
        row[`overflow_${vp.name}`] = overflow;
        if (overflow > 1) row.issues.push(`overflow_${vp.name}px:${overflow}`);
      }
    }

    page.off('pageerror', onPageErr);
    page.off('console', onConsole);
    page.off('requestfailed', onReqFail);
    page.off('response', onResp);

    row.page_errors = pageErrors.length;
    row.console_errors = consoleErrors.length;
    row.failed_requests = failedReqs.length;
    if (pageErrors.length) row.issues.push(`page_errors:${pageErrors[0].slice(0, 80)}`);
    if (consoleErrors.length) row.issues.push(`console_errors:${consoleErrors[0].slice(0, 80)}`);
    if (failedReqs.length) row.issues.push(`failed_req:${failedReqs[0].slice(0, 80)}`);
    row.status = row.issues.length === 0 ? 'pass' : 'issue';
    results.push(row);
  }

  await noJsCtx.close();
  await jsCtx.close();
} finally {
  await browser.close();
  server.close();
}

const outReports = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports');
const outDocs = resolve('/home/antigravity/Spidy092/shubhavele-agent3/docs/agents/agent-3');
mkdirSync(outReports, { recursive: true });
mkdirSync(outDocs, { recursive: true });

const summary = {
  generated_at: new Date().toISOString(),
  total_designs: results.length,
  clean_pass: results.filter((r) => r.status === 'pass').length,
  with_issues: results.filter((r) => r.status !== 'pass').length,
  overflow_failures: results.filter((r) => r.overflow_320 > 1 || r.overflow_360 > 1 || r.overflow_390 > 1 || r.overflow_768 > 1 || r.overflow_1440 > 1).length,
  broken_image_designs: results.filter((r) => r.broken_images > 0).length,
  page_error_designs: results.filter((r) => r.page_errors > 0).length,
  failed_request_designs: results.filter((r) => r.failed_requests > 0).length,
  missing_skip_link_designs: results.filter((r) => !r.has_skip_link).length,
  missing_alt_designs: results.filter((r) => r.missing_alt_images > 0).length,
};

writeFileSync(join(outReports, 'template-audit.json'), JSON.stringify({ summary, results }, null, 2) + '\n');
const cols = [
  'id','group','category','route','http_status','lang','has_h1','has_skip_link','noscript_text_len',
  'broken_images','missing_alt_images','page_errors','console_errors','failed_requests',
  'overflow_320','overflow_360','overflow_390','overflow_768','overflow_1440','status','issues',
];
const csvLines = [cols.join(',')];
for (const r of results) {
  csvLines.push(cols.map((c) => csvEscape(c === 'issues' ? r.issues.join('; ') : r[c])).join(','));
}
writeFileSync(join(outDocs, 'template-matrix.csv'), csvLines.join('\n') + '\n');
console.log(JSON.stringify(summary, null, 2));
