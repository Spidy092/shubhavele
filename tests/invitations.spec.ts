import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const routes = [
  { slug: 'mysuru-royal', title: 'Ira & Dhruv', action: 'Enter the courtyard' },
  { slug: 'woodland-birthday', title: 'Tara turns seven', action: 'Turn the page' },
  { slug: 'nam-mane', title: 'Ananya & Kiran', action: 'Ring the doorbell' },
  { slug: 'little-moon', title: 'For Nila & Dev', action: 'Lift the clouds' },
];

test('collection filters open the correct live demo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('The evening');
  await page.getByRole('button', { name: 'Baby shower' }).click();
  await expect(page.locator('.invite-grid article:visible')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Baby shower' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: /Little Moon/ }).click();
  await expect(page).toHaveURL(/\/invitations\/little-moon\/$/);
});

for (const route of routes) {
  test(route.slug + ' opens, has guest information, and returns to the catalogue', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/invitations/' + route.slug + '/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(route.title);
    await page.getByRole('button', { name: route.action }).press('Enter');
    await page.getByRole('button', { name: 'View event details' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'You’re invited.' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps/);
    await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
    await page.getByRole('link', { name: 'All invitations' }).click();
    await expect(page).toHaveURL(/\/#collection$/);
    expect(errors).toEqual([]);
  });
}

test('all routes fit seven viewports and load local images', async ({ page }) => {
  const sizes = [[320, 560], [360, 780], [375, 667], [390, 844], [430, 740], [768, 1024], [1024, 650], [1440, 900]];
  const paths = ['/', ...routes.map(({ slug }) => '/invitations/' + slug + '/')];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const url of paths) {
      const response = await page.goto(url);
      expect(response?.ok() || response?.status() === 304, url).toBe(true);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(image => {
          image.loading = 'eager';
          return image.decode();
        }));
      });
      const widthDifference = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(widthDifference, url + ' at ' + width + 'px').toBeLessThanOrEqual(0);
    }
  }
});

test('reduced motion, skip during reveal, and touch controls', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 650 } });
  const page = await context.newPage();
  await page.goto('/invitations/mysuru-royal/');
  await page.getByRole('button', { name: 'Enter the courtyard' }).tap();
  await page.getByRole('link', { name: 'Go to event details' }).tap();
  await expect(page.locator('#details-title')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  expect(await page.locator('.layer-left').evaluate(element => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThan(0.001);
  await page.getByRole('button', { name: 'Enter the courtyard' }).tap();
  await page.getByRole('button', { name: 'View event details' }).tap();
  await expect(page.locator('#details-title')).toBeFocused();
  await context.close();
});

test('editable Kannada and long content, missing venue, reset, audio and sharing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', {
    configurable: true, value: async (data: ShareData) => { (document.body.dataset.sharedUrl = data.url ?? ''); },
  }));
  await page.goto('/invitations/nam-mane/');
  await expect(page.locator('p[lang=kn]')).toHaveText('ನಮ್ಮ ಮನೆಗೆ ಸ್ವಾಗತ');
  await page.getByText('Try your own details').click();
  const longTitle = 'ಅನನ್ಯ ಮತ್ತು ಕಿರಣ್ ' + 'Mahadevaswamy'.repeat(8);
  await page.getByLabel('Names or event title').fill(longTitle);
  await page.getByLabel('Venue (optional)').fill('');
  await page.getByLabel('Date and time in India').fill('2029-01-10T16:30');
  await page.getByRole('button', { name: 'Update preview' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(longTitle);
  await expect(page.locator('[data-event-date]')).toHaveAttribute('datetime', '2029-01-10T16:30:00+05:30');
  await expect(page.locator('[data-event-date]')).toContainText(/4:30.*IST/i);
  await expect(page.getByText('Venue to be announced')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Play music' }).click();
  await expect(page.getByRole('button', { name: 'Pause music' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pause music' }).click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Share demo link' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-shared-url', /\/invitations\/nam-mane\/$/);
  await page.getByRole('button', { name: 'Restore demo values' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ananya & Kiran');
  await expect(page.getByRole('link', { name: 'Get directions' })).toBeVisible();
});

test('details are available without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/mysuru-royal/');
  await page.getByRole('link', { name: 'Go to event details' }).click();
  await expect(page).toHaveURL(/#details$/);
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enter the courtyard' })).toHaveCount(0);
  await context.close();
});

test('axe checks WCAG A and AA rules on home and the four open demo states', async ({ page }) => {
  const scan = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  await page.goto('/');
  expect((await scan()).violations.map(item => item.id)).toEqual([]);
  for (const { slug, action } of routes) {
    await page.goto('/invitations/' + slug + '/');
    await page.getByRole('button', { name: action }).click();
    await page.getByText('Try your own details').click();
    expect((await scan()).violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) })), slug).toEqual([]);
  }
});

for (const {slug, action, scene} of [
  {slug: 'woodland-birthday', action: 'Turn the page', scene: 'book'},
  {slug: 'little-moon', action: 'Lift the clouds', scene: 'clouds'},
]) {
  test(slug + ' touch reveal can replay and always provides a route to details', async ({browser}) => {
    const context = await browser.newContext({hasTouch: true, viewport: {width: 360, height: 780}});
    try {
      const page = await context.newPage();
      await page.goto('/invitations/' + slug + '/');
      const artwork = page.locator('[data-scene=' + scene + ']');
      const open = page.getByRole('button', {name: action});
      const skip = page.getByRole('link', {name: 'Go to event details'});
      const replay = page.getByRole('button', {name: 'Back to cover'});

      const openingArt = artwork.locator('[data-opening-art]');
      const coverAlt = await openingArt.getAttribute('alt');
      await expect(skip).toBeVisible();
      await expect(replay).toBeHidden();
      await open.tap();
      await expect(artwork).toHaveClass(/opened/);
      await expect(openingArt).not.toHaveAttribute('alt', coverAlt ?? '');
      await expect(skip).toBeHidden();
      await expect(replay).toBeVisible();

      await replay.tap();
      await expect(artwork).not.toHaveClass(/opened/);
      await expect(open).toBeFocused();
      await expect(openingArt).toHaveAttribute('alt', coverAlt ?? '');
      await expect(skip).toBeVisible();

      await skip.tap();
      await expect(page.locator('#details-title')).toBeFocused();
      await expect(artwork).toHaveClass(/skipped/);
      await expect(page.getByRole('heading', {name: 'Schedule'})).toBeVisible();
      await expect(page.getByRole('link', {name: 'Get directions'})).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
