import { chromium } from 'playwright-core';
const pages = ['/', '/invitations/mysuru-royal/', '/invitations/emerald-arch/', '/invitations/temple-doors/', '/invitations/sealed-in-gold/', '/invitations/naadu/', '/invitations/petal-post/', '/invitations/woodland-birthday/', '/invitations/little-moon/', '/invitations/nam-mane/', '/invitations/lotus-lights/'];
const b = await chromium.launch();
for (const url of pages) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:4173' + url, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1200);
  const res = await pg.evaluate(() => {
    const out = [];
    document.querySelectorAll('input, select, textarea').forEach(el => {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 16) out.push({ tag: el.tagName.toLowerCase(), type: el.type || el.name || '', name: el.name || '', cls: String(el.className).slice(0, 40), fs });
    });
    return out;
  });
  console.log(url, res.length ? JSON.stringify(res.slice(0, 8)) : 'all inputs >=16px');
  await ctx.close();
}
await b.close();
