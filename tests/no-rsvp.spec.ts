import { readdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const routes = ['wedding', 'housewarming', 'baby-shower', 'birthday'].flatMap((category) =>
  readdirSync(`templates/${category}`)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(`templates/${category}/${file}`, 'utf8')).id as string),
);
const attendanceControls = [
  '[id*="rsvp" i]',
  '[id="attendance"]',
  '[href*="#rsvp" i]',
  '[href*="#aa-rsvp" i]',
  '[href="#attendance"]',
  '[data-rsvp]',
  '[data-wb-rsvp]',
  '[data-aa-rsvp]',
  '[data-lm-attendance]',
  '[data-nm-attendance]',
  'input[name="meal"]',
  'select[name="guestCount"]',
  'select[name="partySize"]',
].join(', ');

// These archived source templates did not have a wishes section.
const withoutWishes = new Set(['cinematic-night', 'deepotsav', 'ivory-editorial']);

for (const id of routes) {
  test(`${id} preserves event details and existing wishes without RSVP`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const response = await page.goto(`/invitations/${id}/`);
    expect(response?.ok()).toBeTruthy();
    await expect(page.locator(attendanceControls)).toHaveCount(0);
    await expect(page.getByText(/^RSVP\b/i)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/Confirm attendance|Note attendance|Will you join us\?|Will you be there\?/i);
    await expect(page.locator('[data-wish-form], [data-aa-wish], [data-panna-wish], [data-thv-wish]')).toHaveCount(withoutWishes.has(id) ? 0 : 1);
    await expect(page.locator('#details, #aa-events, #panna-programme, #thv-welcome').first()).toBeAttached();
  });
}
