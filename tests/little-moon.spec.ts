import { expect, test } from '@playwright/test';

test('little-moon cloud-lift opening, distinctive sections, and heading order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/invitations/little-moon/');

  const scene = page.locator('[data-scene="clouds"]');
  await expect(scene).toBeVisible();

  const openingArt = scene.locator('[data-opening-art]');
  const coverAlt = 'Painted blue clouds covering the night sky';
  await expect(openingArt).toHaveAttribute('alt', coverAlt);

  await expect(scene).toHaveClass(/opened/, { timeout: 20000 });
  await expect(openingArt).not.toHaveAttribute('alt', coverAlt);

  // The compact hero no longer offers the former replay affordance.
  await page.getByRole('link', { name: 'Go to event details' }).press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('#details-title')).toBeInViewport();
  await expect(scene).toHaveClass(/opened/);
  await expect(openingArt).not.toHaveAttribute('alt', coverAlt);

  await expect(page.locator('.lm-star-tile')).toHaveCount(4);
  await expect(page.locator('.lm-milestone')).toHaveCount(3);

  const headings = await page.locator('main h2').allTextContents();
  const expectedOrder = [
    'Counting Down to Tea',
    'Waiting for the Little Moon',
    'You’re invited.',
    'Moonlit Moments',
    'Wishes for the Little One',
  ];
  let cursor = -1;
  for (const heading of expectedOrder) {
    const idx = headings.indexOf(heading);
    expect(idx, `Missing heading: ${heading}`).toBeGreaterThan(cursor);
    cursor = idx;
  }

  expect(errors).toEqual([]);
});
