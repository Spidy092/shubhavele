import { chromium } from 'playwright-core';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
const pg = await ctx.newPage();
await pg.goto('http://127.0.0.1:4173/invitations/naadu/', { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1500);
const info = await pg.evaluate(() => {
  const els = [];
  document.querySelectorAll('section, div').forEach(el => {
    const r = el.getBoundingClientRect();
    const top = r.top + window.scrollY;
    if (r.height > 500 && top > 2500 && top < 6000) els.push({ tag: el.tagName, cls: String(el.className).slice(0,60), top: Math.round(top), h: Math.round(r.height), text: (el.textContent||'').trim().slice(0,50) });
  });
  return { docH: document.body.scrollHeight, els: els.slice(0, 15) };
});
console.log(JSON.stringify(info, null, 1));
for (const y of [3600, 4000, 4400]) {
  await pg.evaluate(y => window.scrollTo(0, y), y);
  await pg.waitForTimeout(700);
  await pg.screenshot({ path: `design/review/site-audit-20261206/shots/naadu-live-${y}.png` });
}
await b.close();
