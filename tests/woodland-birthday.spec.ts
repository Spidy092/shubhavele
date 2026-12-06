import { expect, test } from '@playwright/test';

test('woodland-birthday book opening, wooden countdown tiles, milestones and local birthday RSVP', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/invitations/woodland-birthday/', { waitUntil: 'domcontentloaded' });

  // Book opening: tap "Turn the page" -> scene .opened, replay works, open button focuses #details-title.
  const scene = page.locator('#opening-scene');
  await page.getByRole('button', { name: 'Turn the page' }).tap();
  await expect(scene).toHaveClass(/opened/);

  await page.getByRole('button', { name: 'Back to cover' }).tap();
  await expect(scene).not.toHaveClass(/opened/);

  await expect(page.locator('[data-skip]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Turn the page' }).tap();
  await expect(scene).toHaveClass(/opened/);
  await page.getByRole('button', { name: 'View event details' }).tap();
  await expect(page.locator('#details-title')).toBeFocused();

  // No wedding per-function RSVP or meal radios.
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  await expect(page.locator('input[name="meal"]')).toHaveCount(0);

  // Countdown tiles and milestones.
  await expect(page.locator('.wb-wood-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.wb-milestone')).toHaveCount(3);

  // Simple birthday RSVP submits locally with no network request.
  const guestInput = page.locator('[data-wb-rsvp] input[name="guestName"]');
  await guestInput.scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((img) => {
      img.loading = 'eager';
      return img.decode().catch(() => {});
    }));
  });
  await page.waitForLoadState('networkidle');
  const networkRequests: string[] = [];
  page.on('request', (request) => networkRequests.push(request.url()));
  await guestInput.fill('Asha & Kabir');
  await page.getByRole('button', { name: 'Send birthday RSVP (demo)' }).click();
  await expect(page.locator('[data-wb-rsvp-status]')).toHaveText(
    'Thank you — see you under the trees! (Demo only, nothing stored or sent.)',
  );
  expect(networkRequests).toEqual([]);

  // Distinct warm cream paper background (not emerald-arch #faf5e9 or temple-doors #faf0de).
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.wb') as HTMLElement).backgroundColor);
  expect(bg).not.toMatch(/250,\s*245,\s*233/);
  expect(bg).not.toMatch(/250,\s*240,\s*222/);
  expect(bg).toMatch(/251,\s*243,\s*223/);

  expect(errors).toEqual([]);
  await context.close();
});
