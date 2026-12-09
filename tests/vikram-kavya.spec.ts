import { test, expect } from '@playwright/test';

const demo = '/invitations/vikram-kavya/';

for (const width of [320, 390, 768, 1440]) {
  test(`envelope, gallery and local wishes at ${width}px`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width === 390 });
    const external: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:4322/')) external.push(request.url());
    });
    try {
      await page.goto('http://127.0.0.1:4322' + demo);
      await expect(page.getByRole('region', { name: 'Invitation envelope' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const open = page.getByRole('button', { name: 'Tap to open' });
      if (width === 390) await open.tap(); else await open.press('Enter');
      await expect(page.locator('#hero')).toBeFocused();
      await expect(page.locator('.hero img')).toHaveJSProperty('complete', true);
      if (width === 1440) {
        const gold = page.locator('#gold');
        await gold.scrollIntoViewIfNeeded();
        const box = await gold.boundingBox();
        expect(box).not.toBeNull();
        if (!box) throw new Error('Missing scratch card');
        await page.mouse.move(box.x + 18, box.y + 25);
        await page.mouse.down();
        for (const row of [1, 2, 3]) {
          await page.mouse.move(box.x + box.width - 18, box.y + 25 + row * 20, { steps: 8 });
          await page.mouse.move(box.x + 18, box.y + 29 + row * 20, { steps: 8 });
        }
        await page.mouse.up();
      } else await page.getByRole('button', { name: 'Reveal without scratching' }).click();
      await expect(page.locator('#gold')).toBeHidden();
      await page.getByRole('link', { name: 'The couple sharing a quiet moment' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await page.getByLabel('Your name').fill('Guest');
      await page.getByLabel('Your wish').fill('<b>Best wishes</b>');
      await page.getByRole('button', { name: 'Leave a wish' }).click();
      await expect(page.getByRole('log')).toContainText('Guest: <b>Best wishes</b>');
      await expect(page.locator('#wall b')).toHaveCount(0);
      expect(external).toEqual([]);
    } finally { await page.close(); }
  });
}

test('skip, reduced motion, and calendar', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(demo);
  await page.getByRole('link', { name: 'Skip to wedding details' }).click();
  await expect(page.getByRole('heading', { name: 'You are invited' })).toBeFocused();
  const calendar = await request.get('/invitations/vikram-kavya.ics');
  expect(calendar.ok()).toBe(true);
  expect((await calendar.text()).match(/BEGIN:VEVENT/g)).toHaveLength(2);
});

test('event details are readable without JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(new URL(demo, baseURL).href);
    await expect(page.locator('#cover')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Muhurtham', exact: true })).toBeVisible();
  } finally { await page.close(); }
});
