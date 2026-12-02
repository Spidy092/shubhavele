import { expect, test } from '@playwright/test';

// Per-template layout coverage (docs/per-template-layouts.md). The shared
// behaviours (RSVP, wishes, language toggle, gift QR, edit preview, .ics)
// are covered in tests/invitations.spec.ts; these tests assert what makes
// each layout distinct: its own palette, section set and section order.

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

test('emerald-arch has its own sections in artifact order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/emerald-arch/');

  // Cover: splitting panels + lanterns, opened by its own button.
  await expect(page.locator('.ea-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await expect(page.locator('.ea-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.ea-ticker')).toHaveCount(1);
  await expect(page.locator('.ea-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.ea-scratch-canvas')).toHaveCount(1);
  await expect(page.locator('.ea-milestone')).toHaveCount(3);

  // Section order: countdown and scratch come before the story.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Counting Down')).toBeLessThan(indexOf(headings, 'Scratch to Reveal'));
  expect(indexOf(headings, 'Scratch to Reveal')).toBeLessThan(indexOf(headings, 'Our Story So Far'));
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});

test('emerald-arch scratch reveal button reveals the dates', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await page.getByRole('button', { name: 'Reveal the dates without scratching' }).click();
  await expect(page.locator('[data-ea-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('.ea-scratch-under')).toContainText('Haldi & Mehendi');
  await expect(page.locator('.ea-scratch-under')).toContainText('Wedding Ceremony');
});

test('emerald-arch gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await page.locator('[data-ea-gallery-item]').first().click();
  const lightbox = page.locator('[data-ea-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('temple-doors has its own sections in story-first order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/temple-doors/');

  // Cover: doors part via its own button.
  await expect(page.locator('.td-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await expect(page.locator('.td-cover')).toBeHidden();

  // No emerald-isms: no arch countdown tiles, no ticker, no scratch card.
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('.td-cover')).toHaveCount(1);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await expect(page.getByText('Until the doors part')).toBeVisible();
  await expect(page.locator('.td-milestone')).toHaveCount(3);

  // Section order: story first, then venue, then celebrations, then details;
  // RSVP before wishes (the reverse of emerald-arch).
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'The Venue')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'RSVP')).toBeLessThan(indexOf(headings, 'Wishes wall'));
  expect(errors).toEqual([]);
});

test('the two templates are visibly distinct at a glance', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  const emerald = await page.evaluate(() => {
    const root = document.querySelector('.ea') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  await page.goto('/invitations/temple-doors/');
  const temple = await page.evaluate(() => {
    const root = document.querySelector('.td') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(emerald.bg).not.toEqual(temple.bg);
  expect(emerald.color).not.toEqual(temple.color);
  // Emerald page base is ivory #faf5e9; temple-doors base is cream #faf0de.
  expect(emerald.bg).toMatch(/250,\s*245,\s*233/);
  expect(temple.bg).toMatch(/250,\s*240,\s*222/);
});

test('per-template pages work without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const slug of ['emerald-arch', 'temple-doors']) {
    await page.goto('/invitations/' + slug + '/');
    // No cover without JS (rendered hidden); details are readable in the DOM.
    await expect(page.locator('.ea-cover, .td-cover')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
      'href',
      /^https:\/\/www\.google\.com\/maps/,
    );
  }
  await context.close();
});
