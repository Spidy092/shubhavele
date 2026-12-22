import { expect, test, type Page } from '@playwright/test';

const url = '/invitations/temple-doors/';
const directName = 'Go to event details';

async function holdCoverTimer(page: Page) {
  await page.clock.install({ time: new Date('2026-12-22T14:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-22T14:00:00.500Z'));
}

test('Temple Doors moves focused Skip to permanent details when the timed doors finish at 320px', async ({ page }) => {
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

  await page.clock.fastForward(7900);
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

test('Temple Doors keeps the moving cover skip tappable at 390px without starting music', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await holdCoverTimer(page);
    await page.goto(url);
    const cover = page.getByRole('dialog', { name: 'Wedding invitation cover' });
    const skip = cover.getByRole('link', { name: 'Skip opening' });
    await page.clock.runFor(700);
    await expect(cover).toHaveClass(/td-cover--parting/);
    await expect(skip).toBeInViewport({ ratio: 1 });
    const hitsVisibleSkip = await skip.evaluate(el => {
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !!hit && el.contains(hit) && getComputedStyle(el).pointerEvents !== 'none';
    });
    expect(hitsVisibleSkip).toBe(true);
    await expect(page.locator('[data-td-direct-details]')).toHaveCSS('display', 'none');
    const underlayOpener = (await page.locator('.td-hero [data-open]').boundingBox())!;
    const windowCenter = await page.evaluate(() => innerWidth / 2);
    expect(Math.abs(underlayOpener.x + underlayOpener.width / 2 - windowCenter)).toBeLessThan(2);
    const skipBox = await skip.boundingBox();
    expect(skipBox!.height).toBeGreaterThanOrEqual(44);
    await skip.tap();
    await expect(page.getByRole('dialog', { name: 'Wedding invitation cover' })).toBeHidden();
    await expect(page.locator('[data-scene]')).toHaveClass(/skipped/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await page.clock.fastForward(8400);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('[data-audio]')).toHaveJSProperty('paused', true);
  } finally {
    await context.close();
  }
});

test('Temple Doors exposes direct event details without script at 320px', async ({ browser }) => {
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
    await expect(details.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', /google\.com\/maps.*Ananda/);
    await expect(details.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute('href', '/invitations/temple-doors.ics');
  } finally {
    await context.close();
  }
});

test('Temple Doors does not move focus with reduced motion and leaves a direct details link at 390px', async ({ page }) => {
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

test('Temple Doors never takes focus back from a guest who moved during the cover fade', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await holdCoverTimer(page);
  await page.goto(url);
  const cover = page.getByRole('dialog', { name: 'Wedding invitation cover' });
  await cover.getByRole('link', { name: 'Skip opening' }).focus();
  await page.clock.fastForward(8100);
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  const summary = page.getByRole('region', { name: 'Save the date', exact: true }).getByText('Reveal the date', { exact: true });
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.clock.runFor(500);
  await expect(cover).toBeHidden();
  await expect(summary).toBeFocused();
});
