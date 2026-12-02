import { expect, test } from '@playwright/test';

async function headingOrder(page: import('@playwright/test').Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('main h2')].map((h) => (h.textContent ?? '').trim()),
  );
}

function indexOf(headings: string[], text: string) {
  const index = headings.findIndex((h) => h.includes(text));
  expect(index, `heading "${text}" in [${headings.join(' | ')}]`).toBeGreaterThanOrEqual(0);
  return index;
}

test('lotus-lights opens from dusk cover with story-and-gallery-first order and text countdown', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/lotus-lights/');

  // Full-screen cover opens via "Begin the evening".
  await expect(page.locator('.ll-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Begin the evening' }).click();
  await expect(page.locator('.ll-cover')).toBeHidden();

  // No countdown tiles; [data-countdown] text band is populated.
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await expect(page.locator('.ll-lotus-card')).toHaveCount(3);

  // Order: story before gallery, gallery before countdown.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'Lights on the Water'));
  expect(indexOf(headings, 'Lights on the Water')).toBeLessThan(indexOf(headings, 'Counting the Lights'));

  // Distinct pale-aqua background (not emerald-arch #faf5e9 or temple-doors #faf0de).
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.ll') as HTMLElement).backgroundColor);
  expect(bg).not.toMatch(/250,\s*245,\s*233/);
  expect(bg).not.toMatch(/250,\s*240,\s*222/);
  expect(bg).toMatch(/232,\s*244,\s*241/);

  expect(errors).toEqual([]);
});
