import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const routes = [
  { slug: 'mysuru-royal', title: 'Ira & Dhruv', action: 'Enter the courtyard' },
  { slug: 'lotus-lights', title: 'Diya & Neil', action: 'Light the lamps' },
  { slug: 'mallige-morning', title: 'Kavya & Rohan', action: 'Pull the jasmine strand' },
  { slug: 'marigold-courtyard', title: 'Tara & Arjun', action: 'Lift the marigolds' },
  { slug: 'petal-post', title: 'Naina & Vihaan', action: 'Unseal the letter' },
  { slug: 'silk-and-kolam', title: 'Meera & Karthik', action: 'Trace the kolam' },
  { slug: 'emerald-arch', title: 'Aarav Nair & Diya Shetty', action: 'Open the arch' },
  { slug: 'temple-doors', title: 'Saanvi & Aditya', action: 'Part the temple doors' },
  { slug: 'sealed-in-gold', title: 'Rhea & Kabir', action: 'Crack the gold seal' },
  { slug: 'peacock-hall-3d', title: 'Ishita & Nikhil', action: 'Open the peacock card' },
  { slug: 'naadu', title: 'Anand Menon & Divya Pillai', action: 'Punch the ticket' },
  { slug: 'woodland-birthday', title: 'Tara turns seven', action: 'Turn the page' },
  { slug: 'nam-mane', title: 'Ananya & Kiran', action: 'Ring the doorbell' },
  { slug: 'little-moon', title: 'For Nila & Dev', action: 'Lift the clouds' },
];

test('collection filters open the correct live demo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every celebration');
  await page.getByRole('button', { name: 'Baby shower' }).click();
  await expect(page.locator('.invite-grid article:visible')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Baby shower' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.invite-grid').getByRole('link', { name: /Little Moon/ }).click();
  await expect(page).toHaveURL(/\/invitations\/little-moon\/$/);
});

for (const route of routes) {
  test(route.slug + ' opens, has guest information, and returns to the catalogue', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/invitations/' + route.slug + '/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(route.title);
    if (route.slug === 'mallige-morning') {
      await page.getByRole('button', {name:route.action}).press('Enter');
      await expect(page.getByRole('heading', {name:'The morning dial'})).toBeFocused();
    } else {
      await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
      await page.getByRole('button', { name: 'View event details' }).press('Enter');
      await expect(page.getByRole('heading', { name: 'You’re invited.' })).toBeFocused();
    }
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps/);
    await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
    if (route.slug !== 'mallige-morning') await expect(page.locator('header')).toHaveCount(0);
    await page.getByRole('link', { name: 'Browse more invitations' }).click();
    await expect(page).toHaveURL(/\/#collection$/);
    expect(errors).toEqual([]);
  });
}

test('all routes fit seven viewports and load local images', async ({ page }) => {
  // 8 viewports x 14 routes with full image decoding; the per-template
  // layouts carry more artwork than the legacy shell, and the new
  // scratch/tap-reveal sections add DOM + canvas work per page, so allow
  // extra time — standalone it takes ~2 min, and under full-suite load on
  // this small VM it needs more than the previous 180s budget.
  test.setTimeout(300000);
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
  // Cover-skip link works directly from the cover overlay before opening finishes.
  await page.goto('/invitations/petal-post/', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-cover-skip]').tap();
  await expect(page.locator('#details-title')).toBeFocused();

  await page.goto('/invitations/mysuru-royal/');
  await expect(page.locator('[data-skip]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  // Under reduced motion the opening finishes instantly on load.
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  expect(await page.locator('.layer-left').evaluate(element => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThan(0.001);
  await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();
  await page.getByRole('button', { name: 'View event details' }).tap();
  await expect(page.locator('#details-title')).toBeFocused();
  await context.close();
});

test('editable Kannada and long content, missing venue, reset, audio and sharing', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 320, height: 650 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', {
    configurable: true, value: async (data: ShareData) => { (document.body.dataset.sharedUrl = data.url ?? ''); },
  }));
  await page.goto('/invitations/nam-mane/');
  await expect(page.locator('p[lang=kn]').first()).toHaveText('ನಮ್ಮ ಮನೆಗೆ ಸ್ವಾಗತ');
  // The cover auto-plays open; wait for it so the edit form behind it is reachable.
  await expect(page.locator('.nm-cover')).toBeHidden({ timeout: 10000 });
  await page.getByText('Try your own details').click();
  const longTitle = 'ಅನನ್ಯ ಮತ್ತು ಕಿರಣ್ ' + 'Mahadevaswamy'.repeat(8);
  await page.getByLabel('Names or event title').fill(longTitle);
  await page.getByLabel('Venue (optional)').fill('');
  await page.getByLabel('Date and time in India').fill('2029-01-10T16:30');
  await page.getByRole('button', { name: 'Update preview' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(longTitle);
  await expect(page.locator('[data-event-date]')).toHaveAttribute('datetime', '2029-01-10T16:30:00+05:30');
  await expect(page.locator('[data-event-date]')).toContainText(/4:30.*IST/i);
  await expect(page.locator('[data-event-venue]')).toHaveText('Venue to be announced');
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveCount(0);
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBe(clientWidth);
  // Opening the invitation autostarts the cover music on data-wedding roots,
  // so pause first if it is already playing, then exercise the single music FAB toggle.
  const pauseButton = page.getByRole('button', { name: 'Pause music', exact: true });
  if (await pauseButton.count()) await pauseButton.click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Play music', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause music', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pause music', exact: true }).click();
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
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.locator('#details')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get directions' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enter the courtyard' })).toHaveCount(0);
  await context.close();
});

test('axe checks WCAG A and AA rules on home and the four open demo states', async ({ page }) => {
  // 14 pages × settle-walk + axe scan needs headroom under full-suite load.
  test.setTimeout(300000);
  const scan = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  // Scroll-reveal sections sit at opacity 0 (or mid-fade) until they enter
  // the viewport, and axe blends those partial opacities into its contrast
  // math — a scan taken right after opening flags the fading cover and
  // unrevealed cards. Walk the whole page first so every reveal finishes,
  // then scan the settled final state.
  const settleReveals = async () => {
    await page.evaluate(async () => {
      const step = Math.ceil(window.innerHeight / 2);
      for (let y = 0; y <= document.body.scrollHeight; y += step) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.waitForTimeout(1200);
  };
  await page.goto('/');
  await settleReveals();
  expect((await scan()).violations.map(item => item.id)).toEqual([]);
  for (const { slug } of routes) {
    await page.goto('/invitations/' + slug + '/');
    // Openings auto-play; wait for the scene before settling reveals.
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    await page.getByText('Try your own details').click();
    await settleReveals();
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
      await page.goto('/invitations/' + slug + '/', { waitUntil: 'domcontentloaded' });
      const artwork = page.locator('[data-scene=' + scene + ']');
      const open = page.getByRole('button', {name: action});
      const replay = page.getByRole('button', {name: 'Back to cover'});

      const openingArt = artwork.locator('[data-opening-art]');
      const coverAlt = await openingArt.getAttribute('alt');
      await expect(page.locator('[data-skip]')).toHaveCount(0);
      await expect(replay).toBeHidden();
      await open.tap();
      await expect(artwork).toHaveClass(/opened/);
      await expect(openingArt).not.toHaveAttribute('alt', coverAlt ?? '');
      await expect(replay).toBeVisible();

      await replay.tap();
      await expect(artwork).not.toHaveClass(/opened/);
      await expect(open).toBeFocused();
      await expect(openingArt).toHaveAttribute('alt', coverAlt ?? '');

      await open.tap();
      await page.getByRole('button', {name: 'View event details'}).tap();
      await expect(page.locator('#details-title')).toBeFocused();
      await expect(page.getByRole('heading', {name: 'Schedule'})).toBeVisible();
      await expect(page.getByRole('link', {name: 'Get directions'})).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test('homepage lists 21 templates and mood selector switches Emerald Arch moods', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.invite-grid article:visible')).toHaveCount(21);

  const moodControls = page.getByRole('group', { name: 'Wedding style moods' });
  const emeraldBtn = moodControls.getByRole('button', { name: 'Emerald Arch' });
  const mysuruBtn = moodControls.getByRole('button', { name: 'Mysuru Royal' });
  const malligeBtn = moodControls.getByRole('button', { name: 'Mallige Morning' });
  const preview = page.locator('[data-mood-preview]');
  const previewArt = page.locator('[data-mood-art]');

  await expect(emeraldBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(previewArt).toHaveAttribute('src', '/art/emerald-arch.webp');
  await expect(preview).toHaveAttribute('href', '/invitations/emerald-arch/');

  await mysuruBtn.click();
  await expect(mysuruBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(emeraldBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(previewArt).toHaveAttribute('src', '/art/wedding.webp');
  await expect(preview).toContainText('Aarav Nair & Diya Shetty');
  await expect(preview).toContainText('The Palm Courtyard, Bengaluru');

  await malligeBtn.click();
  await expect(malligeBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(previewArt).toHaveAttribute('src', '/art/mallige-morning.webp');
});

test('emerald-arch RSVP form submits locally with no network request', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  // The cover auto-plays open; the RSVP form sits behind it.
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  // The RSVP form hides behind a tap-to-open envelope (legibility round,
  // 2026-12-07) - open it before touching the meal radios.
  await page.locator('[data-rsvp-open]').click();
  await expect(page.locator('[data-rsvp-open]')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('radio', { name: 'Jain' }).check();
  const submitBtn = page.getByRole('button', { name: 'Confirm RSVP (demo)' });
  await submitBtn.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');

  const networkRequests: string[] = [];
  page.on('request', (request) => {
    networkRequests.push(request.url());
  });
  await submitBtn.click();

  await expect(page.locator('[data-rsvp-status]')).toContainText('Thank you — RSVP noted for');
  await expect(page.locator('[data-rsvp-status]')).toContainText('Jain');
  expect(networkRequests).toEqual([]);
});

test('personalised ?guest= greets safely and rejects script injection', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/?guest=Ananya');
  await expect(page.locator('[data-guest-panel]')).toHaveText('Dear Ananya,');

  let alerted = false;
  page.on('dialog', async (dialog) => {
    alerted = true;
    await dialog.dismiss();
  });
  await page.goto('/invitations/emerald-arch/?guest=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
  await expect(page.locator('[data-guest-panel]')).toHaveText('Dear Guest,');
  expect(alerted).toBe(false);
  expect(await page.locator('[data-guest-panel] script').count()).toBe(0);
});

test('language toggle switches RSVP heading to Kannada and back', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  // The cover auto-plays open; the toggle sits behind it.
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  const langGroup = page.getByRole('group', { name: 'Language' });
  const enBtn = langGroup.getByRole('button', { name: 'English' });
  const knBtn = langGroup.getByRole('button', { name: 'ಕನ್ನಡ' });

  await expect(page.locator('#rsvp-title')).toHaveText('RSVP');
  await knBtn.click();
  await expect(knBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(enBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#rsvp-title')).toHaveText('ಉಪಸ್ಥಿತಿ ದೃಢೀಕರಣ');

  await enBtn.click();
  await expect(enBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#rsvp-title')).toHaveText('RSVP');
});

test('UPI gift QR block is display-only with no payment payload', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  const upiSection = page.locator('#gift-qr');
  await expect(upiSection).toBeVisible();
  const text = (await upiSection.innerText()).toLowerCase();
  const html = (await upiSection.innerHTML()).toLowerCase();
  expect(text).toContain('display only, no real payment');
  expect(text).not.toContain('upi://');
  expect(text).not.toContain('@');
  expect(html).not.toContain('upi://');
  expect(html).not.toContain('@');
});

test('See the back flips the opening scene and reveals the story on the reverse', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  // The cover auto-plays open; the hero scene sits behind it.
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  const flipBtn = page.locator('[data-flip]');
  const scene = page.locator('#opening-scene');
  const backFace = scene.locator('[data-scene-back]');

  await expect(flipBtn).toHaveText('See the back');
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(scene).not.toHaveClass(/flipped/);

  await flipBtn.click();
  await expect(scene).toHaveClass(/flipped/);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(flipBtn).toHaveText('See the front');
  await expect(backFace).toHaveAttribute('aria-hidden', 'false');
  await expect(backFace).toContainText('From rain in Indiranagar to two days under the palms.');

  await flipBtn.click();
  await expect(scene).not.toHaveClass(/flipped/);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(flipBtn).toHaveText('See the back');
});
