import { test, expect } from '@playwright/test';

const routes = [
  'chandni-mahal-3d', 'classic-ivory', 'emerald-arch', 'kalyanam',
  'naadu', 'rajdwar', 'royal-nikah-emerald',
];

test('long names fit the opening on 320, 360 and 390px screens', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  for (const width of [320, 360, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 820 }, reducedMotion: 'reduce' });
    try {
      for (const id of routes) {
        const response = await page.goto(new URL(`/invitations/${id}/`, baseURL).href);
        expect(response?.ok(), id).toBeTruthy();
        await page.evaluate(() => document.fonts.ready);
        const title = page.locator('h1[data-event-title]');
        await expect(title, id).toBeVisible();
        const dimensions = await title.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          vw: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(dimensions.height, `${id} at ${width}px`).toBeLessThan(125);
        expect(dimensions.scrollWidth, `${id} at ${width}px`).toBeLessThanOrEqual(dimensions.vw);
      }
    } finally { await page.close(); }
  }
});
