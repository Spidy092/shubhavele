#!/usr/bin/env node
/**
 * Agent 3: Read-only Chromium audit of all three hosted TEST/preview deployments.
 * Checks visible Sign-in / Register / Studio / Admin controls, network failures,
 * console/page errors, mobile menu, and refresh behavior. Zero mutations.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const INT_ROOT = '/home/antigravity/Spidy092/shubhavele-integration';
const CHROME = '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const SHOT_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f9f936fa-026a-4461-bc45-68cf62fbc8eb/scratch/hosted-shots';
mkdirSync(SHOT_DIR, { recursive: true });
const require = createRequire(join(INT_ROOT, 'package.json'));
const { chromium } = require('playwright');

const HOSTS = [
  { name: 'pages-branch-alias', url: 'https://integration-customer-studio.shubhavele.pages.dev', fixed: false },
  { name: 'pages-fixed-4ce8fec5', url: 'https://4ce8fec5.shubhavele.pages.dev', fixed: true },
  { name: 'worker-staging', url: 'https://shubhavele-customer-staging.bhaivatech.workers.dev', fixed: false },
];
const PATHS = ['/', '/app/', '/app/?template=naadu'];

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];

try {
  for (const h of HOSTS) {
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: vp, ignoreHTTPSErrors: false });
      const page = await ctx.newPage();
      for (const p of PATHS) {
        if (vp.width === 390 && p === '/app/?template=naadu') continue;
        const pageErrors = [];
        const consoleErrors = [];
        const failedReqs = [];
        const onPE = (e) => pageErrors.push(e.message);
        const onC = (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); };
        const onR = (r) => { if (r.status() >= 400) failedReqs.push({ url: r.url(), status: r.status(), ct: r.headers()['content-type'] || '' }); };
        const onRF = (r) => failedReqs.push({ url: r.url(), status: r.failure()?.errorText || 'FAILED' });
        page.on('pageerror', onPE);
        page.on('console', onC);
        page.on('response', onR);
        page.on('requestfailed', onRF);

        let navStatus = 0;
        try {
          const resp = await page.goto(h.url + p, { waitUntil: 'networkidle', timeout: 20000 });
          navStatus = resp ? resp.status() : 0;
        } catch (e) {
          pageErrors.push('goto: ' + e.message.slice(0, 120));
        }
        await page.waitForTimeout(400);

        const dom = await page.evaluate(() => {
          const controls = Array.from(document.querySelectorAll('a, button')).map((el) => ({
            tag: el.tagName,
            text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 60),
            href: el.getAttribute('href') || '',
            visible: el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0,
          })).filter((c) => c.visible && c.text);
          const match = (re) => controls.filter((c) => re.test(c.text + ' ' + c.href));
          return {
            title: document.title,
            h1: (document.querySelector('h1')?.innerText || '').trim().slice(0, 80),
            overflowPx: Math.max(0, Math.ceil(document.documentElement.scrollWidth - window.innerWidth)),
            bodySnippet: (document.body?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 320),
            signInControls: match(/sign[\s-]?in|log[\s-]?in|account/i).slice(0, 8),
            registerControls: match(/sign[\s-]?up|register|create account/i).slice(0, 6),
            studioControls: match(/studio|\/desk/i).slice(0, 6),
            adminControls: match(/admin|operator|commerce/i).slice(0, 6),
            guestEditControls: match(/edit|try|customize|create|start|template/i).slice(0, 8),
          };
        });

        // Screenshot key states
        if (vp.width === 1440 && (p === '/' || p === '/app/')) {
          const sname = `${h.name}-${p === '/' ? 'home' : 'app'}-1440.png`;
          await page.screenshot({ path: join(SHOT_DIR, sname), fullPage: false });
        }
        if (vp.width === 390 && p === '/') {
          await page.screenshot({ path: join(SHOT_DIR, `${h.name}-home-390.png`), fullPage: false });
        }

        // Refresh test on /app/ desktop
        let refreshOk = null;
        if (vp.width === 1440 && p === '/app/') {
          const rr = await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => null);
          refreshOk = rr ? rr.status() === 200 : false;
        }

        page.off('pageerror', onPE);
        page.off('console', onC);
        page.off('response', onR);
        page.off('requestfailed', onRF);

        results.push({
          host: h.name,
          url: h.url + p,
          fixed_deployment: h.fixed,
          viewport: `${vp.width}x${vp.height}`,
          navStatus,
          refreshOk,
          overflowPx: dom.overflowPx,
          title: dom.title,
          h1: dom.h1,
          signInControls: dom.signInControls,
          registerControls: dom.registerControls,
          studioControls: dom.studioControls,
          adminControls: dom.adminControls,
          bodySnippet: dom.bodySnippet,
          failedReqs,
          pageErrors,
          consoleErrors,
        });
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

const out = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports/hosted-browser-audit.json');
writeFileSync(out, JSON.stringify({ generated_at: new Date().toISOString(), screenshot_dir: SHOT_DIR, results }, null, 2) + '\n');
for (const r of results) {
  console.log(`\n[${r.host} ${r.viewport}] ${r.url} -> HTTP ${r.navStatus} | overflow=${r.overflowPx} | refresh=${r.refreshOk}`);
  console.log(`  signIn=${r.signInControls.map((c) => `${c.text}(${c.href})`).join(', ') || 'NONE'}`);
  console.log(`  register=${r.registerControls.map((c) => c.text).join(', ') || 'NONE'} | studio=${r.studioControls.map((c) => `${c.text}(${c.href})`).join(', ') || 'NONE'} | admin=${r.adminControls.map((c) => c.text).join(', ') || 'NONE'}`);
  console.log(`  failedReqs=${JSON.stringify(r.failedReqs.slice(0, 5))}`);
  console.log(`  pageErrs=${r.pageErrors.length} consoleErrs=${r.consoleErrors.length}`);
}
