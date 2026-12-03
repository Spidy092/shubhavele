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

test('marigold-courtyard has its own sections and courtyard order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/marigold-courtyard/');

  // Cover: marigold garland curtain opened by its own button.
  await expect(page.locator('.mc-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.mc-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.mc-cover')).toHaveCount(1);
  await expect(page.locator('.mc-sun-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.mc-day-stop')).toHaveCount(3);
  await expect(page.locator('.mc-milestone')).toHaveCount(3);

  // Palette check: warm cream base #fff3d6 and ink #2b1a08.
  const palette = await page.evaluate(() => {
    const root = document.querySelector('.mc') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(palette.bg).toMatch(/255,\s*243,\s*214/);
  expect(palette.color).toMatch(/43,\s*26,\s*8/);

  // Section order: countdown before gallery before story before venue; wishes before RSVP.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Counting Down')).toBeLessThan(indexOf(headings, 'Moments in Marigold'));
  expect(indexOf(headings, 'Moments in Marigold')).toBeLessThan(indexOf(headings, 'Our Story So Far'));
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});

test('marigold-courtyard gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/marigold-courtyard/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await page.locator('[data-mc-gallery-item]').first().click();
  const lightbox = page.locator('[data-mc-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('marigold-courtyard works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/marigold-courtyard/');

  await expect(page.locator('.mc-cover')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Schedule', exact: true })).toBeVisible();
  await expect(page.locator('.mc-day-stop')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );

  await context.close();
});
