import { test, expect } from '@playwright/test';
import { ownerFixture } from './customer-owner-design-fixture';

const origin = 'http://127.0.0.1:4322';
const stage = process.env.CUSTOMER_CAPTURE;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32'] } });

// Native browser font preference changes rem media thresholds as well as text.
// No CSS root override; the original screenshot mock is not a native owner test.
test.describe('True enlarged browser text, failed artwork and visible editor actions', () => {
  test.skip(stage === 'before', 'Correction applies to the redesigned editor.');
  for (const width of [320, 390]) {
    test('Private editor reflows at native 32px default ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('about:blank');
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
      const invitation = await ownerFixture(page);
      invitation.draft.celebrants = 'Fictional Ananya and Kiran ಕುಟುಂಬ celebration family gathering and friends';
      invitation.draft.venue = 'Fictional celebration hall with a long venue name and address';
      await page.route('**/art/**', route => route.abort('blockedbyclient'));
      await page.goto(origin + '/app/');
      await page.locator('[data-action="open-invite"][data-id="draft-mysuru"]').press('Enter');
      await expect(page.locator('#editor-title')).toBeFocused();
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
      const preview = page.locator('#private-preview');
      await expect(preview).toBeVisible();
      const rect = await preview.boundingBox();
      expect(rect && rect.y >= 0 && rect.y + rect.height <= 844).toBeTruthy();
      const toggle = page.locator('.customer-proof button');
      await toggle.press('Enter');
      await expect(toggle).toHaveAccessibleName('Hide draft wording');
      const paper = page.locator('#customer-paper');
      await expect(paper).toBeVisible();
      await expect(paper).toContainText(invitation.draft.celebrants);
      await expect(paper).toContainText(invitation.draft.venue);
      await expect(paper.locator('img')).toBeHidden();
      expect(await paper.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      const labelLines = await toggle.locator('span').evaluate(e => {const r=document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].filter(x=>x.width>0).length;});
      expect(labelLines).toBeLessThanOrEqual(3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole('link', { name: 'Sharing status', exact: true }).press('Enter');
      await expect(page.locator('#sharing-title')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('#formal-sharing-panel a[href="#editor-title"]')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#editor-title')).toBeFocused();
    });
  }
});
