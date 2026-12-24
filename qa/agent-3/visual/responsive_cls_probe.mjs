#!/usr/bin/env node
/**
 * Agent 3: 9-viewport responsive audit (320, 360, 390, 412, 768, 1024, 1280, 1440, 1920),
 * CLS layout-shift source attribution, touch-target check, keyboard focus probe,
 * and repeatable screenshot capture (stored outside public/).
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const DIST = join(INT_ROOT, 'dist');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/google-chrome';
const SHOT_DIR = process.env.QA_SHOT_DIR || '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f9f936fa-026a-4461-bc45-68cf62fbc8eb/scratch/qa-screenshots';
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

const VIEWPORTS = [320, 360, 390, 412, 768, 1024, 1280, 1440, 1920];
const SHOT_WIDTHS = new Set([360, 390, 768, 1440]);
const ROUTES = [
  '/',
  '/app/',
  '/save-the-date/',
  '/invitations/naadu/',
  '/invitations/mallige-morning/',
  '/invitations/woodland-birthday/',
  '/invitations/little-moon/',
  '/invitations/nam-mane/',
  '/invitations/midnight-groove/',
];

mkdirSync(SHOT_DIR, { recursive: true });
const { server, baseUrl } = await startServer(DIST);
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const report = {
  generated_at: new Date().toISOString(),
  screenshot_dir: SHOT_DIR,
  viewports: VIEWPORTS,
  routes: [],
  cls_findings: [],
  overflow_issues: [],
  small_touch_targets: [],
  keyboard_issues: [],
};

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();

  for (const route of ROUTES) {
    const slug = route === '/' ? 'home' : route.replace(/^\/|\/$/g, '').replace(/\//g, '__');
    const url = baseUrl + route;

    await page.addInitScript(() => {
      window.__clsEntries = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) {
              const srcs = (e.sources || []).map((s) => {
                const n = s.node;
                const desc = n ? `${n.tagName}${n.id ? '#' + n.id : ''}${n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : 'detached';
                return {
                  node: desc,
                  prev: s.previousRect ? { x: Math.round(s.previousRect.x), y: Math.round(s.previousRect.y), w: Math.round(s.previousRect.width), h: Math.round(s.previousRect.height) } : null,
                  curr: s.currentRect ? { x: Math.round(s.currentRect.x), y: Math.round(s.currentRect.y), w: Math.round(s.currentRect.width), h: Math.round(s.currentRect.height) } : null,
                };
              });
              window.__clsEntries.push({ value: Number(e.value.toFixed(4)), startMs: Math.round(e.startTime), sources: srcs });
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url, { waitUntil: 'load', timeout: 20000 });
    await page.waitForTimeout(350);

    const clsEntries = await page.evaluate(() => window.__clsEntries || []);
    const totalCls = Number(clsEntries.reduce((s, e) => s + e.value, 0).toFixed(4));
    if (totalCls > 0.05) {
      report.cls_findings.push({ route, viewport: '390x844', totalCls, entries: clsEntries });
    }

    // Touch target check at 390x844 (WCAG 2.2 AA 24x24 minimum for visible interactive controls)
    const tiny = await page.evaluate(() => {
      const items = [];
      for (const el of document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea')) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 24 || r.height < 24) {
          items.push({
            tag: el.tagName,
            text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('name') || '').trim().slice(0, 40),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
      return items;
    });
    if (tiny.length) report.small_touch_targets.push({ route, count: tiny.length, sample: tiny.slice(0, 8) });

    // Keyboard first-Tab focus probe
    await page.keyboard.press('Tab');
    const firstFocus = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { focused: false };
      const st = getComputedStyle(a);
      return {
        focused: true,
        tag: a.tagName,
        text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 40),
        outlineWidth: st.outlineWidth,
        outlineStyle: st.outlineStyle,
        isSkip: a.matches('a[href^="#"]'),
      };
    });
    if (!firstFocus.focused) report.keyboard_issues.push({ route, issue: 'first_tab_did_not_focus_element' });

    // 9-viewport sweep + screenshots on key widths
    const vpResults = {};
    for (const w of VIEWPORTS) {
      const h = w <= 412 ? 844 : w === 768 ? 1024 : 900;
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(60);
      const ov = await page.evaluate(() => Math.max(0, Math.ceil(document.documentElement.scrollWidth - window.innerWidth)));
      vpResults[w] = ov;
      if (ov > 1) report.overflow_issues.push({ route, width: w, overflowPx: ov });
      if (SHOT_WIDTHS.has(w)) {
        await page.screenshot({ path: join(SHOT_DIR, `${slug}-${w}px.png`), fullPage: false });
      }
    }

    report.routes.push({ route, totalCls, tinyTouchTargets: tiny.length, firstFocus, overflowByWidth: vpResults });
  }

  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

const outPath = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports/responsive-cls-report.json');
writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  routes_checked: report.routes.length,
  viewports_per_route: VIEWPORTS.length,
  overflow_issues: report.overflow_issues.length,
  cls_findings_over_0_05: report.cls_findings.map((c) => ({ route: c.route, totalCls: c.totalCls, topSource: c.entries[0]?.sources?.[0]?.node })),
  routes_with_small_touch_targets: report.small_touch_targets.map((x) => ({ route: x.route, count: x.count, sample: x.sample.slice(0, 3) })),
  keyboard_issues: report.keyboard_issues,
}, null, 2));
