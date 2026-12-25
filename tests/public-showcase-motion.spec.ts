import { test, expect } from '@playwright/test';

const angle = (page: import('@playwright/test').Page) => page.locator('[data-showcase-ring]').evaluate(
  (el) => Number.parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle')),
);

test('pause rotation before the showcase, keep it paused through manual navigation, and resume on request', async ({ page }) => {
  test.setTimeout(30000);
  await page.goto('/');
  const showcase = page.locator('section.showcase');
  const ring = showcase.locator('[data-showcase-ring]');
  const status = showcase.locator('[data-showcase-status]');
  const pause = showcase.getByRole('button', { name: 'Pause rotation', exact: true });
  const play = showcase.getByRole('button', { name: 'Play rotation', exact: true });
  await expect(showcase).toHaveClass(/carousel-active/);
  await expect(status).toHaveAttribute('aria-live', 'off');

  // The explicit pause is the first showcase control, before the card links.
  await page.locator('.hero-options .editor-entry').focus();
  await page.keyboard.press('Tab');
  await expect(play).toBeFocused();
  const pausedAngle = await angle(page);

  // Focus can leave the carousel; the permanent pause outlives the 3s
  // hover/focus/manual-step resume timer.
  await page.locator('header.site-header nav a').first().focus();
  await page.waitForTimeout(3500);
  expect(await angle(page)).toBeCloseTo(pausedAngle, 1);

  const start = Number(await ring.getAttribute('data-front-index'));
  const cardCount = await showcase.locator('[data-showcase-card]').count();
  const next = showcase.getByRole('button', { name: 'Next template' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(ring).toHaveAttribute('data-front-index', String((start + 1) % cardCount));
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(play).toBeVisible();
  await page.waitForTimeout(550);
  const steppedAngle = await angle(page);
  await page.locator('header.site-header nav a').first().focus();
  await page.waitForTimeout(3500);
  expect(await angle(page)).toBeCloseTo(steppedAngle, 1);

  await play.focus();
  await page.keyboard.press('Enter');
  await expect(pause).toBeFocused();
  await expect(status).toHaveAttribute('aria-live', 'off');
  await expect.poll(async () => Math.abs(await angle(page) - steppedAngle)).toBeGreaterThan(1);
});

test('pointer pause remains persistent without hover or focus', async ({ page }) => {
  await page.goto('/');
  const pause = page.getByRole('button', { name: 'Pause rotation', exact: true });
  const play = page.getByRole('button', { name: 'Play rotation', exact: true });
  await pause.click();
  await expect(play).toBeVisible();
  const pausedAngle = await angle(page);
  await page.locator('header.site-header nav a').first().focus();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(3500);
  expect(await angle(page)).toBeCloseTo(pausedAngle, 1);
  await play.click();
  await expect(pause).toBeVisible();
  await expect.poll(async () => Math.abs(await angle(page) - pausedAngle)).toBeGreaterThan(1);
});

for (const width of [320, 360, 390, 768, 1440]) {
  test(`pause control remains visible without reflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 700 ? 900 : 844 });
    await page.goto('/');
    const pause = page.getByRole('button', { name: 'Pause rotation', exact: true });
    await expect(pause).toBeVisible();
    const size = await pause.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await pause.focus();
    await expect(page.getByRole('button', { name: 'Play rotation', exact: true })).toBeFocused();
  });
}

test('reduced motion hides rotation controls, preserves static links and restores focus if changed mid-visit', async ({ page, browser }) => {
  await page.goto('/');
  const showcase = page.locator('section.showcase');
  const pause = showcase.locator('[data-showcase-motion]');
  await pause.focus();
  await expect(pause).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(pause).toBeHidden();
  await expect(showcase.locator('[data-showcase-controls]')).toBeHidden();
  await expect(showcase).not.toHaveClass(/carousel-active/);
  await expect(showcase.locator('[data-showcase-card]:focus')).toHaveCount(1);
  const count = await showcase.locator('[data-showcase-card]').count();
  await expect(showcase.locator('[data-showcase-card]').first()).toBeVisible();
  await expect(showcase.locator('[data-showcase-card]').last()).toBeVisible();

  const noJs = await browser.newContext({ javaScriptEnabled: false });
  try {
    const staticPage = await noJs.newPage();
    await staticPage.goto('/');
    await expect(staticPage.locator('[data-showcase-motion]')).toBeHidden();
    await expect(staticPage.locator('[data-showcase-card]')).toHaveCount(count);
    await expect(staticPage.locator('[data-showcase-card]').first()).toBeVisible();
    await expect(staticPage.locator('[data-showcase-card]').last()).toBeVisible();
  } finally {
    await noJs.close();
  }
});
