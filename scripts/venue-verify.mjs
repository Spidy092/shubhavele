// venue-verify.mjs — confirm each Batch 2 venue image loads when scrolled into view (lazy).
// Usage: node venue-verify.mjs [baseUrl] [outFile] [id1 id2 ...]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4326';
const out = process.argv[3] || '/data/home/venue-verify.json';
const IDS = process.argv.slice(4);
if (!IDS.length) { console.log('usage: node venue-verify.mjs [baseUrl] [outFile] id1 id2 ...'); process.exit(1); }

const browser = await chromium.launch();
const results = [];
for (const id of IDS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rec = { id };
  try {
    await page.goto(`${base}/invitations/${id}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    // Scroll the venue image into view and wait for lazy load.
    const scrolled = await page.evaluate(() => {
      const img = document.querySelector('.round-venue img, [class*="venue"] img');
      if (!img) return false;
      img.scrollIntoView({ block: 'center' });
      return true;
    });
    rec.scrolled = scrolled;
    await page.waitForTimeout(2500);
    rec.venue = await page.evaluate(() => {
      const img = document.querySelector('.round-venue img, [class*="venue"] img');
      if (!img) return { found: false };
      const r = img.getBoundingClientRect();
      return { found: true, src: (img.getAttribute('src') || '').split('/').pop(), w: Math.round(r.width), h: Math.round(r.height), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0, alt: (img.getAttribute('alt') || '').slice(0, 60) };
    });
    // Also re-check the couple image after scrolling (it should still be loaded).
    rec.couple = await page.evaluate(() => {
      const img = document.querySelector('.round-couple img, [class*="couple"] img');
      if (!img) return { found: false };
      return { found: true, src: (img.getAttribute('src') || '').split('/').pop(), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0 };
    });
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  results.push(rec);
  console.log(`${rec.ok ? 'OK ' : 'ERR'} ${id.padEnd(18)} venue=${JSON.stringify(rec.venue)} coupleLoaded=${rec.couple?.loaded}`);
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${out}`);
