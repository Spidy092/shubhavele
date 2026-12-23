import { expect, test } from '@playwright/test';

const url = '/invitations/naadu/';

test('Naadu reading progress follows scroll without opening the ticket or intercepting touch', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const invitation = page.locator('.na[data-invitation]');
    const scene = invitation.locator('[data-scene]');
    const track = invitation.locator('.sh-scroll-progress');
    const bar = track.locator('[data-scroll-progress-bar]');
    await expect(invitation).not.toHaveAttribute('data-autoplay-ms', /.+/);
    await expect(scene).not.toHaveClass(/opened/);
    await expect(track).toHaveCount(1);
    await expect(track).toHaveAttribute('aria-hidden', 'true');
    await expect(track).toHaveCSS('pointer-events', 'none');
    await expect(bar).toHaveAttribute('data-progress', '0.000');

    const skip = page.getByRole('link', { name: 'Skip to wedding details' });
    await skip.tap();
    await expect(page.locator('#details-title')).toBeFocused();
    await expect(scene).toHaveClass(/skipped/);
    await page.evaluate(() => {
      const max = document.documentElement.scrollHeight - innerHeight;
      window.scrollTo({ top: max * 0.5, behavior: 'instant' });
    });
    await expect.poll(async () => Number(await bar.getAttribute('data-progress'))).toBeCloseTo(0.5, 1);
    const halfway = (await bar.boundingBox())!;
    expect(halfway.x).toBe(0);
    expect(halfway.y).toBe(0);
    expect(halfway.height).toBe(3);
    expect(halfway.width).toBeGreaterThan(150);
    expect(halfway.width).toBeLessThan(170);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await expect(bar).toHaveAttribute('data-progress', '1.000');
    expect((await bar.boundingBox())!.width).toBeCloseTo(320);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(bar).toHaveAttribute('data-progress', '0.000');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally {
    await ctx.close();
  }
});
