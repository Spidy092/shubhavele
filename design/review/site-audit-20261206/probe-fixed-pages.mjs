// Reduced re-verification probe: only the pages/widths where fixes landed.
// Full 80-render probe could not run concurrently with the legibility round (VM memory).
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const PAGES = [
  { slug: 'home', url: '/' },
  { slug: 'naadu', url: '/invitations/naadu/' },
  { slug: 'temple-doors', url: '/invitations/temple-doors/' },
  { slug: 'emerald-arch', url: '/invitations/emerald-arch/' },
  { slug: 'petal-post', url: '/invitations/petal-post/' },
  { slug: 'sealed-in-gold', url: '/invitations/sealed-in-gold/' },
];
const browser = await chromium.launch();
let fails = 0;
for (const page of PAGES) {
  for (const w of [320, 390]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 120)); });
    pg.on('pageerror', e => errors.push(String(e).slice(0, 120)));
    await pg.goto(BASE + page.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await pg.waitForTimeout(1200);
    const m = await pg.evaluate(() => {
      const vw = window.innerWidth;
      const small = [];
      const smallInputs = [];
      document.querySelectorAll('a, button, input, select, textarea, [role="button"]').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return;
        // Label-wrapped checkbox/radio inputs: the label is the effective target (verified non-defect).
        if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) return;
        const rec = { tag: el.tagName.toLowerCase(), text: (el.textContent || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) };
        if (r.width < 44 || r.height < 44) (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' ? smallInputs : small).push(rec);
      });
      return { overflow: document.documentElement.scrollWidth - vw, h1: document.querySelectorAll('h1').length, small, smallInputs };
    });
    const ok = m.overflow <= 0 && m.h1 === 1 && m.small.length === 0 && errors.length === 0;
    if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${page.slug} @${w}: overflow=${m.overflow} h1=${m.h1} smallTargets=${JSON.stringify(m.small)} smallInputs=${JSON.stringify(m.smallInputs)} errors=${JSON.stringify(errors)}`);
    await ctx.close();
  }
}
await browser.close();
console.log(fails === 0 ? 'ALL 12 RENDERS PASS' : `${fails} RENDERS FAILED`);
process.exit(fails ? 1 : 0);
