import { test, expect } from '@playwright/test';
const path = '/invitations/kankotri/';

test('opens by keyboard, unfolds the letter and maintains a local wish', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(path);
  const open = page.getByRole('button', { name: /Open the letter/ });
  await expect(open).toBeVisible();
  await expect(open).toHaveAttribute('aria-expanded','false');
  await open.press('Enter');
  await expect(page.locator('#kan-title')).toBeFocused();
  await expect(page.locator('[data-kan-cover]')).toBeHidden();
  await expect(page.locator('#kan-title')).toContainText(/Parth Trivedi\s*&\s*Hetvi Shah/);
  await expect(page.locator('[data-cd-secs]')).toHaveText(/\d{2,}/);
  await expect(page.getByRole('button',{name:'Play music'})).toBeVisible();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  const wish = page.getByLabel('Your wish');
  await wish.fill('<b>A happy wedding!</b>');
  await page.getByRole('button', { name: /Leave a wish/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your wish:' })).toHaveText('Your wish: <b>A happy wedding!</b>');
  await expect(page.locator('[data-wish-status] b')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-wish-status]')).toBeEmpty();
  expect(errors).toEqual([]);
});

test('opens by drag; a short drag does not accidentally open the fold', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const open = page.getByRole('button', { name: /Open the letter/ });
  const box = await open.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 22, y, { steps: 3 });
  await page.mouse.up();
  await expect(open).toHaveAttribute('aria-expanded','false');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 70, y, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('[data-kan-cover]')).toBeHidden();
  await expect(page.locator('#kan-title')).toBeFocused();
});

test('schedule and exact booking date/location stay usable without JavaScript', async ({ browser, baseURL, request }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(new URL(path, baseURL).href);
    await expect(page.locator('[data-kan-cover]')).toBeHidden();
    await expect(page.getByRole('heading',{name:'Garba',exact:true})).toBeVisible();
    await expect(page.locator('.kan-event time').nth(0)).toHaveAttribute('datetime','2027-02-20T19:00:00+05:30');
    await expect(page.locator('.kan-event time').nth(1)).toHaveAttribute('datetime','2027-02-21T09:00:00+05:30');
    await expect(page.locator('.kan-event time').nth(2)).toHaveAttribute('datetime','2027-02-21T19:00:00+05:30');
    await expect(page.getByRole('heading',{name:'The Heritage Pol Courtyard',exact:true})).toBeVisible();
    await expect(page.locator('form[data-rsvp]')).toHaveCount(0);
    const calendar = await request.get('/invitations/kankotri.ics');
    expect(calendar.ok()).toBe(true);
    expect(await calendar.text()).toContain('DTSTART:20270221T033000Z');
    expect(await calendar.text()).toContain('LOCATION:The Heritage Pol Courtyard\\, Ahmedabad');
  } finally { await page.close(); }
});

test('skip and reduced-motion tap work at phone sizes without overflow or broken art', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ reducedMotion:'reduce', viewport:{width:320,height:820}, hasTouch:true });
  try {
    await page.goto(new URL(path, baseURL).href);
    await page.getByRole('link',{name:'Skip opening'}).click();
    await expect(page.locator('#kan-programme-title')).toBeFocused();
    await expect(page.locator('[data-kan-cover]')).toBeHidden();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(new URL(path, baseURL).href);
      await page.getByRole('button',{name:/Open the letter/}).tap();
      await expect(page.locator('#kan-title')).toBeFocused();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator('.kan-postcard img')).toHaveJSProperty('complete', true);
      expect(await page.locator('.kan-postcard img').evaluate((img: HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
    }
  } finally { await page.close(); }
});
