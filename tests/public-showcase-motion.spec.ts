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

const lateFocusCases = [
  { width: 390, target: 'motion', delayed: true },
  { width: 320, target: 'motion', delayed: true },
  { width: 390, target: 'motion', delayed: false },
  { width: 320, target: 'motion', delayed: false },
  { width: 390, target: 'arrow', delayed: true },
  { width: 390, target: 'card', delayed: true },
] as const;
for (const { width, target, delayed } of lateFocusCases) {
  test(`reduced motion reveals a late focused card from the ${target} at ${width}px with images ${delayed ? 'delayed' : 'loaded'}`, async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width, height: 844 });
    let releaseImages!: () => void;
    const imageGate = new Promise<void>((resolve) => { releaseImages = resolve; });
    // Deterministic art fixture: preserve the real HTML/CSS and source URL
    // selection while controlling exactly when image bytes become available.
    await page.route('**/art/*.webp', async route => {
      await imageGate;
      await route.fulfill({
        status: 200, contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="506" height="506"><rect width="506" height="506" fill="#856642"/></svg>',
      });
    });
    if (!delayed) releaseImages();
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const showcase = page.locator('section.showcase');
      const ring = showcase.locator('[data-showcase-ring]');
      const pause = showcase.locator('[data-showcase-motion]');
      const cards = showcase.locator('[data-showcase-card]');
      const loadArt = () => cards.locator('img').evaluateAll(async images => {
        const art = images as HTMLImageElement[];
        for (const img of art) img.loading = 'eager';
        await Promise.all(art.map(img => img.decode()));
      });
      await expect(showcase).toHaveClass(/carousel-active/);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      if (!delayed) await loadArt();

      const lateIndex = 19;
      const late = cards.nth(lateIndex);
      await late.focus();
      await expect(ring).toHaveAttribute('data-front-index', String(lateIndex));
      // The front index updates when the card crosses the centre, before
      // the 360ms manual step animation finishes.
      await page.waitForTimeout(450);
      if (target === 'motion') await pause.focus();
      if (target === 'arrow') await showcase.getByRole('button', { name: 'Next template' }).focus();

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(pause).toBeHidden();
      await expect(showcase.locator('[data-showcase-controls]')).toBeHidden();
      await expect(showcase).not.toHaveClass(/carousel-active/);
      await expect(late).toBeFocused();
      const visible = () => late.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
      });
      await expect.poll(visible).toBe(true);
      if (delayed) {
        releaseImages();
        await loadArt();
        await expect(late).toBeFocused();
        await expect.poll(visible).toBe(true);
      }
      await expect(cards.first()).toBeVisible();
      await expect(cards.last()).toBeVisible();
    } finally {
      releaseImages();
    }
  });
}

test('scriptless visitors retain all static showcase links with rotation controls hidden', async ({ page, browser }) => {
  await page.goto('/');
  const count = await page.locator('[data-showcase-card]').count();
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
