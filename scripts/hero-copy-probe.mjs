// hero-copy-probe.mjs — measure ONLY the visible hero COPY (kicker/eyebrow + names + subtitle),
// excluding the opening scene (figure) and all buttons/controls. This is what the guest reads.
// Usage: node hero-copy-probe.mjs [baseUrl] [outFile] [id1 id2 ...]
// Reports: copyWords, copyBlocks, nameWidthPct (from #invite-title box), copyTextHPct (span of
// kicker -> subtitle as % of 844px), and whether any countdown/date/venue/CTA is in the COPY.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4326';
const out = process.argv[3] || '/data/home/hero-copy.json';
const IDS = process.argv.slice(4);
if (!IDS.length) { console.log('usage: node hero-copy-probe.mjs [baseUrl] [outFile] id1 id2 ...'); process.exit(1); }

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
    // The cover-open control may be a "Skip opening" link that scrolls the page down.
    // Scroll back to the top so the hero copy is in the viewport before measuring.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const vh = 844, vw = 390;
      const title = document.querySelector('#invite-title');
      if (!title) return { error: 'no #invite-title' };
      let hero = title.closest('section');
      if (!hero) hero = title.parentElement;
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
      };
      // Hero COPY = leaf text elements inside the hero section that are NOT inside a <figure>
      // (the opening scene) and NOT inside a <button>/<a> (controls) and NOT inside <details>
      // (the Save the Date reveal is a separate section anyway). This is the kicker + h1 + subtitle.
      const inScene = (e) => !!e.closest('figure');
      const inControl = (e) => !!e.closest('button, a, summary');
      const leaves = [...hero.querySelectorAll('*')].filter((e) =>
        vis(e) && (e.textContent || '').trim().length > 0 && e.children.length === 0 &&
        !inScene(e) && !inControl(e));
      const words = leaves.reduce((n, e) => n + e.textContent.trim().split(/\s+/).filter(Boolean).length, 0);
      const blocks = new Set(leaves.map((e) => {
        let p = e.parentElement;
        while (p && p !== hero && !/^(SECTION|DIV|HEADER|MAIN|ARTICLE)$/.test(p.tagName)) p = p.parentElement;
        return p ? (p.className || p.tagName) + '|' + Math.round(p.getBoundingClientRect().top) : 'hero';
      })).size;
      // Name width: the h1 element's own box width.
      const tr = title.getBoundingClientRect();
      const nameW = tr.width;
      let top = Infinity, bottom = -Infinity;
      for (const e of leaves) { const r = e.getBoundingClientRect(); top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); }
      const textH = Number.isFinite(top) ? Math.max(0, bottom - Math.max(0, top)) : 0;
      const allText = leaves.map((e) => e.textContent.trim()).join(' | ');
      const heroH = Math.round(hero.getBoundingClientRect().height);
      return {
        copyWords: words,
        copyBlocks: blocks,
        nameWidthPct: +(100 * nameW / vw).toFixed(1),
        nameBoxW: Math.round(nameW),
        copyTextHPct: +(100 * textH / vh).toFixed(1),
        heroHeightPx: heroH,
        hasCountdownInCopy: /countdown/i.test(allText),
        hasDateVenueInCopy: /20\d\d|january|february|march|april|may|june|july|august|september|october|november|december/i.test(allText),
        copyText: allText.slice(0, 300),
      };
    });
    Object.assign(rec, m);
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  results.push(rec);
  console.log(`${rec.ok ? 'OK ' : 'ERR'} ${id.padEnd(18)} copyWords=${rec.copyWords ?? '-'} copyBlocks=${rec.copyBlocks ?? '-'} nameW=${rec.nameWidthPct ?? '-'}% copyTextH=${rec.copyTextHPct ?? '-'}% heroH=${rec.heroHeightPx ?? '-'}px dateVen=${rec.hasDateVenueInCopy}`);
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${out} (${results.length} templates)`);
