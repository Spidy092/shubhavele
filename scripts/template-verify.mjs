// template-verify.mjs — generic per-template verification (countdown, RSVP, motion, images, screenshots).
// Usage: node template-verify.mjs [baseUrl] [outDir] id1 id2 ...
//   baseUrl default http://localhost:4326 ; outDir default /data/home/verify-batch
// For each template: loads, taps the cover-open control, screenshots the hero, checks couple +
// venue images render (after scrolling the venue image into view for lazy load), checks the
// countdown ticks over 5s, opens the RSVP control and confirms a form appears, checks hero
// pixels differ over 2s (motion). Writes a JSON summary.
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://localhost:4326';
const outDir = process.argv[3] || '/data/home/verify-batch';
const IDS = process.argv.slice(4);
if (!IDS.length) { console.log('usage: node template-verify.mjs [baseUrl] [outDir] id1 id2 ...'); process.exit(1); }
mkdirSync(outDir, { recursive: true });
const results = {};
const note = (k, v) => { results[k] = v; console.log(`${k}: ${JSON.stringify(v)}`); };

const browser = await chromium.launch();
for (const id of IDS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rec = { id };
  try {
    await page.goto(`${base}/invitations/${id}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2000);
    const tapped = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button, [role="button"], a')].filter((e) => {
        const r = e.getBoundingClientRect();
        const t = (e.textContent || '').toLowerCase();
        return r.top < 844 && r.bottom > 0 && r.width > 0 && /tap|open|enter|begin|start|reveal|lift|break|ring|punch/.test(t);
      });
      if (btns.length) { btns[0].click(); return btns[0].textContent.trim().slice(0, 60); }
      return null;
    });
    rec.coverTap = tapped;
    await page.waitForTimeout(3000);
    await page.screenshot({ path: join(outDir, `${id}-hero-390.png`) });
    // Couple image (in the Meet the couple section, if present). Scroll it into view first
    // (it is lazy-loaded below the fold, so naturalWidth is 0 until scrolled to).
    const coupleScrolled = await page.evaluate(() => {
      const img = document.querySelector('.round-couple img, [class*="couple"] img');
      if (!img) return false;
      img.scrollIntoView({ block: 'center' });
      return true;
    });
    await page.waitForTimeout(2000);
    rec.coupleImage = await page.evaluate(() => {
      const img = document.querySelector('.round-couple img, [class*="couple"] img');
      if (!img) return { present: false };
      const r = img.getBoundingClientRect();
      return { present: true, src: (img.getAttribute('src') || '').split('/').pop(), w: Math.round(r.width), h: Math.round(r.height), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0 };
    });
    rec.coupleScrolled = coupleScrolled;
    // Back to the top for the remaining checks.
    // Venue image: scroll it into view (lazy) then check.
    const venueScrolled = await page.evaluate(() => {
      const img = document.querySelector('.round-venue img, [class*="venue"] img');
      if (!img) return false;
      img.scrollIntoView({ block: 'center' });
      return true;
    });
    await page.waitForTimeout(2000);
    rec.venueImage = await page.evaluate(() => {
      const img = document.querySelector('.round-venue img, [class*="venue"] img');
      if (!img) return { present: false };
      const r = img.getBoundingClientRect();
      return { present: true, src: (img.getAttribute('src') || '').split('/').pop(), w: Math.round(r.width), h: Math.round(r.height), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0 };
    });
    rec.venueScrolled = venueScrolled;
    // Countdown ticks (read twice, 5s apart).
    const cd1 = await page.evaluate(() => ({
      days: [...document.querySelectorAll('[data-cd-days]')].map((e) => e.textContent.trim()),
      secs: [...document.querySelectorAll('[data-cd-secs]')].map((e) => e.textContent.trim()),
    }));
    await page.waitForTimeout(5000);
    const cd2 = await page.evaluate(() => ({
      days: [...document.querySelectorAll('[data-cd-days]')].map((e) => e.textContent.trim()),
      secs: [...document.querySelectorAll('[data-cd-secs]')].map((e) => e.textContent.trim()),
    }));
    rec.countdownT1 = cd1;
    rec.countdownT2 = cd2;
    rec.countdownTicks = cd1.secs.length > 0 && cd1.secs.some((s, i) => s !== '--' && cd2.secs[i] && s !== cd2.secs[i]) && cd2.days.every((d) => d !== '--');
    // RSVP: find an open control, tap it, confirm a form/panel appears.
    const rsvp = await page.evaluate(() => {
      const openBtn = [...document.querySelectorAll('[data-rsvp-open], [data-rsvp-envelope] summary, summary, button')].find((e) => {
        const t = (e.textContent || '').toLowerCase();
        return /rsvp|reply|open.*rsvp|envelope/.test(t) && e.getBoundingClientRect().width > 0;
      });
      return { openControlFound: !!openBtn, label: openBtn ? openBtn.textContent.trim().slice(0, 60) : null };
    });
    rec.rsvp = rsvp;
    if (rsvp.openControlFound) {
      await page.evaluate(() => {
        const openBtn = [...document.querySelectorAll('[data-rsvp-open], [data-rsvp-envelope] summary, summary, button')].find((e) => {
          const t = (e.textContent || '').toLowerCase();
          return /rsvp|reply|open.*rsvp|envelope/.test(t) && e.getBoundingClientRect().width > 0;
        });
        openBtn?.click();
      });
      await page.waitForTimeout(1000);
      rec.rsvpAfter = await page.evaluate(() => {
        const form = document.querySelector('form[data-rsvp]');
        const r = form?.getBoundingClientRect();
        return {
          formFound: !!form,
          formVisible: r ? r.width > 0 && r.height > 0 : false,
          formH: r ? Math.round(r.height) : 0,
          inputs: form ? [...form.querySelectorAll('input, select, textarea, button')].length : 0,
        };
      });
    }
    // Motion: hero viewport pixels differ over 2s.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const shot1 = await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 844 } });
    await page.waitForTimeout(2000);
    const shot2 = await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 844 } });
    rec.motionBytesDiffer = !shot1.equals(shot2);
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  note(id, rec);
  await page.close();
}
await browser.close();
writeFileSync(join(outDir, 'template-verify.json'), JSON.stringify(results, null, 2));
console.log('Wrote template-verify.json');
