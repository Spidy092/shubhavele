// hero-section-probe.mjs — measure ONLY the hero <section> (not the whole viewport) for given templates.
// Usage: node hero-section-probe.mjs [baseUrl] [outFile] [id1 id2 ...]
//   baseUrl default http://localhost:4326 ; outFile default /data/home/hero-section.json
// Finds the hero section (section containing #invite-title), measures its text: words, blocks,
// widest name line, text-block height (as % of 844px viewport), and flags for countdown / date+venue /
// CTA / photo INSIDE the hero section. Also records the hero section height.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4326';
const out = process.argv[3] || '/data/home/hero-section.json';
const IDS = process.argv.slice(4);
if (!IDS.length) { console.log('usage: node hero-section-probe.mjs [baseUrl] [outFile] id1 id2 ...'); process.exit(1); }

const browser = await chromium.launch();
const results = [];
for (const id of IDS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rec = { id, url: `${base}/invitations/${id}/` };
  try {
    await page.goto(rec.url, { waitUntil: 'networkidle', timeout: 30000 });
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
    const m = await page.evaluate(() => {
      const vh = 844, vw = 390;
      // Hero section: the <section> that contains #invite-title.
      const title = document.querySelector('#invite-title');
      if (!title) return { error: 'no #invite-title' };
      let hero = title.closest('section');
      if (!hero) hero = title.parentElement;
      const hr = hero.getBoundingClientRect();
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
      };
      // Leaf text elements INSIDE the hero section.
      const leaves = [...hero.querySelectorAll('*')].filter((e) =>
        vis(e) && (e.textContent || '').trim().length > 0 && e.children.length === 0);
      const words = leaves.reduce((n, e) => n + e.textContent.trim().split(/\s+/).filter(Boolean).length, 0);
      const blocks = new Set(leaves.map((e) => {
        let p = e.parentElement;
        while (p && p !== hero && !/^(SECTION|DIV|HEADER|MAIN|ARTICLE|FIGURE)$/.test(p.tagName)) p = p.parentElement;
        return p ? (p.className || p.tagName) + '|' + Math.round(p.getBoundingClientRect().top) : 'hero';
      })).size;
      let nameEl = null, nameW = 0, nameFs = 0;
      for (const e of leaves) {
        const r = e.getBoundingClientRect();
        const fs = parseFloat(getComputedStyle(e).fontSize);
        if (fs >= nameFs && r.width > nameW) { nameEl = e; nameW = r.width; nameFs = fs; }
      }
      let top = Infinity, bottom = -Infinity;
      for (const e of leaves) { const r = e.getBoundingClientRect(); top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); }
      const textH = Number.isFinite(top) ? Math.max(0, bottom - Math.max(0, top)) : 0;
      const allText = leaves.map((e) => e.textContent.trim()).join(' | ');
      const heroHtml = hero.outerHTML;
      const hasCountdown = !!hero.querySelector('[class*="countdown" i], [id*="countdown" i], [data-cd-days]') ||
        /countdown/i.test(allText);
      const hasCTA = [...hero.querySelectorAll('button, a')].filter(vis).some((e) => {
        const t = (e.textContent || '').trim().toLowerCase();
        return /view event|replay|details|rsvp|celebrat|scroll|explore|calendar/.test(t) && !/music|play|pause|share/.test(t);
      });
      const hasPhoto = [...hero.querySelectorAll('img')].some((e) => vis(e));
      const musicError = /could not play/i.test(allText);
      const dateVenue = /20\d\d|january|february|march|april|may|june|july|august|september|october|november|december/i.test(allText);
      const heroH = Math.round(hr.height);
      const heroTop = Math.round(hr.top);
      return {
        words, blocks,
        nameWidthPct: nameW ? +(100 * nameW / vw).toFixed(1) : 0,
        nameFontPx: nameFs,
        nameText: nameEl ? nameEl.textContent.trim().slice(0, 60) : null,
        textBlockHPct: +(100 * textH / vh).toFixed(1),
        hasCountdown, hasCTA, hasPhoto, musicError, dateVenue,
        heroHeightPx: heroH, heroTopPx: heroTop,
        heroText: allText.slice(0, 400),
      };
    });
    Object.assign(rec, m);
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  results.push(rec);
  console.log(`${rec.ok ? 'OK ' : 'ERR'} ${id.padEnd(22)} words=${rec.words ?? '-'} blocks=${rec.blocks ?? '-'} nameW=${rec.nameWidthPct ?? '-'}% textH=${rec.textBlockHPct ?? '-'}% heroH=${rec.heroHeightPx ?? '-'}px cd=${rec.hasCountdown} cta=${rec.hasCTA} photo=${rec.hasPhoto} musErr=${rec.musicError} dateVen=${rec.dateVenue}`);
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${out} (${results.length} templates)`);
