import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = 'design/review';
const audit = process.argv[2] === 'current';
const supplement = process.argv[2] === 'supplement';
const folder = root + (audit ? '/current' : '/references');
const origin = process.env.SHUBHAVELE_PREVIEW_URL || 'http://127.0.0.1:4321';
const local = [
  ['home', '/'], ['mysuru-royal', '/invitations/mysuru-royal/'],
  ['woodland-birthday', '/invitations/woodland-birthday/'],
  ['nam-mane', '/invitations/nam-mane/'], ['little-moon', '/invitations/little-moon/'],
];
const references = [
  ['bella-figura', 'https://www.bellafigura.com/'],
  ['smythson', 'https://www.smythson.com/'],
  ['papier', 'https://www.papier.com/'],
  ['crane', 'https://www.crane.com/'],
  ['moglea', 'https://moglea.com/'],
  ['the-lane', 'https://thelane.com/'],
  ['together-journal', 'https://togetherjournal.com/'],
  ['kinfolk', 'https://www.kinfolk.com/'],
  ['frama', 'https://framacph.com/'],
  ['over-the-moon', 'https://overthemoon.com/'],
  ['jose-villa', 'https://josevilla.com/'],
  ['kt-merry', 'https://ktmerry.com/'],
  ['norman-and-blake', 'https://normanandblake.com/'],
  ['john-dolan', 'https://johndolan.com/'],
  ['lauraken-kendall', 'https://lauraken.com/'],
  ['aesop', 'https://www.aesop.com/'],
  ['aman', 'https://www.aman.com/'],
  ['goshka', 'https://goshka-macuga.com/'],
  ['the-boat', 'https://www.sbs.com.au/theboat/'],
  ['bruno-simon', 'https://bruno-simon.com/'],
  ['vanja', 'https://www.vanja-kruta.com/'],
  ['resn', 'https://resn.com/'],
  ['palais-de-tokyo', 'https://palaisdetokyo.com/en/'],
  ['from-form', 'https://fromform.nl/'],
  ['field-io', 'https://www.field.io/'],
];
const extraReferences = [
  ['nicobar', 'https://www.nicobar.com/'],
  ['raw-mango', 'https://rawmango.com/'],
  ['good-earth', 'https://www.goodearth.in/'],
  ['deep-sea', 'https://neal.fun/deep-sea/'],
  ['fer-juaristi', 'https://ferjuaristi.com/'],
  ['joseph-radhik', 'https://josephradhik.com/'],
  ['the-boat-story', 'https://www.sbs.com.au/theboat/'],
  ['bruno-simon-scene', 'https://bruno-simon.com/'],
];
await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
const results = [];

async function capture(name, source, viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(source, { timeout: 18000, waitUntil: 'domcontentloaded' });
    if (!response || response.status() >= 400) throw new Error('HTTP ' + response?.status());
    await page.evaluate(async () => {
      await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 2500))]);
      await Promise.race([
        Promise.allSettled([...document.images].slice(0, 14).map(image => image.decode())),
        new Promise(resolve => setTimeout(resolve, 2200)),
      ]);
    });
    if (audit) {
      await page.locator(name === 'home' ? '[data-filter=all]' : '[data-open]').waitFor();
      await page.evaluate(() => {
        for (const image of document.images) image.loading = 'eager';
      });
      await page.evaluate(() => Promise.allSettled([...document.images].map(image => image.decode())));
    }
    if (supplement) await page.waitForTimeout(4200);
    const file = name + (audit ? '-' + viewport.width : '') + '.jpg';
    await page.screenshot({ path: folder + '/' + file, fullPage: audit, animations: 'disabled', quality: 85, timeout: 12000 });
    return { name, date: '2026-11-30', source, url: page.url(), title: await page.title(), viewport, file, errors };
  } catch (error) {
    return { name, date: '2026-11-30', source, viewport, error: String(error).split('\n')[0] };
  } finally {
    await context.close();
  }
}

const jobs = audit
  ? local.flatMap(([name, path]) => [{ width: 1440, height: 900 }, { width: 390, height: 844 }].map(viewport => [name, origin + path, viewport]))
  : (supplement ? extraReferences : references).map(([name, url]) => [name, url, { width: 1440, height: 960 }]);
for (let index = 0; index < jobs.length; index += 4) {
  results.push(...await Promise.all(jobs.slice(index, index + 4).map(args => capture(...args))));
}
await browser.close();
const indexFile = folder + '/captures.json';
const prior = supplement ? JSON.parse(await readFile(indexFile, 'utf8')) : [];
await writeFile(indexFile, JSON.stringify([...prior, ...results], null, 2) + '\n');
for (const result of results) console.log(result.name, result.title || '', result.file || result.error);
