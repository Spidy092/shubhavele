import { test, expect } from '@playwright/test';

const path = '/invitations/thiruvathira/';

test('temple bell rope drag unfolds the scroll, with an opt-in soundtrack', async ({ page }) => {
  await page.goto(path);
  const gate = page.getByRole('region', { name: 'Interactive bell opening' });
  const rope = page.getByRole('button', { name: 'Pull the temple bell rope' });
  await expect(gate).toBeVisible();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  const box = await rope.boundingBox();
  if (!box) throw new Error('Bell rope is missing');
  await page.mouse.move(box.x + box.width / 2, box.y + 35);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 86, { steps: 8 });
  await expect(gate).toHaveAttribute('data-unfolding', '');
  await page.mouse.up();
  await expect(gate).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
});

test('mobile tap and keyboard both open; skip reaches the schedule', async ({ browser, baseURL, page }) => {
  await page.goto(path);
  const rope = page.getByRole('button', { name: 'Pull the temple bell rope' });
  await rope.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.reload();
  await page.getByRole('link', { name: 'Skip to wedding details' }).click();
  await expect(page.locator('#thv-detail-title')).toBeFocused();

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await phone.goto(new URL(path, baseURL).href);
    await phone.getByRole('button', { name: 'Pull the temple bell rope' }).tap();
    await expect(phone.getByRole('heading', { level: 1 })).toBeFocused();
  } finally {
    await phone.close();
  }
});

test('keeps the live dates, venue, and wishes, but no attendance form', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await expect(page.getByRole('region', { name: 'Interactive bell opening' })).toBeHidden();
  await expect(page.locator('.thv-events time')).toHaveCount(3);
  for (const date of ['2027-01-16T18:00:00+05:30', '2027-01-17T10:30:00+05:30', '2027-01-17T12:30:00+05:30']) {
    await expect(page.locator(`.thv-events time[datetime="${date}"]`)).toBeVisible();
  }
  await expect(page.locator('.thv-events')).toContainText('The Kasavu Courtyard, Thrissur');
  await page.getByLabel('Your wish').fill('<b>Wishing you joy</b>');
  await page.getByRole('button', { name: 'Leave a wish (demo)' }).click();
  await expect(page.locator('[data-thv-wish-status]')).toHaveText('Your wish: <b>Wishing you joy</b>');
  await expect(page.getByText('Confirm RSVP (demo)')).toHaveCount(0);
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  const photo = page.locator('[data-thv-gallery]').first();
  await photo.click();
  await expect(page.getByRole('dialog', { name: 'Gallery picture' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(photo).toBeFocused();
});

test('schedule and gallery links work without JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(new URL(path, baseURL).href);
    await expect(page.getByRole('heading', { name: 'Come together in Thrissur' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add the Muhurtham to your calendar' })).toHaveAttribute('href', '/invitations/thiruvathira.ics');
    await expect(page.locator('[data-thv-gallery]')).toHaveCount(2);
    await expect(page.locator('[data-thv-gallery]').last()).toHaveAttribute('href', '/art/thiruvathira-venue.webp');
  } finally {
    await page.close();
  }
});

test('no overflow and both original photos decode across phone and desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const dimensions = await page.locator('.thv-portrait img, .thv-story figure img').evaluateAll(async (nodes) => {
      await Promise.all(nodes.map((node) => (node as HTMLImageElement).decode()));
      return { width: document.documentElement.scrollWidth, images: nodes.length };
    });
    expect(dimensions.images).toBe(2);
    expect(dimensions.width).toBeLessThanOrEqual(width);
  }
});
