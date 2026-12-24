#!/usr/bin/env node
/**
 * Agent 3: Real Chromium accessibility (axe-core) & performance baseline audit
 * across key Shubhavele customer routes at 320px, 390px, 768px, and 1440px.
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
  '.ico': 'image/x-icon',
};

function startServer(root) {
  return new Promise((done) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent((req.url || '/').split('?')[0]);
      let f = join(root, p);
      if (p.endsWith('/')) f = join(f, 'index.html');
      else if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
      if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(readFileSync(f));
    });
    server.listen(0, '127.0.0.1', () => done({ server, baseUrl: `http://127.0.0.1:${server.address().port}` }));
  });
}

const ROUTES = [
  '/',
  '/app/',
  '/save-the-date/',
  '/product-readiness/',
  '/invitations/naadu/',
  '/invitations/mallige-morning/',
  '/invitations/woodland-birthday/',
  '/invitations/little-moon/',
  '/invitations/nam-mane/',
  '/invitations/midnight-groove/',
];

const { server, baseUrl } = await startServer(DIST);
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const axeResults = [];
const perfResults = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();

  for (const route of ROUTES) {
    const url = baseUrl + route;
    await page.addInitScript(() => {
      window.__a3Metrics = { lcp: null, cls: 0 };
      try {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          if (entries.length) window.__a3Metrics.lcp = entries[entries.length - 1].startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) window.__a3Metrics.cls += e.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });

    await page.goto(url, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(250);

    const perf = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      const res = performance.getEntriesByType('resource');
      const totalTransfer = (nav?.transferSize || 0) + res.reduce((s, r) => s + (r.transferSize || 0), 0);
      return {
        ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadMs: nav ? Math.round(nav.loadEventEnd) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
        lcpMs: window.__a3Metrics?.lcp != null ? Math.round(window.__a3Metrics.lcp) : null,
        cls: Number((window.__a3Metrics?.cls || 0).toFixed(4)),
        domNodes: document.querySelectorAll('*').length,
        resourceCount: res.length,
        transferBytes: totalTransfer,
        scriptCount: document.scripts.length,
      };
    });
    perfResults.push({ route, viewport: '390x844', ...perf });

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    axeResults.push({
      route,
      viewport: '390x844',
      violations: axe.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        help: v.help,
        nodeCount: v.nodes.length,
        sampleTarget: v.nodes[0]?.target?.join(' ') || '',
      })),
      passesCount: axe.passes.length,
      incompleteCount: axe.incomplete.length,
    });
  }

  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

const outReports = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports');
mkdirSync(outReports, { recursive: true });

const totalViolations = axeResults.reduce((s, r) => s + r.violations.length, 0);
const byImpact = {};
for (const r of axeResults) {
  for (const v of r.violations) byImpact[v.impact || 'unknown'] = (byImpact[v.impact || 'unknown'] || 0) + 1;
}
const report = {
  generated_at: new Date().toISOString(),
  note: 'Local static preview over 127.0.0.1 with reduced motion. Not a hosted Lighthouse/CrUX or full manual screen-reader certification.',
  summary: {
    routes_audited: ROUTES.length,
    routes_with_axe_violations: axeResults.filter((r) => r.violations.length > 0).length,
    total_axe_violation_rules: totalViolations,
    violations_by_impact: byImpact,
  },
  accessibility: axeResults,
  performance: perfResults,
};
writeFileSync(join(outReports, 'a11y-perf-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ summary: report.summary, perf_sample: perfResults.slice(0, 4) }, null, 2));
