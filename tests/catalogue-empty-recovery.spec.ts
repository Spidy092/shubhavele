import { expect, test } from '@playwright/test';

const emptyMessage = 'No designs match this occasion.';
const defaultMessage = 'No designs are available here right now.';

for (const width of [320, 390]) test('catalogue empty category has a keyboard recovery at ' + width + ' px', async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/', async route => {
    const response = await route.fetch();
    const html = await response.text();
    const article = /<article data-category="birthday">[\s\S]*?<\/article>/g;
    expect(html.match(article)).toHaveLength(1);
    // Synthetic inconsistent build: the existing category is present, but its only card is unavailable.
    return route.fulfill({ response, body: html.replace(article, '') });
  });
  await page.goto('/');
  const collection = page.locator('#collection');
  const grid = collection.locator('.invite-grid');
  const all = collection.getByRole('button', { name: 'All occasions', exact: true });
  const birthday = collection.getByRole('button', { name: 'Birthday', exact: true });
  const selectedCards = grid.locator('article:visible');
  const total = await selectedCards.count();
  expect(total).toBeGreaterThan(0);
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await birthday.focus();
  await birthday.press('Enter');
  await expect(birthday).toBeFocused();
  await expect(birthday).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedCards).toHaveCount(0);
  await expect(collection.locator('[data-filter-result]')).toHaveText(emptyMessage);
  const reset = collection.getByRole('button', { name: 'Show all designs', exact: true });
  await expect(collection.locator('[data-catalogue-empty-message]')).toBeVisible();
  await expect(reset).toBeVisible();
  await expect(reset).toHaveCSS('min-height', '44px');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  // Move through the remaining occasion buttons, not through hidden design cards.
  let tabCount = 0;
  while (tabCount < 6 && !(await reset.evaluate(el => document.activeElement === el))) {
    await page.keyboard.press('Tab'); tabCount++;
  }
  expect(tabCount).toBeGreaterThan(0);
  await expect(reset).toBeFocused();
  await reset.press('Enter');
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(all).toBeFocused();
  await expect(birthday).toHaveAttribute('aria-pressed', 'false');
  await expect(reset).toBeHidden();
  await expect(selectedCards).toHaveCount(total);
  await expect(collection.locator('[data-filter-result]')).toHaveText(total + ' shown');
  await expect(collection.getByRole('link', { name: 'Customize Naadu', exact: true })).toHaveAttribute('href', '/app/?template=naadu');
});

test('catalogue with no designs in the fixture does not offer an ineffective reset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/', async route => {
    const response = await route.fetch();
    const html = await response.text();
    return route.fulfill({ response, body: html.replace(/<article data-category="[^"]*">[\s\S]*?<\/article>/g, '') });
  });
  await page.goto('/');
  const collection = page.locator('#collection');
  await expect(collection.locator('.invite-grid > article')).toHaveCount(0);
  await expect(collection.locator('[data-catalogue-empty-message]')).toBeVisible();
  await expect(collection.locator('[data-catalogue-empty-message]')).toHaveText(defaultMessage);
  await expect(collection.getByRole('button', { name: 'Show all designs', exact: true })).toBeHidden();
});
