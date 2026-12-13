import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const before = process.argv.includes('--before');
const dir = fileURLToPath(new URL(before ? './before/' : './renders/', import.meta.url));
await mkdir(dir, { recursive: true });
const url = (process.env.ORIGIN || 'http://127.0.0.1:4322') + '/invitations/bengaluru-in-bloom/';
const browser = await chromium.launch({channel:'chrome', args:['--remote-debugging-port=9265']});
const widths = process.argv.slice(2).map(Number).filter(Boolean);
try {
  for (const [width,height] of [[320,568],[360,780],[390,844],[768,1024],[1440,900],[1920,963]]) {
    if (widths.length && !widths.includes(width)) continue;
    const page = await browser.newPage({viewport:{width,height}});
    page.on('pageerror', error => console.error(error));
    page.on('requestfailed', req => console.error(req.url(), req.failure()?.errorText));
    const response = await page.goto(url);
    if (!response?.ok()) throw new Error('Failed to load the invitation');
    await page.evaluate(async () => {
      await document.fonts.ready;
      const images = [...document.images];
      for (const img of images) img.loading = 'eager';
      await new Promise(resolve => requestAnimationFrame(resolve));
      await Promise.all(images.map(async img => {
        try { await img.decode(); }
        catch { throw new Error('Could not decode ' + (img.currentSrc || img.src)); }
      }));
    });
    const travel = await page.locator('.bloom-cover').evaluate(el => el.offsetHeight);
    async function frame(label, y, delay = 475) {
      await page.evaluate(top => window.scrollTo({top, behavior:'instant'}), y);
      await page.waitForTimeout(delay);
      await page.screenshot({path: dir + label + '-' + width + '.jpg',quality:86});
    }
    await frame('cover',0,850);
    if (before) {
      await frame('cut',height * .82);
    } else {
      if ([320,390,1440,1920].includes(width)) {
        await frame('unseal', travel * .18);
        await frame('swing', travel * .37);
      }
      await frame('arch', travel * .59);
      if ([320,390,1440,1920].includes(width)) await frame('letter', travel * .805);
      await frame('dawn', travel);
      for (const [label,selector,offset] of [
        ['story','.bloom-postcard', -height * .13],
        ['programme','#programme',0],
        ['events','#function-breakfast',-height * .08],
        ['closing','.bloom-finale',0],
      ]) {
        const y = await page.locator(selector).evaluate(el => window.scrollY + el.getBoundingClientRect().top);
        await frame(label, y + offset, 900);
      }
      if (process.env.IMPECCABLE_HOME && [390,1440].includes(width)) {
        const scan = spawnSync('.agents/skills/impeccable/scripts/impeccable',
          ['detect','--no-config','--json','--cdp','9265','--target',url], {encoding:'utf8'});
        if (![0,2].includes(scan.status)) throw new Error(scan.stderr);
        await writeFile(dir + 'audit-' + width + '.json', scan.stdout);
      }
    }
    console.log(width,await page.evaluate(() => document.documentElement.scrollWidth));
    await page.close();
  }
} finally {await browser.close()}
