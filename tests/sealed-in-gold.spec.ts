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

test('sealed-in-gold has wax-seal cover, tiles, milestones and letterpress section order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/sealed-in-gold/');

  // Cover: wax-seal gatefold visible, opened by its own button.
  await expect(page.locator('.sig-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.sig-cover')).toBeHidden();

  // Countdown tiles (4) and milestones (3).
  await expect(page.locator('.sig-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.sig-milestone')).toHaveCount(3);

  // Section heading order.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Counting the Days')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'Letters Between Two Cities'));
  expect(indexOf(headings, 'Letters Between Two Cities')).toBeLessThan(indexOf(headings, 'Sealed Moments'));
  expect(indexOf(headings, 'Sealed Moments')).toBeLessThan(indexOf(headings, 'Wishes in Gold'));
  expect(indexOf(headings, 'Wishes in Gold')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});
