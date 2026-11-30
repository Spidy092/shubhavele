import process from 'node:process';
import { expect, test } from '@playwright/test';

const paths = {
  home: '/',
  'mysuru-royal': '/invitations/mysuru-royal/',
  'woodland-birthday': '/invitations/woodland-birthday/',
  'nam-mane': '/invitations/nam-mane/',
  'little-moon': '/invitations/little-moon/',
};

test.skip(process.env.VISUAL !== '1', 'Baseline is opt-in and uses pinned Chromium on Linux.');

for (const [name, path] of Object.entries(paths)) {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    test(`${name} first view at ${width}px`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium' || process.platform !== 'linux', 'Uses Linux Chromium baselines.');
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator(name === 'home' ? '[data-filter=all]' : '[data-open]')).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect(page).toHaveScreenshot(`${name}-${width}.png`, {
        animations: 'disabled',
        mask: [page.locator('[data-countdown]')],
        maxDiffPixelRatio: 0.005,
      });
    });
  }
}
