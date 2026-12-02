import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const origin = 'http://127.0.0.1:4322';
const outDir = 'design/review/per-template-layouts';
await mkdir(outDir, { recursive: true });

// Phase 2 verification captures: homepage + the four-template spread at all
// widths, every template at 1440 for the distinctness contact sheet.
const spread = [
  { slug: 'emerald-arch', action: 'Open the arch' },
  { slug: 'mysuru-royal', action: 'Enter the courtyard' },
  { slug: 'petal-post', action: 'Unseal the letter' },
  { slug: 'little-moon', action: 'Lift the clouds' },
];
const all = [
  ...spread,
  { slug: 'temple-doors', action: 'Part the temple doors' },
  { slug: 'lotus-lights', action: 'Light the lamps' },
  { slug: 'mallige-morning', action: 'Part the jasmine' },
  { slug: 'marigold-courtyard', action: 'Lift the marigolds' },
  { slug: 'silk-and-kolam', action: 'Trace the kolam' },
  { slug: 'sealed-in-gold', action: 'Crack the gold seal' },
  { slug: 'peacock-hall-3d', action: 'Open the peacock card' },
  { slug: 'woodland-birthday', action: 'Turn the page' },
  { slug: 'nam-mane', action: 'Ring the doorbell' },
];

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
];

const browser = await chromium.launch();
const problems = [];

async function capture(page, errors, url, name, openAction) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  if (openAction) {
    if (page.viewportSize()?.width === 1440) {
      await page.screenshot({ path: `${outDir}/${name}-cover-1440.png` });
    }
    await page.getByRole('button', { name: openAction }).press('Enter');
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: `${outDir}/${name}.png` });
  if (errors.length) problems.push(`${name}: ${errors.join(' | ')}`);
  errors.length = 0;
}

for (const viewport of viewports) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  await capture(page, errors, origin + '/', `home-${viewport.width}`, null);
  const slugs = viewport.width === 1440 ? all : spread;
  for (const { slug, action } of slugs) {
    await capture(page, errors, `${origin}/invitations/${slug}/`, `${slug}-${viewport.width}`, action);
  }
  await context.close();
}
await browser.close();
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'No console/page errors on any capture.');
console.log('Screenshots in ' + outDir);
