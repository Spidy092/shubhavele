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

test('mallige-morning opens from cover with details-first order, progress countdown and RSVP before wishes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/mallige-morning/');

  // Full-screen cover opens via "Step into the morning".
  await expect(page.locator('.mm-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Step into the morning' }).click();
  await expect(page.locator('.mm-cover')).toBeHidden();

  // No countdown tiles; text countdown + sunrise progress bar present.
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await expect(page.locator('[data-mm-progress]')).toBeVisible();
  await expect(page.locator('.mm-milestone')).toHaveCount(3);

  // Order: details before events, RSVP before wishes.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'A Morning in Bloom'));
  expect(indexOf(headings, 'RSVP')).toBeLessThan(indexOf(headings, 'Wishes wall'));

  // Distinct white-cream background (not emerald-arch #faf5e9 or temple-doors #faf0de).
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.mm') as HTMLElement).backgroundColor);
  expect(bg).not.toMatch(/250,\s*245,\s*233/);
  expect(bg).not.toMatch(/250,\s*240,\s*222/);
  expect(bg).toMatch(/255,\s*253,\s*247/);

  expect(errors).toEqual([]);
});
