// batch2-verify.mjs — Batch 2 verification for silk-and-kolam, mysuru-royal, naadu, petal-post at 390px.
// Usage: node batch2-verify.mjs [baseUrl] [outDir]
//   baseUrl default http://localhost:4326 ; outDir default /data/home/verify-batch2
// Checks per template: couple + venue images render (bbox > 0, naturalWidth > 0), countdown ticks,
// RSVP opens, motion (hero pixels differ over 2s), screenshots. Plus silk-and-kolam cold load x3
// in fresh browser contexts (cover + hero visible + countdown populated, no reload).
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://localhost:4326';
const outDir = process.argv[3] || '/data/home/verify-batch2';
mkdirSync(outDir, { recursive: true });
const IDS = ['silk-and-kolam', 'mysuru-royal', 'naadu', 'petal-post'];
const results = {};
const note = (k, v) => { results[k] = v; console.log(`${k}: ${JSON.stringify(v)}`); };

const browser = await chromium.launch();

// ---- 1. Silk & Kolam cold load x3 (fresh context each time, no cache) ----
const cold = [];
for (let i = 1; i <= 3; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const rec = { attempt: i };
  try {
    await page.goto(`${base}/invitations/silk-and-kolam/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    rec.at2s = await page.evaluate(() => {
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && r.top < 844 && r.bottom > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
      };
      const cover = document.querySelector('#opening-scene, [data-scene], dialog, [role="dialog"]');
      const coverVisible = cover ? vis(cover) : false;
      const heroTitle = document.querySelector('#invite-title');
      const heroVisible = heroTitle ? vis(heroTitle) : false;
      const heroText = heroTitle ? heroTitle.textContent.trim() : null;
      const cd = [...document.querySelectorAll('[data-cd-days]')].map((e) => e.textContent.trim());
      const anyText = [...document.querySelectorAll('body *')].filter((e) => vis(e) && (e.textContent || '').trim().length > 0 && e.children.length === 0).length;
      return { coverVisible, heroVisible, heroText, countdownDays: cd, visibleLeafCount: anyText };
    });
    // Tap the cover open control if present, then wait and re-check.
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
    rec.afterTap = await page.evaluate(() => {
      const heroTitle = document.querySelector('#invite-title');
      const vis = (e) => {
        if (!e) return false;
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && r.top < 844 && r.bottom > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
      };
      const cd = [...document.querySelectorAll('[data-cd-days]')].map((e) => e.textContent.trim());
      const cdSecs = [...document.querySelectorAll('[data-cd-secs]')].map((e) => e.textContent.trim());
      return { heroVisible: vis(heroTitle), countdownDays: cd, countdownSecs: cdSecs };
    });
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  cold.push(rec);
  console.log(`cold-${i}: ${JSON.stringify(rec)}`);
  await ctx.close();
}
note('silkColdLoad', cold);

// ---- 2. Per-template checks (images, countdown, RSVP, motion, screenshots) ----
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
    // Images: couple + venue render?
    rec.images = await page.evaluate(() => {
      const check = (sel) => {
        const img = document.querySelector(sel);
        if (!img) return { found: false };
        const r = img.getBoundingClientRect();
        return { found: true, src: (img.getAttribute('src') || '').split('/').pop(), w: Math.round(r.width), h: Math.round(r.height), naturalW: img.naturalWidth || 0, loaded: img.complete && (img.naturalWidth || 0) > 0, alt: (img.getAttribute('alt') || '').slice(0, 60) };
      };
      return {
        couple: check('.round-couple img, [class*="couple"] img'),
        venue: check('.round-venue img, [class*="venue"] img'),
      };
    });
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
    rec.countdownTicks = cd1.secs.some((s, i) => s !== '--' && cd2.secs[i] && s !== cd2.secs[i]) && cd2.days.every((d) => d !== '--');
    // Couple section screenshot.
    await page.evaluate(() => document.querySelector('.round-couple')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(outDir, `${id}-couple-390.png`) });
    // RSVP: find an RSVP open control, tap it, confirm a form/panel appears.
    const rsvp = await page.evaluate(() => {
      const openBtn = [...document.querySelectorAll('[data-rsvp-open], [data-rsvp-envelope] summary, button')].find((e) => {
        const t = (e.textContent || '').toLowerCase();
        return /rsvp|reply|open.*rsvp|envelope/.test(t) && e.getBoundingClientRect().width > 0;
      });
      return { openControlFound: !!openBtn, label: openBtn ? openBtn.textContent.trim().slice(0, 50) : null };
    });
    rec.rsvp = rsvp;
    if (rsvp.openControlFound) {
      await page.evaluate(() => {
        const openBtn = [...document.querySelectorAll('[data-rsvp-open], [data-rsvp-envelope] summary, button')].find((e) => {
          const t = (e.textContent || '').toLowerCase();
          return /rsvp|reply|open.*rsvp|envelope/.test(t) && e.getBoundingClientRect().width > 0;
        });
        openBtn?.click();
      });
      await page.waitForTimeout(1000);
      rec.rsvpAfter = await page.evaluate(() => {
        const form = document.querySelector('form[data-rsvp]');
        const panel = document.querySelector('[data-rsvp-panel]');
        const r = form?.getBoundingClientRect();
        const pr = panel?.getBoundingClientRect();
        return {
          formFound: !!form,
          formVisible: r ? r.width > 0 && r.height > 0 : false,
          formH: r ? Math.round(r.height) : 0,
          panelVisible: pr ? pr.width > 0 && pr.height > 0 : false,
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
writeFileSync(join(outDir, 'batch2-verify.json'), JSON.stringify(results, null, 2));
console.log('Wrote batch2-verify.json');
