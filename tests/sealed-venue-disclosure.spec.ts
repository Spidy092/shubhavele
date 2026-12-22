import { expect, test } from '@playwright/test';

for (const mode of [
  { name: '320px without script', viewport: { width: 320, height: 568 }, javaScriptEnabled: false },
  { name: '390px with reduced motion', viewport: { width: 390, height: 844 }, javaScriptEnabled: true },
]) {
  test(`Sealed in Gold keeps the venue independent of the date disclosure at ${mode.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: mode.viewport,
      javaScriptEnabled: mode.javaScriptEnabled,
      reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      await page.goto('/invitations/sealed-in-gold/');
      if (mode.javaScriptEnabled) await expect(page.locator('[data-scene]')).toHaveClass(/opened/);

      const venue = page.getByRole('region', { name: 'The Gilded Courtyard', exact: true });
      const heading = venue.getByRole('heading', { name: 'The Gilded Courtyard', exact: true, level: 2 });
      const saveDate = page.getByRole('region', { name: 'Save the date', exact: true });
      const dateDisclosure = saveDate.locator('details');
      const summary = dateDisclosure.getByText('Reveal the date', { exact: true });
      const dateVenue = dateDisclosure.getByText('The Gilded Courtyard, Bengaluru', { exact: true });
      await expect(heading).toBeVisible();
      await expect(venue.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute('href', /google\.com\/maps.*Gilded/);
      await expect(summary).toBeVisible();
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(dateVenue).toBeHidden();
      expect(await saveDate.ariaSnapshot()).not.toContain('The Gilded Courtyard');

      await summary.press('Enter');
      await expect(dateDisclosure).toHaveAttribute('open', '');
      await expect(summary).toBeFocused();
      await expect(dateVenue).toBeVisible();
      expect(await saveDate.ariaSnapshot()).toContain('The Gilded Courtyard');

      await page.keyboard.press('Space');
      await expect(dateDisclosure).not.toHaveAttribute('open', '');
      await expect(summary).toBeFocused();
      await expect(dateVenue).toBeHidden();
      await expect(heading).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(mode.viewport.width);
    } finally {
      await context.close();
    }
  });
}
