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

test('petal-post has its own sections and letter-first order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/petal-post/');

  // Cover: rose cloth envelope opened by its own button.
  await expect(page.locator('.pp-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.pp-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.pp-cover')).toHaveCount(1);
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('[data-countdown]')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toHaveText(/\S+/);
  await expect(page.locator('.pp-milestone')).toHaveCount(3);

  // Palette check: blush paper base #f9e8e4 and ink #33201f.
  const palette = await page.evaluate(() => {
    const root = document.querySelector('.pp') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(palette.bg).toMatch(/249,\s*232,\s*228/);
  expect(palette.color).toMatch(/51,\s*32,\s*31/);

  // Section order: story/letter before events before venue before countdown; wishes before RSVP.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Letters & Story')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'The Address on the Envelope'));
  expect(indexOf(headings, 'The Address on the Envelope')).toBeLessThan(indexOf(headings, 'Postmarked Countdown'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});

test('petal-post gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/petal-post/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await page.locator('[data-pp-gallery-item]').first().click();
  const lightbox = page.locator('[data-pp-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('petal-post works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/petal-post/');

  await expect(page.locator('.pp-cover')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.locator('.pp-postcard')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );

  await context.close();
});
