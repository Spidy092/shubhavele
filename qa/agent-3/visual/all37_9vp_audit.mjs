#!/usr/bin/env node
/**
 * Agent 3: Complete 37-design x 9-viewport audit (320, 360, 390, 412, 768, 1024, 1280, 1440, 1920px)
 * with exact editor/publishing capability mapping (36 baseline vs +1 midnight-groove)
 * and repeatable viewport screenshots saved outside public/.
 */
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const INT_ROOT = process.env.INTEGRATION_ROOT || '/home/antigravity/Spidy092/shubhavele-integration';
const DIST = join(INT_ROOT, 'dist');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const SHOT_DIR = process.env.QA_ALL37_SHOT_DIR || '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f9f936fa-026a-4461-bc45-68cf62fbc8eb/scratch/all37-screenshots';
const require = createRequire(join(INT_ROOT, 'package.json'));
const { chromium } = require('playwright');
const { INVITATION_TEMPLATES } = await import(`${INT_ROOT}/workers/shared/invitation-themes.mjs`);
const { currentTemplatePins } = await import(`${INT_ROOT}/workers/application/template-version.mjs`);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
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

const inv = JSON.parse(readFileSync(join(INT_ROOT, 'docs/phase0/evidence/dev03-design-source-inventory.json'), 'utf8'));
const designs = [];
for (const [cat, ids] of Object.entries(inv.pilotCatalogue)) {
  for (const id of ids) designs.push({ id, classification: 'supported-pilot-template', in_36_baseline: true, category: cat, route: `/invitations/${id}/` });
}
for (const [cat, ids] of Object.entries(inv.additionalReviewCatalogue)) {
  for (const id of ids) designs.push({ id, classification: 'additional-review-template', in_36_baseline: false, category: cat, route: `/invitations/${id}/` });
}
for (const id of inv.standaloneSaveTheDates) {
  designs.push({ id, classification: 'standalone-save-the-date', in_36_baseline: true, category: 'save-the-date', route: `/save-the-date/${id}/` });
}
designs.push({ id: inv.bespokeDemo, classification: 'bespoke-static-demo', in_36_baseline: true, category: 'wedding', route: `/invitations/${inv.bespokeDemo}/` });

const VIEWPORTS = [320, 360, 390, 412, 768, 1024, 1280, 1440, 1920];
mkdirSync(SHOT_DIR, { recursive: true });
const { server, baseUrl } = await startServer(DIST);
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const rows = [];
try {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 320, height: 640 } });
  const page = await ctx.newPage();

  for (const d of designs) {
    const editable = Object.hasOwn(INVITATION_TEMPLATES, d.id);
    const pins = currentTemplatePins(d.id);
    const vpOverflow = {};
    let maxOverflow = 0;
    let shots = 0;
    await page.goto(baseUrl + d.route, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(80);
    for (const w of VIEWPORTS) {
      const h = w <= 412 ? 844 : w === 768 ? 1024 : 900;
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(30);
      const ov = await page.evaluate(() => Math.max(0, Math.ceil(document.documentElement.scrollWidth - window.innerWidth)));
      vpOverflow[w] = ov;
      if (ov > maxOverflow) maxOverflow = ov;
      await page.screenshot({ path: join(SHOT_DIR, `${d.id}-${w}px.png`), fullPage: false });
      shots++;
    }
    rows.push({
      ...d,
      editable_and_publishable_pin: editable,
      template_version_pin: pins ? `s${pins.schema}/t${pins.template}/r${pins.renderer}` : 'none',
      max_overflow_px: maxOverflow,
      overflow_by_viewport: vpOverflow,
      screenshots_captured: shots,
    });
  }
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

const outReports = resolve('/home/antigravity/Spidy092/shubhavele-agent3/qa/agent-3/reports');
const outDocs = resolve('/home/antigravity/Spidy092/shubhavele-agent3/docs/agents/agent-3');
const summary = {
  generated_at: new Date().toISOString(),
  total_designs: rows.length,
  in_36_baseline: rows.filter((r) => r.in_36_baseline).length,
  editable_publishable_templates: rows.filter((r) => r.editable_and_publishable_pin).length,
  standalone_or_demo_no_pin: rows.filter((r) => !r.editable_and_publishable_pin).length,
  total_viewport_checks: rows.length * VIEWPORTS.length,
  total_screenshots: rows.reduce((s, r) => s + r.screenshots_captured, 0),
  designs_with_overflow_gt_1px: rows.filter((r) => r.max_overflow_px > 1).length,
  screenshot_dir: SHOT_DIR,
};
writeFileSync(join(outReports, 'all37-9vp-report.json'), JSON.stringify({ summary, designs: rows }, null, 2) + '\n');

const cols = ['id', 'classification', 'in_36_baseline', 'category', 'route', 'editable_and_publishable_pin', 'template_version_pin', 'max_overflow_px', 'screenshots_captured'];
const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => r[c]).join(','))].join('\n') + '\n';
writeFileSync(join(outDocs, 'template-reconciliation-37.csv'), csv);
console.log(JSON.stringify(summary, null, 2));
