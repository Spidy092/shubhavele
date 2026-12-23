import { expect, test, type Page } from '@playwright/test';

const url = '/invitations/sealed-in-gold/';
const directName = 'Go to event details';

async function holdCoverTimer(page: Page) {
  await page.clock.install({ time: new Date('2026-12-22T14:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-22T14:00:00.500Z'));
}

for (const [width, height] of [[320, 568], [390, 844]]) {
  test(`Sealed in Gold keeps its original opening action centered while locked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await holdCoverTimer(page);
    await page.goto(url);
    await expect(page.getByRole('dialog', { name: 'Wedding invitation cover' })).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/sig-locked/);

    const layout = await page.locator('.sig-hero [data-open]').evaluate((open) => {
      const button = open.getBoundingClientRect();
      const shortcut = document.querySelector('[data-sig-direct-details]')!.getBoundingClientRect();
      return { center: button.x + button.width / 2, width: button.width, shortcutWidth: shortcut.width };
    });
    expect(layout.width).toBeGreaterThan(0);
    expect(Math.abs(layout.center - width / 2), 'original opening action offset in CSS pixels').toBeLessThan(0.5);
    expect(layout.shortcutWidth, 'concealed shortcut must not occupy layout').toBe(0);
  });
}

test('Sealed in Gold moves focused Skip to permanent details when the timed seal finishes at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await holdCoverTimer(page);
  await page.goto(url);
  const cover = page.getByRole('dialog', { name: 'Wedding invitation cover' });
  const skip = cover.getByRole('link', { name: 'Skip opening' });
  const direct = page.getByRole('link', { name: directName });
  await expect(cover).toBeVisible();
  await skip.focus();
  await expect(skip).toBeFocused();
  await expect(direct).toBeHidden();

  await page.clock.fastForward(11900);
  await expect(page.locator('[data-scene]')).not.toHaveClass(/opened/);
  await page.clock.fastForward(200);
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  await page.clock.runFor(500);
  await expect(cover).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  await expect(direct).toBeFocused();
  await expect(direct).toBeInViewport({ ratio: 1 });
  expect((await direct.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('#details-title')).toBeInViewport();
});

test('Sealed in Gold preserves the deliberate touch skip at 390px without starting music', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await holdCoverTimer(page);
    await page.goto(url);
    const skip = page.getByRole('link', { name: 'Skip opening' });
    await expect(skip).toBeInViewport({ ratio: 1 });
    const skipBox = await skip.boundingBox();
    expect(skipBox!.height).toBeGreaterThanOrEqual(44);
    await skip.tap();
    await expect(page.getByRole('dialog', { name: 'Wedding invitation cover' })).toBeHidden();
    await expect(page.locator('[data-scene]')).toHaveClass(/skipped/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await page.clock.fastForward(12400);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('[data-audio]')).toHaveJSProperty('paused', true);
  } finally {
    await context.close();
  }
});

test('Sealed in Gold exposes direct event details without script at 320px', async ({ browser }) => {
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
    const details = page.getByRole('region', { name: 'You’re invited.' });
    await expect(details.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(details.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', /google\.com\/maps.*Gilded/);
    await expect(details.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute('href', '/invitations/sealed-in-gold.ics');
  } finally {
    await context.close();
  }
});

test('Sealed in Gold does not move focus with reduced motion and leaves a direct details link at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(page.getByRole('dialog', { name: 'Wedding invitation cover' })).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  const direct = page.getByRole('link', { name: directName });
  await expect(direct).toBeInViewport({ ratio: 1 });
  await direct.press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('#details-title')).toBeInViewport();
});

test('Sealed in Gold never takes focus back from a guest who moved during the cover fade', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await holdCoverTimer(page);
  await page.goto(url);
  const cover = page.getByRole('dialog', { name: 'Wedding invitation cover' });
  await cover.getByRole('link', { name: 'Skip opening' }).focus();
  await page.clock.fastForward(12100);
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  const summary = page.getByRole('region', { name: 'Save the date', exact: true }).getByText('Reveal the date', { exact: true });
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.clock.runFor(500);
  await expect(cover).toBeHidden();
  await expect(summary).toBeFocused();
});
