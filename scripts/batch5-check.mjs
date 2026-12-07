// batch5-check.mjs — targeted Batch 5 verification: specific image files render + RSVP reveals a form.
// Usage: node batch5-check.mjs [baseUrl] [outFile]
// Checks per template (woodland-birthday, nam-mane, little-moon):
//   - the couple image file (child/couple) and venue image file (party/ritual/garden) render
//     (scroll into view for lazy load, then naturalWidth > 0 and loaded).
//   - clicking the RSVP control reveals a visible <form> (any form, not only form[data-rsvp])
//     and counts its inputs.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4326';
const out = process.argv[3] || '/data/home/batch5-check.json';
const SPECS = [
  { id: 'woodland-birthday', couple: 'woodland-birthday-child.webp', venue: 'woodland-birthday-party.webp' },
  { id: 'nam-mane', couple: 'nam-mane-couple.webp', venue: 'nam-mane-ritual.webp' },
  { id: 'little-moon', couple: 'little-moon-couple.webp', venue: 'little-moon-garden.webp' },
];

const browser = await chromium.launch();
const results = [];
for (const spec of SPECS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rec = { id: spec.id };
  try {
    await page.goto(`${base}/invitations/${spec.id}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2000);
    // Tap the cover-open control if there is one (woodland may not have one).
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
    await page.waitForTimeout(2500);
    // Images: find the <img> whose src contains the given filename, scroll into view, check load.
    for (const key of ['couple', 'venue']) {
      const file = spec[key];
      const info = await page.evaluate((f) => {
        const img = [...document.querySelectorAll('img')].find((i) => (i.getAttribute('src') || '').includes(f));
        if (!img) return { found: false, file: f };
        img.scrollIntoView({ block: 'center' });
        return { found: true, file: f, src: (img.getAttribute('src') || '').split('/').pop() };
      }, file);
      await page.waitForTimeout(2000);
      const loaded = await page.evaluate((f) => {
        const img = [...document.querySelectorAll('img')].find((i) => (i.getAttribute('src') || '').includes(f));
        if (!img) return { found: false };
        const r = img.getBoundingClientRect();
        return { found: true, w: Math.round(r.width), h: Math.round(r.height), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0, alt: (img.getAttribute('alt') || '').slice(0, 60) };
      }, file);
      rec[key + 'Image'] = { ...info, ...loaded };
    }
    // RSVP: find the RSVP control (summary or button containing "RSVP"), click it, count visible forms.
    const rsvp = await page.evaluate(() => {
      const ctrl = [...document.querySelectorAll('summary, button, [role="button"]')].find((e) => {
        const t = (e.textContent || '').trim();
        return /^rsvp/i.test(t) && e.getBoundingClientRect().width > 0;
      });
      return { openControlFound: !!ctrl, label: ctrl ? ctrl.textContent.trim().slice(0, 60) : null };
    });
    rec.rsvp = rsvp;
    if (rsvp.openControlFound) {
      await page.evaluate(() => {
        const ctrl = [...document.querySelectorAll('summary, button, [role="button"]')].find((e) => {
          const t = (e.textContent || '').trim();
          return /^rsvp/i.test(t) && e.getBoundingClientRect().width > 0;
        });
        ctrl?.click();
      });
      await page.waitForTimeout(1200);
      rec.rsvpAfter = await page.evaluate(() => {
        const forms = [...document.querySelectorAll('form')].map((f) => {
          const r = f.getBoundingClientRect();
          const cs = getComputedStyle(f);
          const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
          return { visible, h: Math.round(r.height), inputs: [...f.querySelectorAll('input, select, textarea, button')].length, hasDataRsvp: f.hasAttribute('data-rsvp') };
        });
        const visibleForms = forms.filter((f) => f.visible);
        return { totalForms: forms.length, visibleForms: visibleForms.length, visibleFormInputs: visibleForms.reduce((n, f) => n + f.inputs, 0), visibleFormHeights: visibleForms.map((f) => f.h), anyDataRsvp: forms.some((f) => f.hasDataRsvp) };
      });
    }
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  results.push(rec);
  console.log(`${rec.ok ? 'OK ' : 'ERR'} ${rec.id.padEnd(18)} couple=${JSON.stringify(rec.coupleImage)} venue=${JSON.stringify(rec.venueImage)} rsvp=${JSON.stringify(rec.rsvpAfter)}`);
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${out}`);
