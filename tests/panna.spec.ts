import { expect, test } from '@playwright/test';

const route = '/invitations/panna/';

for (const width of [320, 360, 390, 768, 1440]) {
  test(`Panna: readable photo-led first view at ${width}px`, async ({ page }) => {
    const height = width < 768 ? 844 : 924;
    await page.setViewportSize({ width, height });
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Rudra Pratap Singh');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vaidehi Chauhan');
    const img = page.locator('.panna-stone img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const programme = page.getByRole('link', { name: 'View the programme' });
    await expect(programme).toBeInViewport();
    await programme.click();
    await expect(page).toHaveURL(/#details$/);
    await expect(page.getByRole('heading', { name: 'Gather with us' })).toBeVisible();
  });
}

test('turn the keepsake by keyboard, pointer, and reduced-motion button', async ({ page }) => {
  await page.goto(route);
  const turn = page.getByRole('button', { name: 'Turn the emerald' });
  const mount = page.locator('[data-panna-mount]');
  await turn.focus();
  await turn.press('ArrowRight');
  await expect(mount).toHaveAttribute('data-turned', 'true');
  await expect(turn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('A keepsake for the day')).toBeVisible();
  await turn.press('Space');
  await expect(mount).toHaveAttribute('data-turned', 'false');
  await expect(page.getByText('A keepsake for the day')).toBeHidden();
  const box = (await mount.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 65, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(mount).toHaveAttribute('data-turned', 'true');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await turn.click();
  await expect(turn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('A keepsake for the day')).toBeVisible();
  expect(await mount.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
});

test('Panna keeps the wedding calendar and event facts, and wishes are text-only and local', async ({ page, request }) => {
  const response = await request.get('/invitations/panna.ics');
  expect(response.ok()).toBeTruthy();
  const content = await response.text();
  expect(content).toContain('DTSTART:20270314T133000Z');
  expect(content).toContain('LOCATION:The Emerald Court\\, Panna');
  await page.goto(route);
  for (const label of ['Haldi', 'Wedding', 'Reception']) {
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'A stone between them' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Save the wedding date' })).toHaveAttribute('href', '/invitations/panna.ics');
  await expect(page.locator('[data-panna-audio]').evaluate((el: HTMLAudioElement) => el.paused)).toBeTruthy();
  await expect(page.getByText('RSVP', { exact: false })).toHaveCount(0);
  await page.getByLabel('Your wish', { exact: true }).fill('<b>Simply lovely</b>');
  await page.getByRole('button', { name: 'Leave a wish (demo)' }).click();
  await expect(page.locator('[data-panna-wish-result]')).toHaveText('Your wish: <b>Simply lovely</b>');
  await expect(page.locator('[data-panna-wish-result] b')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-panna-wish-result]')).toBeHidden();
});

test('no JavaScript: wedding date, programme and calendar remain available', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Save the wedding date' })).toBeVisible();
    await page.getByRole('link', { name: 'View the programme' }).click();
    await expect(page).toHaveURL(/#details$/);
    await expect(page.getByRole('heading', { name: 'Reception' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn the emerald' })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
