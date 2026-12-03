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

test('peacock-hall-3d cover, 3D card spin, sections, and heading order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/invitations/peacock-hall-3d/');

  const cover = page.locator('.ph-cover');
  await expect(cover).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(cover).toBeHidden();

  const cardScene = page.locator('[data-scene="card-3d"]');
  await expect(cardScene).toBeVisible();

  await page.getByRole('button', { name: 'Spin the card' }).click();
  await expect(cardScene).toHaveClass(/ph-card--spinning/);

  await expect(page.locator('.ph-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.ph-milestone')).toHaveCount(3);

  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Peacock Moments')).toBeLessThan(indexOf(headings, 'Until the Hall Opens'));
  expect(indexOf(headings, 'Until the Hall Opens')).toBeLessThan(indexOf(headings, 'Two Artists, One Feather'));
  expect(indexOf(headings, 'Two Artists, One Feather')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'Wishes in Teal'));
  expect(indexOf(headings, 'Wishes in Teal')).toBeLessThan(indexOf(headings, 'RSVP'));

  expect(errors).toEqual([]);
});
