import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('homepage links to competitor research from the footer only', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.house-hero a[href="/research/competitors/"]')).toHaveCount(0);
  await expect(page.locator('#collection a[href="/research/competitors/"]')).toHaveCount(0);

  const footerLink = page.locator('.site-footer').getByRole('link', { name: 'Competitor research' });
  await expect(footerLink).toBeVisible();
  await footerLink.click();
  await expect(page).toHaveURL(/\/research\/competitors\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Indian wedding invitation landscape');
});

test('competitor research page covers required sections, fits viewports, and passes axe', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  for (const [width, height] of [[320, 560], [360, 780], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const response = await page.goto('/research/competitors/');
    expect(response?.ok() || response?.status() === 304).toBe(true);
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/research/competitors/');

  await expect(page.locator('body')).toContainText('International competitors: not yet researched.');
  await expect(page.locator('.competitor-card')).toHaveCount(15);
  await expect(page.locator('.feature-table tbody tr')).toHaveCount(15);
  await expect(page.locator('.feature-table caption')).toBeVisible();
  await expect(page.locator('.playbook-item')).toHaveCount(7);
  await expect(page.locator('.sources-list li')).toHaveCount(15);

  const axeResult = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(axeResult.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
  expect(errors).toEqual([]);
});
