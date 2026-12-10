import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const designs = [
  ['rose-post', 'Rose Post', 'Open the rose'],
  ['first-flame', 'First Flame', 'Light the lamp'],
  ['monsoon-plume', 'Monsoon Plume', 'Unfurl the plume'],
  ['blossom-passage', 'Blossom Passage', 'Open the gate'],
  ['wingbeat', 'Wingbeat', 'Release the butterflies'],
  ['silver-tide', 'Silver Tide', 'Raise the moon'],
  ['golden-coordinates', 'Golden Coordinates', 'Follow the map'],
] as const;

for (const width of [320, 360, 390, 768, 1440]) {
  test(`homepage and all seven preview routes fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 700 ? 900 : 844 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Browse Save the Date designs' }).click();
    await expect(page).toHaveURL(/\/save-the-date\/$/);
    await expect(page.locator('.svt-card')).toHaveCount(7);
    await expect(page.locator('.svt-card').first()).toContainText('Rose Post');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    for (const [id, name] of designs) {
      await page.getByRole('link', { name: new RegExp(name) }).click();
      await expect(page).toHaveURL(new RegExp(`/save-the-date/${id}/$`));
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      await expect(page.locator('time')).toHaveText('14 February 2027');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      await page.getByRole('link', { name: 'All Save the Dates' }).click();
    }
  });
}

for (const [id, name, action] of designs) {
  test(`${name} opens by keyboard, changes the art, skips and replays`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/save-the-date/${id}/`);
    const art = page.locator('.svt-scene .svt-art');
    const expectedPlate = id === 'rose-post' ? 'save-date-rose-backwaters.webp' : `save-date-${id}.webp`;
    const plate = art.locator(`img[src$="${expectedPlate}"]`);
    await expect(plate).toHaveCount(1);
    await expect.poll(() => plate.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth >= 550)).toBeTruthy();
    const scenicTitle = art.locator(id === 'rose-post' ? '.svt-sky-title' : '.svc-title');
    await expect(scenicTitle).toHaveCSS('opacity', '0');
    const before = await art.screenshot();
    const play = page.getByRole('button', { name: action, exact: true });
    await play.press('Enter');
    await expect(page.getByRole('link', { name: 'Skip motion', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Skip motion', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Anika & Neel' })).toBeFocused();
    expect(before.equals(await art.screenshot())).toBeFalsy();
    await expect(scenicTitle).toHaveCSS('opacity', '1');
    await expect(page.getByRole('heading', { name: 'Anika & Neel', exact: true })).toHaveCount(1);
    await page.getByRole('button', { name: 'Replay animation' }).click();
    await expect(page.locator('.svt-scene.revealed:not(.instant)')).toHaveCount(1);
    await expect(page.locator('.svt-scene.revealed.instant')).toHaveCount(1);
  });
}

test('category filters and accessible gallery', async ({ page }) => {
  await page.goto('/save-the-date/');
  for (const [label, count] of [['Garden', 3], ['Tradition', 2], ['After dark', 1], ['Adventure', 1], ['All designs', 7]] as const) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('button', { name: label, pressed: true, exact: true })).toHaveCount(1);
    await expect(page.locator('.svt-card:visible')).toHaveCount(count);
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

for (const [id, name] of designs) {
  test(`${name} shows a quiet still instead of motion when requested`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/save-the-date/${id}/`);
    await page.getByRole('button', { name: 'Show still' }).click();
    await expect(page.locator('.svt-scene.revealed.instant')).toHaveCount(1);
    expect(await page.locator('.svt-art').evaluate((art) => art.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(page.locator(id === 'rose-post' ? '.svt-sky-title' : '.svc-title')).toHaveCSS('opacity', '1');

    expect(await page.locator('audio,video').count()).toBe(0);
    if (id === 'rose-post' || id === 'monsoon-plume') expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('no-script visitors can browse and read the date', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/save-the-date/');
    await expect(page.locator('.svt-card')).toHaveCount(7);
    await page.getByRole('link', { name: /Rose Post/ }).click();
    await page.getByRole('link', { name: 'Skip to date' }).click();
    await expect(page.getByRole('heading', { name: 'Anika & Neel' })).toBeVisible();
    await expect(page.locator('time')).toBeVisible();
  } finally {
    await context.close();
  }
});
