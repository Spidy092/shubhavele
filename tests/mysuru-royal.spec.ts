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

test('mysuru-royal has cover-free gate opening, distinctive sections and editorial order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/mysuru-royal/');

  // Cover-free opening: palace gates inside #opening-scene open directly via [data-open].
  const scene = page.locator('#opening-scene');
  await expect(page.locator('.layer-left')).toHaveCount(1);
  await page.getByRole('button', { name: 'Enter the courtyard' }).click();
  await expect(scene).toHaveClass(/opened/);

  // Replay closes the gates again.
  await page.getByRole('button', { name: 'Back to cover' }).click();
  await expect(scene).not.toHaveClass(/opened/);

  // Distinctive sections present.
  await expect(page.locator('.mr-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.mr-programme-col')).toHaveCount(3);
  await expect(page.locator('.mr-milestone')).toHaveCount(3);

  // Section order.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Counting Down in Gold')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'The Royal Programme'));
  expect(indexOf(headings, 'The Royal Programme')).toBeLessThan(indexOf(headings, 'The Palace'));
  expect(indexOf(headings, 'The Palace')).toBeLessThan(indexOf(headings, 'Our Story So Far'));
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'Moments in Gold'));
  expect(indexOf(headings, 'Moments in Gold')).toBeLessThan(indexOf(headings, 'Wishes wall'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));

  // Distinct dark background (not emerald-arch #faf5e9 or temple-doors #faf0de).
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.mr') as HTMLElement).backgroundColor);
  expect(bg).not.toMatch(/250,\s*245,\s*233/);
  expect(bg).not.toMatch(/250,\s*240,\s*222/);
  expect(bg).toMatch(/20,\s*16,\s*12/);

  expect(errors).toEqual([]);
});
