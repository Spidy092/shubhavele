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

test('silk-and-kolam has its own sections and editorial order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/silk-and-kolam/');

  // Cover: terracotta doorstep panel with kolam opened by its own button.
  await expect(page.locator('.sk-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.sk-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.sk-cover')).toHaveCount(1);
  await expect(page.locator('.sk-cd-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveCount(1);
  await expect(page.locator('[data-cd-hours]')).toHaveCount(1);
  await expect(page.locator('[data-cd-mins]')).toHaveCount(1);
  await expect(page.locator('[data-cd-secs]')).toHaveCount(1);
  await expect(page.locator('[data-countdown]')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toHaveText(/\S+/);
  await expect(page.locator('.sk-milestone')).toHaveCount(3);

  // Palette check: warm paper #f5e9d4 and ink #2e1a12.
  const palette = await page.evaluate(() => {
    const root = document.querySelector('.sk') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(palette.bg).toMatch(/245,\s*233,\s*212/);
  expect(palette.color).toMatch(/46,\s*26,\s*18/);

  // Section order: story before events before venue before gallery before countdown; RSVP before wishes.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Story at the Threshold')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'The Heritage Courtyard'));
  expect(indexOf(headings, 'The Heritage Courtyard')).toBeLessThan(indexOf(headings, 'Silk & Kolam Swatches'));
  expect(indexOf(headings, 'Silk & Kolam Swatches')).toBeLessThan(indexOf(headings, 'Counting Down to Dawn'));
  expect(indexOf(headings, 'RSVP')).toBeLessThan(indexOf(headings, 'Wishes wall'));
  expect(errors).toEqual([]);
});

test('silk-and-kolam gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/silk-and-kolam/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await page.locator('[data-sk-gallery-item]').first().click();
  const lightbox = page.locator('[data-sk-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('silk-and-kolam works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/silk-and-kolam/');

  await expect(page.locator('.sk-cover')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.locator('.sk-programme-row')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );

  await context.close();
});
