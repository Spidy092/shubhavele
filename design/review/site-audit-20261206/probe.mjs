// Site audit probe — Shubhavele full-site audit 2026-12-06.
// Renders every page at 320/360/390/768/1440, measures overflow, tap targets,
// SEO basics (title/meta/h1/alt), console+page errors, and screenshots.
// Usage: BASE=http://127.0.0.1:4173 node probe.mjs [outdir]
// Exits non-zero if any page has horizontal overflow.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = process.argv[2] || 'design/review/site-audit-20261206';
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PAGES = [
  { slug: 'home', url: '/' },
  ...['mysuru-royal','lotus-lights','mallige-morning','marigold-courtyard','petal-post','silk-and-kolam','emerald-arch','temple-doors','sealed-in-gold','peacock-hall-3d','naadu','woodland-birthday','nam-mane','little-moon'].map(id => ({ slug: id, url: `/invitations/${id}/` })),
  { slug: 'research-competitors', url: '/research/competitors/' },
];
const VIEWPORTS = [320, 360, 390, 768, 1440];

const browser = await chromium.launch();
const results = [];
for (const page of PAGES) {
  for (const w of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, isMobile: w < 768, hasTouch: w < 768 });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
    pg.on('pageerror', e => errors.push('pageerror: ' + String(e).slice(0, 300)));
    let status = 0;
    try {
      const resp = await pg.goto(BASE + page.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      status = resp ? resp.status() : 0;
      await pg.waitForTimeout(1500);
      // scroll through to trigger reveals / lazy content
      await pg.evaluate(async () => { await new Promise(r => { let y = 0; const t = setInterval(() => { y += 600; window.scrollTo(0, y); if (y >= document.body.scrollHeight) { clearInterval(t); r(null); } }, 60); }); });
      await pg.waitForTimeout(800);
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(400);
    } catch (e) { errors.push('goto: ' + String(e).slice(0, 200)); }
    const m = await pg.evaluate(() => {
      const vw = window.innerWidth;
      const offenders = [];
      document.querySelectorAll('body *').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed' && r.left < 0) return; // off-canvas drawers etc.
        if (r.right > vw + 1) offenders.push({ tag: el.tagName.toLowerCase(), cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className)).slice(0, 80), id: el.id || '', text: (el.textContent || '').trim().slice(0, 60), right: Math.round(r.right), overflow: Math.round(r.right - vw) });
      });
      offenders.sort((a, b) => b.overflow - a.overflow);
      const smallTargets = [];
      document.querySelectorAll('a, button, input, select, textarea, [role="button"]').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return;
        if (r.width < 44 || r.height < 44) smallTargets.push({ tag: el.tagName.toLowerCase(), cls: String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 60), text: (el.textContent || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 50), w: Math.round(r.width), h: Math.round(r.height) });
      });
      const imgsNoAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
      const imgsEmptyAlt = [...document.querySelectorAll('img')].filter(i => i.getAttribute('alt') === '').length;
      return {
        scrollW: document.documentElement.scrollWidth, innerW: vw,
        overflowPx: document.documentElement.scrollWidth - vw,
        offenders: offenders.slice(0, 8),
        smallTargets: smallTargets.slice(0, 12),
        smallTargetCount: smallTargets.length,
        h1: document.querySelectorAll('h1').length,
        h1Text: [...document.querySelectorAll('h1')].map(h => h.textContent.trim().slice(0, 80)),
        title: document.title,
        metaDesc: document.querySelector('meta[name="description"]')?.getAttribute('content') || null,
        viewportMeta: document.querySelector('meta[name="viewport"]')?.getAttribute('content') || null,
        imgs: document.querySelectorAll('img').length, imgsNoAlt, imgsEmptyAlt,
        headings: [...document.querySelectorAll('h1,h2,h3')].map(h => h.tagName + ':' + h.textContent.trim().slice(0, 50)).slice(0, 25),
        links: document.querySelectorAll('a[href]').length,
      };
    }).catch(e => ({ error: String(e) }));
    const shot = `${page.slug}-${w}.png`;
    await pg.screenshot({ path: path.join(SHOTS, shot), fullPage: false }).catch(() => {});
    results.push({ page: page.slug, url: page.url, viewport: w, status, errors, ...m });
    console.log(`${page.slug} @${w}: status=${status} overflow=${m.overflowPx ?? '?'} h1=${m.h1} targets<44=${m.smallTargetCount ?? '?'} errs=${errors.length}`);
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'probe-results.json'), JSON.stringify(results, null, 2));
const overflowPages = results.filter(r => (r.overflowPx || 0) > 0);
console.log(`\nOVERFLOW pages: ${overflowPages.length} of ${results.length} renders`);
for (const r of overflowPages) console.log(`  ${r.page} @${r.viewport}: +${r.overflowPx}px — ${r.offenders?.[0] ? r.offenders[0].tag + '.' + r.offenders[0].cls + ' "' + r.offenders[0].text + '"' : '?'}`);
process.exit(overflowPages.length ? 1 : 0);
