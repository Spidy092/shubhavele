import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('./renders/', import.meta.url));
await mkdir(directory, { recursive: true });
const url = 'http://127.0.0.1:4322/invitations/bengaluru-in-bloom/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--remote-debugging-port=9265'] });
const sizes = [[320,568], [360,780], [390,844], [768,1024], [1440,900], [1920,963]];
const widths = process.argv.slice(2).map(Number);

try {
  for (const [width,height] of sizes) {
    if (widths.length && !widths.includes(width)) continue;
    const page = await browser.newPage({ viewport: { width, height } });
    const response = await page.goto(url);
    if (!response?.ok()) throw new Error('Invitation failed to load');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => { img.loading = 'eager'; return img.decode(); }));
    });
    const sections = [
      ['cover', '#garden', 0], ['letter', '#details', 0], ['path', '.bloom-story', -height * .39],
      ['story', '.bloom-postcard', -Math.min(136, height * .19)],
      ['programme', '#programme', 0], ['events', '#function-breakfast', -20], ['farewell', '.bloom-finale', 0],
    ];
    for (const [name, selector, offset] of sections) {
      const section = page.locator(selector);
      if (!(await section.count())) continue;
      await section.evaluate((el, offset) => {
        window.scrollTo({top: window.scrollY + el.getBoundingClientRect().top + offset, behavior:'instant'});
      }, offset);
      await page.waitForTimeout(840);
      await page.screenshot({ path: `${directory}${name}-${width}.jpg`, quality: 85 });
    }
    if (process.env.IMPECCABLE_HOME && [390,1440].includes(width)) {
      const scan = spawnSync('.agents/skills/impeccable/scripts/impeccable',
        ['detect', '--no-config', '--json', '--cdp', '9265', '--target', url], { encoding: 'utf8' });
      if (![0,2].includes(scan.status)) throw new Error(scan.stderr);
      await writeFile(`${directory}audit-${width}.json`, scan.stdout);
    }
    console.log(width, await page.evaluate(() => document.documentElement.scrollWidth));
    await page.close();
  }
} finally {
  await browser.close();
}
