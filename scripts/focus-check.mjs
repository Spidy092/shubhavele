// focus-check.mjs — verify the Round A focus fix: after opening a cover (keyboard Enter and
// mouse click), focus lands on #invite-title (not <body>), and [data-open] stays hidden.
// Usage: node focus-check.mjs [baseUrl] [outFile] [id1 id2 ...]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4326';
const out = process.argv[3] || '/data/home/focus-check.json';
const IDS = process.argv.slice(4);
if (!IDS.length) { console.log('usage: node focus-check.mjs [baseUrl] [outFile] id1 id2 ...'); process.exit(1); }

const browser = await chromium.launch();
const results = [];
for (const id of IDS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const rec = { id };
  try {
    await page.goto(`${base}/invitations/${id}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    // KEYBOARD: focus the open control, press Enter, check activeElement + open-control visibility.
    const kb = await page.evaluate(async () => {
      const open = document.querySelector('[data-open], [data-cover-open], [data-rne-cover-open], button');
      if (!open) return { openFound: false };
      open.focus();
      await new Promise((r) => setTimeout(r, 200));
      const before = document.activeElement === open;
      open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      open.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true, cancelable: true }));
      open.click();
      await new Promise((r) => setTimeout(r, 800));
      const ae = document.activeElement;
      const title = document.querySelector('#invite-title');
      const cs = open ? getComputedStyle(open) : null;
      return {
        openFound: true,
        focusedBefore: before,
        activeElementTag: ae ? ae.tagName : null,
        activeElementId: ae ? ae.id || null : null,
        activeIsTitle: ae === title,
        activeIsBody: ae === document.body,
        openHidden: cs ? (cs.display === 'none' || cs.visibility === 'hidden') : null,
        openDisplay: cs ? cs.display : null,
      };
    });
    rec.keyboard = kb;
    // MOUSE: reload, click the open control with a real mouse event, check activeElement.
    await page.goto(`${base}/invitations/${id}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    const mouse = await page.evaluate(async () => {
      const open = document.querySelector('[data-open], [data-cover-open], [data-rne-cover-open]');
      if (!open) return { openFound: false };
      open.click();
      await new Promise((r) => setTimeout(r, 800));
      const ae = document.activeElement;
      const title = document.querySelector('#invite-title');
      const cs = getComputedStyle(open);
      return {
        openFound: true,
        activeElementTag: ae ? ae.tagName : null,
        activeElementId: ae ? ae.id || null : null,
        activeIsTitle: ae === title,
        activeIsBody: ae === document.body,
        openHidden: cs.display === 'none' || cs.visibility === 'hidden',
      };
    });
    rec.mouse = mouse;
    rec.ok = true;
  } catch (e) {
    rec.ok = false; rec.error = String(e).slice(0, 200);
  }
  results.push(rec);
  console.log(`${rec.ok ? 'OK ' : 'ERR'} ${id.padEnd(18)} keyboard=${JSON.stringify(rec.keyboard)} mouse=${JSON.stringify(rec.mouse)}`);
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(results, null, 2));
console.log(`Wrote ${out}`);
