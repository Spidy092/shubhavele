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

test('nam-mane housewarming has its own sections, order, and no wedding RSVP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/nam-mane/');

  // Cover: teak front door opened by its own button.
  await expect(page.locator('.nm-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.nm-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.nm-cover')).toHaveCount(1);
  await expect(page.locator('.nm-knocker-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveCount(1);
  await expect(page.locator('[data-cd-hours]')).toHaveCount(1);
  await expect(page.locator('[data-cd-mins]')).toHaveCount(1);
  await expect(page.locator('[data-cd-secs]')).toHaveCount(1);
  await expect(page.locator('[data-countdown]')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toHaveText(/\S+/);
  await expect(page.locator('.nm-milestone')).toHaveCount(3);

  // Palette check: clay base #f1e6cf and ink #2e2118.
  const palette = await page.evaluate(() => {
    const root = document.querySelector('.nm') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(palette.bg).toMatch(/241,\s*230,\s*207/);
  expect(palette.color).toMatch(/46,\s*33,\s*24/);

  // Housewarming only: no wedding per-function RSVP or meal radios.
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  await expect(page.locator('[data-rsvp-row]')).toHaveCount(0);
  await expect(page.locator('[data-rsvp-attend]')).toHaveCount(0);
  await expect(page.locator('[data-rsvp-guests]')).toHaveCount(0);
  await expect(page.locator('input[type="radio"][name="meal"]')).toHaveCount(0);

  // Section order: house story before the day before venue before countdown; wishes before attendance.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our New Home')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'Find Our Home'));
  expect(indexOf(headings, 'Find Our Home')).toBeLessThan(indexOf(headings, 'Countdown to the Threshold'));
  expect(indexOf(headings, 'House Blessings')).toBeLessThan(indexOf(headings, 'Will You Join Us?'));

  // Simple attendance form submits locally and shows status text.
  const attendanceForm = page.locator('[data-nm-attendance]');
  await attendanceForm.locator('input[name="guestName"]').fill('Asha Rao');
  await attendanceForm.locator('select[name="guestCount"]').selectOption('3');
  await attendanceForm.locator('textarea[name="note"]').fill('Bringing filter coffee jaggery');
  await attendanceForm.getByRole('button', { name: /Confirm attendance/i }).click();
  await expect(page.locator('[data-nm-attendance-status]')).toContainText('Asha Rao');
  await expect(page.locator('[data-nm-attendance-status]')).toContainText('3 guests');

  expect(errors).toEqual([]);
});

test('nam-mane gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/nam-mane/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await page.locator('[data-nm-gallery-item]').first().click();
  const lightbox = page.locator('[data-nm-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('nam-mane works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/nam-mane/');

  await expect(page.locator('.nm-cover')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.locator('.nm-timeline-item')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );

  await context.close();
});
