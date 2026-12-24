#!/usr/bin/env node
/**
 * Agent 3: Deep accessibility (keyboard-only traversal, 200% zoom reflow, contrast check,
 * reduced motion) + low-bandwidth (slow 4G / 3G) & heap/audio performance audit
 * using Playwright's chromium-1255.
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const DIST = join(INT_ROOT, 'dist');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const require = createRequire(join(INT_ROOT, 'package.json'));
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function startServer(root) {
  return new Promise((done) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent((req.url || '/').split('?')[0]);
      let f = join(root, p);
      if (p.endsWith('/')) f = join(f, 'index.html');
      else if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
      if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
      const buf = readFileSync(f);
      const mime = MIME[extname(f).toLowerCase()] || 'application/octet-stream';
      const range = req.headers.range;
      if (range && mime.startsWith('audio/')) {
        const m = /bytes=(\d+)-(\d*)/.exec(range);
        if (m) {
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), buf.length - 1) : Math.min(start + 65535, buf.length - 1);
          res.writeHead(206, {
            'Content-Type': mime,
            'Content-Range': `bytes ${start}-${end}/${buf.length}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
          });
          res.end(buf.subarray(start, end + 1));
          return;
        }
      }
      res.writeHead(200, { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Content-Length': buf.length });
      res.end(buf);
    });
    server.listen(0, '127.0.0.1', () => done({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
  });
}

const ROUTES = ['/', '/app/', '/invitations/naadu/', '/invitations/mallige-morning/', '/invitations/woodland-birthday/', '/invitations/chandni-mahal-3d/'];
const { server, baseUrl } = await startServer(DIST);
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const results = [];
try {
  // Pass 1: keyboard-only, 200% text scaling, contrast & focus, audio check
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();

  for (const route of ROUTES) {
    await page.goto(baseUrl + route, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(200);

    // Keyboard Tab traversal up to 12 stops
    const stops = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const st = getComputedStyle(el);
        const outlinePx = parseFloat(st.outlineWidth) || 0;
        const hasVisibleRing = (st.outlineStyle !== 'none' && outlinePx > 0) || st.boxShadow !== 'none';
        return {
          tag: el.tagName,
          label: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('href') || '').trim().slice(0, 35),
          hasVisibleRing,
        };
      });
      if (info) stops.push(info);
    }

    // 200% text scale reflow test (equivalent to WCAG 1.4.4 / 1.4.10 check)
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(120);
    const zoom200Overflow = await page.evaluate(() => Math.max(0, Math.ceil(document.documentElement.scrollWidth - window.innerWidth)));
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

    // Audio preload attribute check
    const audioInfo = await page.evaluate(() =>
      Array.from(document.querySelectorAll('audio')).map((a) => ({
        src: a.getAttribute('src') || a.querySelector('source')?.getAttribute('src') || '',
        preload: a.getAttribute('preload') || '(default)',
        autoplay: a.hasAttribute('autoplay'),
      }))
    );

    // JS Heap & contrast via axe color-contrast
    const heapBytes = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
    const axeContrast = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();

    results.push({
      route,
      keyboard_stops: stops.length,
      stops_without_visible_ring: stops.filter((s) => !s.hasVisibleRing).length,
      zoom_200_overflow_px: zoom200Overflow,
      audio_elements: audioInfo,
      js_heap_mb: heapBytes ? Number((heapBytes / (1024 * 1024)).toFixed(2)) : null,
      contrast_violations: axeContrast.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') || '' })),
    });
  }
  await ctx.close();

  // Pass 2: Low-bandwidth simulation (Slow 4G via CDP: 150ms RTT, 1.6 Mbps down)
  const lbCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const lbPage = await lbCtx.newPage();
  const cdp = await lbCtx.newCDPSession(lbPage);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  const lowBw = [];
  for (const route of ['/', '/app/', '/invitations/mallige-morning/', '/invitations/woodland-birthday/']) {
    await lbPage.addInitScript(() => {
      window.__lcp = null;
      window.__cls = 0;
      new PerformanceObserver((l) => {
        const es = l.getEntries();
        if (es.length) window.__lcp = es[es.length - 1].startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const t0 = Date.now();
    await lbPage.goto(baseUrl + route, { waitUntil: 'load', timeout: 30000 });
    await lbPage.waitForTimeout(200);
    const m = await lbPage.evaluate(() => {
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      const res = performance.getEntriesByType('resource');
      const audioBytes = res.filter((r) => /\.(mp3|wav)/.test(r.name)).reduce((s, r) => s + (r.transferSize || 0), 0);
      const imgBytes = res.filter((r) => r.initiatorType === 'img').reduce((s, r) => s + (r.transferSize || 0), 0);
      return {
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
        lcpMs: window.__lcp != null ? Math.round(window.__lcp) : null,
        cls: Number((window.__cls || 0).toFixed(4)),
        imgKB: Number((imgBytes / 1024).toFixed(1)),
        audioKB: Number((audioBytes / 1024).toFixed(1)),
      };
    });
    lowBw.push({ route, wallMs: Date.now() - t0, ...m });
  }
  await lbCtx.close();

  const outPath = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports/deep-a11y-lowbw-report.json');
  mkdirSync(resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports'), { recursive: true });
  writeFileSync(outPath, JSON.stringify({ generated_at: new Date().toISOString(), browser: browser.version(), a11y_and_audio: results, low_bandwidth_slow4g: lowBw }, null, 2) + '\n');
  console.log(JSON.stringify({ a11y_and_audio: results, low_bandwidth_slow4g: lowBw }, null, 2));
} finally {
  await browser.close();
  server.close();
}
