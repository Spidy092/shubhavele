import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const origin = 'http://127.0.0.1:4322';
const outDir = 'design/review/per-template-layouts';
await mkdir(outDir, { recursive: true });

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
];

const browser = await chromium.launch();
const problems = [];

for (const viewport of viewports) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  // Homepage (no cover to open)
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/home-${viewport.width}.png` });
  if (errors.length) problems.push(`home@${viewport.width}: ${errors.join(' | ')}`);
  errors.length = 0;

  for (const slug of ['emerald-arch', 'temple-doors']) {
    await page.goto(`${origin}/invitations/${slug}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    // Cover state (desktop only, for the record)
    if (viewport.width === 1440) {
      await page.screenshot({ path: `${outDir}/${slug}-cover-1440.png` });
    }
    // Open the cover, then capture the invitation itself.
    await page.getByRole('button', { name: 'Open the Invitation' }).click();
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${outDir}/${slug}-${viewport.width}.png` });
    if (errors.length) problems.push(`${slug}@${viewport.width}: ${errors.join(' | ')}`);
    errors.length = 0;
  }
  await context.close();
}
await browser.close();
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'No console/page errors on any capture.');
console.log('Screenshots in ' + outDir);
