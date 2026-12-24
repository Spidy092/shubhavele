import { expect, test } from '@playwright/test';

test('woodland-birthday book opening, wooden countdown tiles, milestones and wishes without RSVP', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/invitations/woodland-birthday/', { waitUntil: 'domcontentloaded' });

  const scene = page.locator('#opening-scene');
  const chapterArt = scene.locator('.wb-chapter-art');
  await expect(chapterArt).toHaveCSS('position', 'absolute');
  await expect(page.locator('[data-wb-lb-img]')).not.toHaveAttribute('src');
  await page.getByRole('button', { name: 'Turn the page' }).tap();
  await expect(scene).toHaveClass(/opened/);
  await expect(chapterArt).toBeVisible();
  await expect(page.locator('[data-open]')).toBeHidden();

  const galleryItem = page.locator('[data-wb-gallery-item]').first();
  await galleryItem.tap();
  const lightbox = page.getByRole('dialog', {name:'Enlarged artwork'});
  await expect(lightbox).toBeVisible();
  await expect(lightbox.locator('img')).toHaveAttribute('src', await galleryItem.getAttribute('data-full') ?? '');
  await lightbox.getByRole('button', {name:'Close'}).tap();
  await expect(lightbox).toBeHidden();

  // No wedding per-function RSVP or meal radios.
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  await expect(page.locator('input[name="meal"]')).toHaveCount(0);

  // Countdown tiles and milestones.
  await expect(page.locator('.wb-wood-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.wb-milestone')).toHaveCount(3);

  await expect(page.locator('[data-wb-rsvp]')).toHaveCount(0);

  // Distinct warm cream paper background (not emerald-arch #faf5e9 or temple-doors #faf0de).
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.wb') as HTMLElement).backgroundColor);
  expect(bg).not.toMatch(/250,\s*245,\s*233/);
  expect(bg).not.toMatch(/250,\s*240,\s*222/);
  expect(bg).toMatch(/251,\s*243,\s*223/);

  expect(errors).toEqual([]);
  await context.close();
});
