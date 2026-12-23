import { expect, test, type Page } from '@playwright/test';

const url = '/invitations/little-moon/';
const directName = 'Go to event details';

async function holdOpeningTimer(page: Page) {
  await page.clock.install({ time: new Date('2026-12-22T14:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-22T14:00:00.500Z'));
}

test('Little Moon hands focused opening off to permanent details at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await holdOpeningTimer(page);
  await page.goto(url);
  const scene = page.locator('[data-scene]');
  const opener = page.locator('[data-open]');
  const direct = page.getByRole('link', { name: directName });
  await expect(scene).toHaveClass(/opening/);
  await opener.focus();
  await expect(opener).toBeFocused();
  await page.clock.fastForward(3600);
  await expect(scene).toHaveClass(/opened/);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  await expect(direct).toBeFocused();
  await expect(direct).toBeInViewport({ ratio: 1 });
  expect((await direct.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(opener).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('#details-title')).toBeInViewport();
});

test('Little Moon allows a silent touch skip before the cloud reveal at 390px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await context.addInitScript(() => {
      document.addEventListener('play', () => { document.documentElement.dataset.unexpectedPlay = 'true'; }, true);
    });
    const page = await context.newPage();
    await holdOpeningTimer(page);
    await page.goto(url);
    const scene = page.locator('[data-scene]');
    const direct = page.getByRole('link', { name: directName });
    await expect(scene).toHaveClass(/opening/);
    await expect(direct).toBeInViewport({ ratio: 1 });
    await direct.tap();
    await expect(scene).toHaveClass(/skipped/);
    await expect(scene).toHaveClass(/opened/);
    await expect(scene).not.toHaveClass(/\bopening\b/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await page.clock.fastForward(3600);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('html')).not.toHaveAttribute('data-unexpected-play', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    await context.close();
  }
});

test('Little Moon direct details remain native at 320px without scripting', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(url);
    const direct = page.getByRole('link', { name: directName });
    await expect(direct).toBeInViewport({ ratio: 1 });
    expect((await direct.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await direct.press('Enter');
    await expect(page).toHaveURL(/#details-title$/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await expect(page.locator('#details .lm-schedule-list li').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', /google\.com\/maps.*Lalbagh/i);
    await expect(page.locator('#details a[data-calendar]')).toHaveAttribute('href', '/invitations/little-moon.ics');
  } finally {
    await context.close();
  }
});

test('Little Moon keeps direct details after the reduced-motion still at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  const direct = page.getByRole('link', { name: directName });
  await expect(direct).toBeInViewport({ ratio: 1 });
  await direct.press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('#details-title')).toBeInViewport();
});
