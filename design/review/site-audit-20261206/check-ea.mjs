import { chromium } from 'playwright-core';
const b = await chromium.launch();
for (const [slug, url, sel] of [
  ['emerald-arch', '/invitations/emerald-arch/', 'button'],
  ['petal-post', '/invitations/petal-post/', 'button'],
]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:4173' + url, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1200);
  const atLoad = await pg.evaluate((sel) => {
    const out = [];
    document.querySelectorAll(sel).forEach(el => {
      const t = (el.textContent || '').trim();
      if (/Confirm RSVP|English|ಕನ್ನಡ/.test(t)) { const r = el.getBoundingClientRect(); out.push({ text: t.slice(0,30), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }); }
    });
    return out;
  }, sel);
  console.log(slug, 'at-load:', JSON.stringify(atLoad));
  await pg.evaluate(async () => { await new Promise(r => { let y = 0; const t = setInterval(() => { y += 600; window.scrollTo(0, y); if (y >= document.body.scrollHeight) { clearInterval(t); r(null); } }, 60); }); });
  await pg.waitForTimeout(800);
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.waitForTimeout(400);
  const afterScroll = await pg.evaluate((sel) => {
    const out = [];
    document.querySelectorAll(sel).forEach(el => {
      const t = (el.textContent || '').trim();
      if (/Confirm RSVP|English|ಕನ್ನಡ/.test(t)) { const r = el.getBoundingClientRect(); out.push({ text: t.slice(0,30), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }); }
    });
    return out;
  }, sel);
  console.log(slug, 'after-scroll:', JSON.stringify(afterScroll));
  await ctx.close();
}
await b.close();
