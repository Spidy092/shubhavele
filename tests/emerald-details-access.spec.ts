import { expect, test } from '@playwright/test';

const url = '/invitations/emerald-arch/';
const detailsName = 'View event details';

test('Emerald Arch transfers focus when its animated cover closes and keeps the 320px details button visible', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      // Focus the real opener as soon as the module makes its cover available.
      const listener = new MutationObserver(() => {
        const cover = document.querySelector<HTMLElement>('[data-ea-cover]');
        const opener = cover?.querySelector<HTMLButtonElement>('[data-ea-cover-open]');
        if (!cover || !opener || cover.hidden || getComputedStyle(opener).visibility !== 'visible') return;
        opener.focus();
        Reflect.set(window, 'emeraldOpenerFocused', document.activeElement === opener);
        listener.disconnect();
      });
      listener.observe(document, { subtree: true, childList: true, attributes: true });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'emeraldOpenerFocused'))).toBe(true);
    await expect(page.locator('[data-ea-cover]')).toBeHidden();
    const title = page.getByRole('heading', { level: 1, name: 'Aarav Nair & Diya Shetty' });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    const details = page.getByRole('button', { name: detailsName, exact: true });
    await expect(details).toHaveAttribute('aria-controls', 'details');
    await expect(details).toBeInViewport({ ratio: 1 });
    expect((await details.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await details.press('Enter');
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await expect(page.getByRole('link', { name: 'Get directions' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Emerald Arch guests can tap for details even with reduced motion', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
    await expect(page.locator('[data-ea-cover]')).toBeHidden();
    const details = page.getByRole('button', { name: detailsName, exact: true });
    await expect(details).toBeInViewport({ ratio: 1 });
    await details.tap();
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Emerald Arch guests can reach schedule and directions through a native link without JS', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(url);
    const details = page.getByRole('link', { name: detailsName, exact: true });
    await expect(details).toBeInViewport({ ratio: 1 });
    await details.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#details-title$/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await context.close();
  }
});
