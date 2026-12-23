import { expect, test } from '@playwright/test';

const url = '/invitations/naadu/';
const ticketName = /^Punch the ticket$/i;
const skipName = 'Skip to wedding details';

test('Naadu waits for the guest at 320×568 and keeps the manual punch and replay reachable', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const ticket = page.getByRole('button', { name: ticketName });
    const scene = page.locator('[data-scene]');
    const skip = page.getByRole('link', { name: skipName });
    await expect(ticket).toBeInViewport({ ratio: 1 });
    await expect(skip).toBeInViewport({ ratio: 1 });
    expect((await ticket.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const kicker = (await page.locator('.na-hero .na-kicker').boundingBox())!;
    const music = (await page.getByRole('button', { name: 'Play music' }).boundingBox())!;
    expect(kicker.x + kicker.width).toBeLessThanOrEqual(music.x);
    await ticket.focus();
    await page.waitForTimeout(4600); // longer than the former 4-second automatic punch
    await expect(scene).not.toHaveClass(/opened/);
    await expect(ticket).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await ticket.tap();
    await expect(scene).toHaveClass(/opened/);
    await expect(page.locator('[data-na-ticket-stage]')).toHaveClass(/na-punching/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(skip).toBeHidden();

    const replay = page.getByRole('button', { name: 'Back to the ticket' });
    await replay.press('Enter');
    await expect(scene).not.toHaveClass(/opened/);
    await expect(ticket).toBeFocused();
    await expect(ticket).toBeInViewport();
    await page.waitForTimeout(4600);
    await expect(scene).not.toHaveClass(/opened/);
    await expect(ticket).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(scene).toHaveClass(/opened/);
    await page.getByRole('button', { name: 'View event details' }).press('Enter');
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
  } finally {
    await ctx.close();
  }
});

test('Naadu reduced-motion phone can skip and return to a still ticket without replaying automatically', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await expect(page.locator('[data-scene]')).not.toHaveClass(/opened/);
    await page.getByRole('link', { name: skipName }).tap();
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.locator('#details-title')).toBeInViewport();
    await expect(page.locator('[data-scene]')).toHaveClass(/skipped/);
    await expect(page.locator('[data-na-ticket-stage]')).not.toHaveClass(/na-punching/);
    await expect(page.locator('audio')).toHaveJSProperty('paused', true);
    await page.getByRole('button', { name: 'Back to the ticket' }).tap();
    await expect(page.getByRole('button', { name: ticketName })).toBeFocused();
    await expect(page.getByRole('button', { name: ticketName })).toBeInViewport();
    await expect(page.locator('[data-scene]')).not.toHaveClass(/opened/);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
    await expect(page.locator('[data-na-ticket-stage]')).not.toHaveClass(/na-punching/);
  } finally {
    await ctx.close();
  }
});

test('Naadu without scripting has a native link to the schedule and directions', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, javaScriptEnabled: false });
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    await expect(page.getByRole('button', { name: ticketName })).toHaveCount(0);
    const skip = page.getByRole('link', { name: skipName });
    await expect(skip).toBeInViewport();
    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#details-title$/);
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toBeVisible();
  } finally {
    await ctx.close();
  }
});
