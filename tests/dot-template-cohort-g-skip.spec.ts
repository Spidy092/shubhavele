import { test, expect } from '@playwright/test';

// Real public demo route: preserve shared Base skip behavior without fetching audio.
// Two local viewports per mode; no external requests or paid/runtime authority.
for (const javaScriptEnabled of [false, true]) {
  test.describe(`Cinematic Night Base skip (JS ${javaScriptEnabled ? 'on' : 'off'})`, () => {
    test.use({ javaScriptEnabled, reducedMotion: 'reduce' });
    for (const width of [320, 1440]) {
      test(`first keyboard skip reaches the main landmark at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.route('**/*', route => {
          const url = new URL(route.request().url());
          return route.request().resourceType() === 'media' ||
            /\.(mp3|wav|ogg|m4a|mp4|webm)$/i.test(url.pathname) ||
            !['localhost', '127.0.0.1'].includes(url.hostname)
            ? route.abort() : route.continue();
        });
        await page.goto('/invitations/cinematic-night/');
        await page.keyboard.press('Tab');
        await expect(page.locator('a.skip[href="#main"]')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('main#main')).toBeFocused();
        await expect(page.locator('main#main')).toHaveAttribute('tabindex', '-1');
        await expect(page.locator('main#main h1')).toContainText('Shaurya Bedi');
        await expect(page.locator('main#main [data-event-date]')).toContainText('18 April 2027');
        await expect(page.locator('main#main [data-event-venue]')).toContainText('The Premiere Lawns');
      });
    }
  });
}
