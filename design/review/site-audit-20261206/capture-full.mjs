// Full-page captures for visual alignment review (audit phase).
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = 'design/review/site-audit-20261206/shots';
const jobs = [
  ['home', '/', [390, 1440]],
  ['naadu', '/invitations/naadu/', [390]],
  ['petal-post', '/invitations/petal-post/', [390]],
  ['emerald-arch', '/invitations/emerald-arch/', [390]],
  ['research-competitors', '/research/competitors/', [390, 1440]],
];
const browser = await chromium.launch();
for (const [slug, url, widths] of jobs) {
  for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 768 });
    const pg = await ctx.newPage();
    await pg.goto(BASE + url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await pg.waitForTimeout(1500);
    await pg.evaluate(async () => { await new Promise(r => { let y = 0; const t = setInterval(() => { y += 600; window.scrollTo(0, y); if (y >= document.body.scrollHeight) { clearInterval(t); r(null); } }, 60); }); });
    await pg.waitForTimeout(600);
    await pg.screenshot({ path: `${OUT}/full-${slug}-${w}.png`, fullPage: true });
    console.log('captured', slug, w);
    await ctx.close();
  }
}
await browser.close();
