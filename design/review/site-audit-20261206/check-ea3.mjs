import { chromium } from 'playwright-core';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
const pg = await ctx.newPage();
await pg.goto('http://127.0.0.1:4173/invitations/emerald-arch/', { waitUntil: 'domcontentloaded' });
await pg.waitForTimeout(1200);
const info = await pg.evaluate(() => {
  const out = [];
  for (const name of ['guests-0', 'guests-5']) {
    const el = document.querySelector(`select[name="${name}"]`);
    const cs = getComputedStyle(el);
    const chain = [];
    let node = el;
    while (node && node !== document.body) {
      const t = getComputedStyle(node).transform;
      if (t && t !== 'none') chain.push(node.tagName + '.' + String(node.className).slice(0, 40) + ' transform=' + t);
      node = node.parentElement;
    }
    out.push({ name, fontSize: cs.fontSize, offsetH: el.offsetHeight, rectH: +el.getBoundingClientRect().height.toFixed(1), height: cs.height, padding: cs.padding, boxSizing: cs.boxSizing, transforms: chain });
  }
  return out;
});
console.log(JSON.stringify(info, null, 1));
await b.close();
