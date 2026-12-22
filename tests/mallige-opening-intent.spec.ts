import { expect, test } from '@playwright/test';

const url = '/invitations/mallige-morning/';
const pullName = 'Pull the jasmine strand';

test('Mallige leaves focus and position where the keyboard guest moved during the bloom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(url);
  const pull = page.getByRole('button', { name: pullName });
  const skip = page.getByRole('link', { name: 'Skip to event details' });
  const heading = page.locator('#details-title');
  await expect(pull).toBeVisible();
  await page.clock.install({ time: new Date('2026-12-22T14:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-22T14:00:01Z'));
  await pull.press('Enter');
  await expect(page.locator('[data-mallige-cover]')).toHaveClass(/unthreaded/);
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  const atSkip = await page.evaluate(() => window.scrollY);
  await page.clock.fastForward(900);
  await expect(skip).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(atSkip);
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test('Mallige only opens the jasmine when the guest taps or completes the rightward pull', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  const pull = page.getByRole('button', { name: pullName });
  const cover = page.locator('[data-mallige-cover]');
  const heading = page.locator('#details-title');
  await pull.scrollIntoViewIfNeeded();
  const box = (await pull.boundingBox())!;
  const midY = box.y + box.height / 2;

  await page.mouse.move(box.x + box.width - 15, midY);
  await page.mouse.down();
  await page.mouse.move(box.x + 15, midY, { steps: 8 });
  await page.mouse.up();
  await expect(cover).not.toHaveClass(/unthreaded/);
  await expect(pull).toBeVisible();

  await page.mouse.move(box.x + 15, midY);
  await page.mouse.down();
  await page.mouse.move(box.x + 86, midY, { steps: 6 });
  await expect(cover).toHaveClass(/pulling/);
  expect(await cover.evaluate(el => el.style.getPropertyValue('--pull'))).toBe('71px');
  await page.mouse.up();
  await expect(cover).toHaveClass(/unthreaded/);
  await expect(page.locator('.bloom-shape').first()).toHaveCSS('opacity', '1');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});
