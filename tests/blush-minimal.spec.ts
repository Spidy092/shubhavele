import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { inflateSync } from 'node:zlib';

const URL = '/invitations/blush-minimal/';

function decodePngPixels(buf: Buffer) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idatChunks: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowStart + 1 + x];
      const a = x >= bpp ? out[outRow + x - bpp] : 0;
      const b = y > 0 ? out[prevRow + x] : 0;
      const c = y > 0 && x >= bpp ? out[prevRow + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        recon = (val + pr) & 0xff;
      }
      out[outRow + x] = recon;
    }
  }
  return { width, height, bpp, data: out };
}

function diffPngPct(bufA: Buffer, bufB: Buffer): number {
  const a = decodePngPixels(bufA);
  const b = decodePngPixels(bufB);
  const totalPixels = a.width * a.height;
  let changed = 0;
  for (let i = 0; i < totalPixels; i += 1) {
    const off = i * a.bpp;
    const maxD = Math.max(
      Math.abs(a.data[off] - b.data[off]),
      Math.abs(a.data[off + 1] - b.data[off + 1]),
      Math.abs(a.data[off + 2] - b.data[off + 2]),
    );
    if (maxD > 4) changed += 1;
  }
  return (changed / totalPixels) * 100;
}

test('auto-opens within 15s (sampled at 0/5/10/15s) as blush bloom unfurls and fits 1280x800', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  const scene = page.locator('[data-scene]');
  const cover = page.locator('[data-bm-cover]');

  // t = 0s: cover visible, bloom unfurling, not yet opened
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);
  await cover.locator('[data-bm-cover-open]').focus();
  const closedShot = await page.screenshot();

  // t ~ 4.2s: cover still visible as the bloom unfurls
  await page.waitForTimeout(4200);
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);
  const midUnfurlShot = await page.screenshot();
  expect(diffPngPct(closedShot, midUnfurlShot)).toBeGreaterThan(0.5);

  // Auto-open fires (~6.6s)
  await page.waitForFunction(
    () => document.querySelector('[data-scene]')?.classList.contains('opened'),
    null,
    { timeout: 6000 },
  );

  // t = 10s: cover hidden, hero bloom continues opening
  await page.waitForTimeout(3600);
  await expect(scene).toHaveClass(/opened/);
  await expect(cover).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const bloom10 = Number(await scene.getAttribute('data-bloom-open'));

  // t = 15s: the hero and its event details action fit one screen.
  await page.waitForTimeout(5000);
  await expect(scene).toHaveClass(/opened/);
  const bloom15 = Number(await scene.getAttribute('data-bloom-open'));
  expect(bloom15).toBeGreaterThan(bloom10);

  const heroFit = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!.getBoundingClientRect();
    const sub = document.querySelector('.bm-hero-sub')!.getBoundingClientRect();
    const saveDate = document.querySelector('.bm-save-date')!.getBoundingClientRect();
    const visual = document.querySelector('#opening-scene')!.getBoundingClientRect();
    return {
      h1Bottom: h1.bottom,
      subBottom: sub.bottom,
      saveDateTop: saveDate.top,
      visualBottom: visual.bottom,
    };
  });
  expect(heroFit.h1Bottom).toBeLessThanOrEqual(800);
  expect(heroFit.subBottom).toBeLessThanOrEqual(800);
  expect(heroFit.visualBottom).toBeLessThanOrEqual(800);
  expect(heroFit.saveDateTop).toBeGreaterThanOrEqual(heroFit.visualBottom);
  await expect(scene).toBeInViewport({ ratio: 1 });
  const openDetails = page.getByRole('region', { name: 'Save the Date', exact: true }).getByRole('button', { name: 'View event details' });
  await openDetails.scrollIntoViewIfNeeded();
  await expect(openDetails).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});

test('390px cover monogram + visible bloom + countdown, drag petals drift & regather, scroll stem-line, drifting petals >1%', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  // Cover monogram visible at 390px with zero scroll
  const coverMonogram = page.locator('[data-bm-cover-monogram]');
  await expect(coverMonogram).toBeVisible();
  await expect(coverMonogram).toHaveText('Z & D');
  const coverMono = await coverMonogram.boundingBox();
  expect(coverMono).not.toBeNull();
  expect(coverMono!.y).toBeGreaterThanOrEqual(0);
  expect(coverMono!.y + coverMono!.height).toBeLessThanOrEqual(844);

  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });
  await expect(page.locator('[data-bm-cover]')).toBeHidden();

  // The bloom fits the zero-scroll hero; the ticking countdown is in Save the Date below.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const bloom = page.getByRole('group', { name: /^Single blush rose bloom/ });
  await expect(bloom).toBeInViewport({ ratio: 1 });
  const countdown = page.getByRole('timer', { name: 'Countdown to wedding ceremony' });
  const bloomBox = (await bloom.boundingBox())!;
  const cdBox = (await countdown.boundingBox())!;
  expect(cdBox.y).toBeGreaterThanOrEqual(bloomBox.y + bloomBox.height);
  await countdown.scrollIntoViewIfNeeded();
  await expect(countdown).toBeInViewport({ ratio: 1 });
  const sec1 = await page.locator('[data-cd-secs]').textContent();
  await page.waitForTimeout(1250);
  const sec2 = await page.locator('[data-cd-secs]').textContent();
  expect(sec1).toMatch(/^\d{2}$/);
  expect(sec2).toMatch(/^\d{2}$/);
  expect(sec2).not.toBe(sec1);

  // Desktop: Drag across the bloom -> petals drift outward, then spring-regather on release
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);

  const stage = page.locator('[data-bm-bloom-stage]');
  const stageBox = (await stage.boundingBox())!;
  expect(Number(await stage.getAttribute('data-bloom-drift'))).toBeLessThan(3);

  const startX = stageBox.x + stageBox.width * 0.45;
  const startY = stageBox.y + stageBox.height * 0.5;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + stageBox.width * 0.35, startY - stageBox.height * 0.12, { steps: 10 });
  const driftPx = Number(await stage.getAttribute('data-bloom-drift'));
  expect(driftPx).toBeGreaterThan(25);
  await expect(stage).toHaveAttribute('data-bloom-state', 'drifting');
  await page.mouse.up();
  await page.waitForTimeout(850);
  const regatheredPx = Number(await stage.getAttribute('data-bloom-drift'));
  expect(regatheredPx).toBeLessThan(3);
  await expect(stage).toHaveAttribute('data-bloom-state', 'gathered');

  // Keyboard ArrowRight / ArrowLeft on bloom stage
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(120);
  expect(Number(await stage.getAttribute('data-bloom-drift'))).toBeGreaterThan(20);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(850);
  expect(Number(await stage.getAttribute('data-bloom-drift'))).toBeLessThan(3);

  // Canvas behind #main, petals move, and ambient motion changes >1% pixels over 2s
  const canvasLocator = page.locator('[data-bm-petal-canvas]');
  const zOrder = await page.evaluate(() => {
    const canvas = Number(getComputedStyle(document.querySelector('[data-bm-petal-canvas]')!).zIndex);
    const main = Number(getComputedStyle(document.querySelector('#main')!).zIndex);
    return { canvas, main };
  });
  expect(zOrder.canvas).toBeLessThan(zOrder.main);

  const p1x = await canvasLocator.getAttribute('data-petal-x');
  const p1y = await canvasLocator.getAttribute('data-petal-y');
  const shot1 = await page.screenshot();
  await page.waitForTimeout(2000);
  const shot2 = await page.screenshot();
  const p2x = await canvasLocator.getAttribute('data-petal-x');
  const p2y = await canvasLocator.getAttribute('data-petal-y');
  expect(`${p1x},${p1y}`).not.toBe(`${p2x},${p2y}`);
  expect(diffPngPct(shot1, shot2)).toBeGreaterThan(1.0);

  // Scroll-drawn stem-line grows down the page as you scroll
  const stem = page.locator('[data-bm-stem]');
  const stemStart = Number(await stem.getAttribute('data-stem-progress'));
  expect(stemStart).toBeLessThan(0.15);

  await page.locator('#couple').scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  const stemMid = Number(await stem.getAttribute('data-stem-progress'));
  expect(stemMid).toBeGreaterThan(0.45);

  await page.locator('.bm-footer').scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  const stemEnd = Number(await stem.getAttribute('data-stem-progress'));
  expect(stemEnd).toBeGreaterThan(0.85);
  await expect(page.locator('[data-bm-stem-leaf="0.70"]')).toHaveClass(/is-grown/);

  expect(errors).toEqual([]);
});

test('canonical dates, single programme, branding, music FAB, wishes, overflow at 320-1440, axe WCAG AA', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });

  // The canonical date, ceremony and venue are shown under Save the Date.
  const saveTheDate = page.getByRole('region', { name: 'Save the Date', exact: true });
  const eventDate = saveTheDate.locator('[data-event-date]');
  await expect(eventDate).toBeVisible();
  await expect(eventDate).toContainText('Saturday, 5 June 2027');
  await expect(eventDate).toContainText('4:00 PM IST');
  await expect(saveTheDate).toContainText('Wedding ceremony');
  const venue = 'The Ivory Lawn, Bandra West, Mumbai';
  await expect(saveTheDate.locator('[data-event-venue]')).toBeVisible();
  await expect(saveTheDate.locator('[data-event-venue]')).toHaveText(venue);
  const venueGuide = page.getByRole('region', { name: 'The Ivory Lawn & Travel', exact: true });
  await expect(venueGuide.locator('[data-event-venue]')).toBeVisible();
  await expect(venueGuide.locator('[data-event-venue]')).toHaveText(venue);

  const programme = page.locator('#programme');
  await expect(programme.locator('.bm-programme-row')).toHaveCount(2);
  await expect(programme).toContainText('Ceremony');
  await expect(programme).toContainText('Sat 05 Jun 2027');
  await expect(programme).toContainText('4:00 PM IST');
  await expect(programme).toContainText('blush & ivory');
  await expect(programme).toContainText('Reception');
  await expect(programme).toContainText('7:00 PM IST');
  await expect(programme).toContainText('The Ivory Lawn, Bandra West, Mumbai');
  await expect(programme).toContainText('rose & gold');

  // English-only & no banned phrases
  await expect(page.locator('[data-lang-toggle]')).toHaveCount(0);
  const bodyLower = (await page.locator('body').innerText()).toLowerCase();
  expect(bodyLower).not.toContain('elegant celebration');
  expect(bodyLower).not.toContain('a day to remember');

  // Share preview metadata
  const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
  const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
  const ogImg = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogTitle).toContain('Zara Sheikh & Dev Malhotra');
  expect(ogTitle).toContain('Shubhavele');
  expect(ogDesc).toBeTruthy();
  expect(ogImg).toContain('/art/blush-minimal.webp');

  // No top bar, single music FAB 46x46, single footer share + branding
  await expect(page.locator('header.site-header')).toHaveCount(0);
  const musicFab = page.locator('[data-bm-music-fab]');
  await expect(musicFab).toBeVisible();
  const fabBox = (await musicFab.boundingBox())!;
  expect(Math.round(fabBox.width)).toBe(46);
  expect(Math.round(fabBox.height)).toBe(46);

  await musicFab.click();
  await expect(musicFab).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('audio')).toHaveJSProperty('loop', true);
  await expect(page.locator('audio')).toHaveJSProperty('volume', 0.35);
  await expect(page.locator('audio')).toHaveAttribute('src', '/audio/bollywood-romance.mp3');
  await musicFab.click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);

  const footer = page.locator('.bm-footer');
  await expect(footer.getByRole('link', { name: 'Made with Shubhavele' })).toHaveAttribute('href', '/');
  await expect(footer.getByRole('link', { name: 'invitation@bhaivatech.com' })).toBeVisible();
  await expect(footer.getByRole('link', { name: '+91 88613 31340' })).toBeVisible();
  await expect(footer.getByRole('button', { name: 'Share demo link' })).toHaveCount(1);
  await expect(footer.getByRole('link', { name: 'Browse more invitations' })).toHaveAttribute('href', '/#collection');

  // Wish confirmation show monogram + Made with Shubhavele with zero network requests
  await page.evaluate(async () => {
    await Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode().catch(() => {});
      }),
    );
  });
  await page.waitForLoadState('networkidle');

  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));

  await expect(page.locator('[data-rsvp]')).toHaveCount(0);

  const wishBrand = page.locator('[data-bm-wish-brand]');
  await expect(wishBrand).toBeHidden();
  await page.locator('[data-wish-form] input[name="author"]').fill('Amina Auntie');
  await page.locator('[data-wish-form] textarea[name="message"]').fill('Warmest wishes by the sea.');
  await page.getByRole('button', { name: 'Leave a wish (demo)' }).click();
  await expect(page.locator('[data-wish-status]')).toContainText('Thank you');
  await expect(wishBrand).toBeVisible();
  await expect(wishBrand).toContainText('Z & D');
  await expect(wishBrand).toContainText('Made with Shubhavele');
  expect(requests).toEqual([]);

  // Zero horizontal overflow at 320, 360, 390, 768, 1440
  for (const [width, height] of [[320, 568], [360, 780], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images].map((img) => {
          img.loading = 'eager';
          return img.decode();
        }),
      );
    });
    const diff = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(diff, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }

  // Axe WCAG AA
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    const step = Math.ceil(window.innerHeight / 2);
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 80));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(600);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);

  expect(errors).toEqual([]);
});

test('keyboard open, skip link, replay, reduced-motion and no-JS keep content visible', async ({ browser }) => {
  // Skip link from cover
  const skipCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const skipPage = await skipCtx.newPage();
  await skipPage.goto(URL, { waitUntil: 'domcontentloaded' });
  await skipPage.locator('[data-cover-skip]').click();
  await expect(skipPage.locator('#details-title')).toBeFocused();
  await skipCtx.close();

  // Keyboard Enter opens cover immediately
  const kbCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const kbPage = await kbCtx.newPage();
  await kbPage.goto(URL, { waitUntil: 'domcontentloaded' });
  await kbPage.locator('[data-bm-cover-open]').focus();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(kbPage.locator('[data-bm-cover]')).toBeHidden();
  await expect(kbPage.locator('#invite-title')).toBeFocused();
  await kbPage.keyboard.press('Tab');
  await expect(kbPage.locator('[data-bm-bloom-stage]')).toBeFocused();
  await kbPage.keyboard.press('Tab');
  await expect(kbPage.getByRole('button', { name: 'View event details' })).toBeFocused();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('#details-title')).toBeFocused();

  // Replay restores cover
  const replay = kbPage.getByRole('button', { name: 'Replay bloom' });
  await expect(replay).toHaveAttribute('aria-controls', 'blush-bloom-cover');
  await replay.press('Enter');
  await expect(kbPage.locator('#blush-bloom-cover')).toBeVisible();
  await expect(kbPage.locator('[data-bm-cover-open]')).toBeFocused();
  expect(await kbPage.evaluate(() => window.scrollY)).toBe(0);
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('#invite-title')).toBeFocused();
  await expect(kbPage.locator('#invite-title')).toBeInViewport();
  await kbCtx.close();

  // Reduced motion opens immediately
  const rmCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(URL);
  await expect(rmPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(rmPage.locator('[data-bm-cover]')).toBeHidden();
  await rmPage.getByRole('button', { name: 'Replay bloom' }).click();
  await expect(rmPage.locator('#blush-bloom-cover')).toBeVisible();
  await expect(rmPage.locator('[data-bm-cover-open]')).toBeFocused();
  await rmPage.keyboard.press('Enter');
  await expect(rmPage.locator('#blush-bloom-cover')).toBeHidden();
  await rmCtx.close();

  // No-JS renders full content immediately
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const noJsPage = await noJsCtx.newPage();
  await noJsPage.goto(URL);
  await expect(noJsPage.getByRole('heading', { level: 1 })).toHaveText('Zara Sheikh & Dev Malhotra');
  await expect(noJsPage.getByRole('heading', { name: 'Saturday Programme' })).toBeVisible();
  await expect(noJsPage.getByRole('link', { name: 'Get directions' })).toBeVisible();
  await noJsCtx.close();
});

test('rose artwork frames both names, date, venue and action on the first screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(URL);
  for (const [width, height, artwork] of [
    [320, 568, 'roses-tall'],
    [390, 844, 'roses-tall'],
    [768, 1024, 'roses-square'],
    [1440, 900, 'roses'],
    [1920, 963, 'roses'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const paper = page.locator('.bm-paper img');
    await expect.poll(() => paper.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('/' + artwork + '.webp');
    await paper.evaluate((img: HTMLImageElement) => img.decode());
    const names = page.locator('#invite-title span');
    await expect(names).toHaveText(['Zara Sheikh', 'Dev Malhotra']);
    for (const name of await names.all()) {
      const lines = await name.evaluate(node => node.clientHeight / parseFloat(getComputedStyle(node).lineHeight));
      expect(lines, 'name wraps at ' + width).toBeLessThan(1.1);
    }
    await expect(page.locator('.bm-hero-sub')).toContainText('Saturday, 5 June 2027');
    await expect(page.locator('.bm-hero-sub')).toContainText('The Ivory Lawn, Mumbai');
    await expect(page.getByRole('button', { name: 'View event details' })).toBeInViewport({ ratio: 1 });
  }
});

test('editing and restoring the invitation keeps both names, monogram and directions in sync', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(URL);
  await page.getByText('Try your own details').click();
  const form = page.locator('[data-edit]');
  await form.locator('[name="title"]').fill('Amrita Kapoor & Rohan Joshi');
  await form.locator('[name="venue"]').fill('Garden House, Mumbai');
  await form.locator('[name="date"]').fill('2028-02-29T18:00');
  await form.getByText('Update preview').click();
  await expect(page.locator('#invite-title span')).toHaveText(['Amrita Kapoor', 'Rohan Joshi']);
  await expect(page.locator('.bm-hero-sub')).toContainText('29 February 2028');
  await expect(page.locator('[data-preview-venue]')).toHaveText('Garden House, Mumbai');
  await expect(page.locator('#venue [data-event-venue]')).toHaveText('Garden House, Mumbai');
  await expect(page.locator('[data-directions]')).toHaveAttribute('href', /Garden%20House%2C%20Mumbai/);
  await page.getByText('Replay bloom').click();
  await expect(page.locator('[data-bm-cover-monogram]')).toHaveText('A & R');
  await page.locator('[data-bm-cover-open]').click();
  await form.getByText('Restore demo values').click();
  await expect(page.locator('#invite-title span')).toHaveText(['Zara Sheikh', 'Dev Malhotra']);
  await expect(page.locator('[data-preview-venue]')).toHaveText('The Ivory Lawn, Mumbai');
  await expect(page.locator('[data-bm-cover-monogram]')).toHaveText('Z & D');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('scroll opens and closes the garden rose and takes the sea link from day to night', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(URL);
  await page.locator('[data-bm-cover-open]').click();
  const place = async (selector: string, fraction: number) => {
    await page.locator(selector).evaluate((element, offset) => {
      const top = scrollY + element.getBoundingClientRect().top - innerHeight * offset;
      window.scrollTo({ top, behavior: 'instant' });
    }, fraction);
  };
  const garden = page.locator('.bm-garden');
  const opening = () => garden.evaluate(el => Number(getComputedStyle(el).getPropertyValue('--open')));
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  const dusk = page.locator('.bm-dusk');
  await place('.bm-intro', .72);
  await expect.poll(opening).toBeLessThan(.05);
  if (webgl) await expect(garden.locator('canvas')).toBeVisible();
  await place('.bm-occasion', .18);
  await expect.poll(opening).toBeGreaterThan(.9);
  await place('.bm-sea', .96);
  await expect.poll(() => dusk.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(.02);
  await place('.bm-sea', .1);
  await expect(dusk).toHaveCSS('opacity', '1');
  await place('.bm-intro', .72);
  await expect.poll(opening).toBeLessThan(.05);
  await expect(dusk).toHaveCSS('opacity', '0');

  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect(garden.locator('canvas')).toBeHidden();
  await expect(garden.locator('img')).toBeVisible();
  await expect(page.locator('[data-bm-petal-canvas]')).toBeHidden();
  await place('.bm-sea', .1);
  await expect(dusk).toHaveCSS('opacity', '0.48');
  await page.getByRole('button', { name: 'Resume motion' }).press('Enter');
  await expect(dusk).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-bm-petal-canvas]')).toBeVisible();
});

test('the engraved rose and still bloom work without WebGL and follow motion preference changes', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(kind: string, ...args: unknown[]) {
        return kind === 'webgl2' ? null : Reflect.apply(getContext, this, [kind, ...args]);
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(URL);
  await expect(page.locator('.bm-bloom-stage > svg').first()).toBeVisible();
  await page.locator('[data-cover-skip]').click();
  const poster = page.locator('.bm-garden img');
  await poster.scrollIntoViewIfNeeded();
  await expect(poster).toBeVisible();
  await expect(poster).toHaveJSProperty('naturalWidth', 640);
  await expect(page.locator('.bm-model.is-ready')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.bm-motion')).toBeHidden();
  await expect(page.locator('[data-bm-petal-canvas]')).toBeHidden();
  await expect(page.locator('[data-event-date]').first()).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.bm-motion')).toBeVisible();
  await expect(poster).toBeVisible();
});

test('scroll links all six scenes in both directions and pause releases the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  await page.locator('[data-bm-cover-open]').click();
  await page.evaluate(() => document.fonts.ready);
  const stage = page.locator('.bm-passage');
  // offsetTop changes while a section is sticky. Use the same absolute
  // destinations on the return trip so both poses refer to the same pixels.
  const tops = await page.locator('[data-bm-page]').evaluateAll(nodes =>
    Object.fromEntries(nodes.map(el => [el.getAttribute('data-bm-page')!, (el as HTMLElement).offsetTop])),
  );
  const scenes = ['letter', 'sky', 'aisle', 'portrait', 'envelope', 'signature'];
  const visit = async (scene: string) => {
    const next = page.locator(`[data-bm-page="${scene}"]`);
    await page.evaluate(top => {
      scrollTo({ top: top - innerHeight * .46, behavior: 'instant' });
    }, tops[scene]);
    await expect(stage).toHaveAttribute('data-passage', scene);
    await expect(page.locator('[data-departing]')).toHaveCount(1);
    await expect(next).toHaveAttribute('data-arriving', scene);
    await expect(next).toHaveCSS('pointer-events', 'none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    if (scene === 'sky' || scene === 'aisle') {
      const width = await next.locator('.bm-horizon, .bm-arch').evaluate(el => el.getBoundingClientRect().width);
      expect(width).toBeGreaterThan(340);
    }
  };

  await visit('letter');
  const ring = stage.locator('.bm-bands');
  await expect(ring).toBeInViewport();
  const pose = await ring.evaluate(el => el.getAttribute('style'));
  if (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    await expect(ring.locator('canvas')).toHaveClass(/is-ready/);
  }
  for (const scene of scenes.slice(1)) await visit(scene);
  for (const scene of scenes.slice(0, -1).reverse()) await visit(scene);
  expect(await ring.evaluate(el => el.getAttribute('style'))).toBe(pose);
  const letterY = () => page.locator('#details').evaluate(el => el.getBoundingClientRect().top);
  expect(Math.abs(await letterY())).toBeLessThan(2);
  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect(stage).toBeHidden();
  await expect(page.locator('[data-arriving], [data-departing], [data-bm-obscured]')).toHaveCount(0);
  expect(await letterY()).toBeGreaterThan(350);
  await page.getByRole('button', { name: 'Resume motion' }).click();
  await expect(stage).toHaveAttribute('data-passage', 'letter');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(stage).toBeHidden();
  await expect(page.locator('[data-arriving], [data-departing], [data-bm-obscured]')).toHaveCount(0);
});

test('keyboard focus brings directions out from behind the venue reveal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(URL);
  await page.locator('[data-bm-cover-open]').press('Enter');
  await page.locator('#venue').evaluate((el: HTMLElement) => {
    scrollTo({ top: el.offsetTop - innerHeight / 2, behavior: 'instant' });
  });
  await expect(page.locator('.bm-passage')).toHaveAttribute('data-passage', 'aisle');
  const directions = page.locator('#venue [data-directions]');
  await directions.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await expect(directions).toBeFocused();
  await expect(directions).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.bm-venue-copy')).toHaveCSS('opacity', '1');
  await expect(directions).toHaveCSS('pointer-events', 'auto');
});

test('pinned scenes stay still between animation frames when a scroll reverses', async ({ page }) => {
  for (const [width, height] of [[320, 568], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto(URL);
    await page.locator('[data-bm-cover-open]').click();
    const tops = await page.locator('[data-bm-page]').evaluateAll(async pages => {
      await document.fonts.ready;
      return pages.slice(1).map(el => (el as HTMLElement).offsetTop);
    });
    expect(tops).toHaveLength(6);
    for (const [index, top] of tops.entries()) {
      await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), top - height * .44);
      const next = page.locator('[data-bm-page]').nth(index + 1);
      await expect(next).toHaveAttribute('data-arriving', /.+/);
      // Read synchronously before JS can compensate for a scroll. The
      // compositor must hold both edges even if a frame runs late.
      const drift = await next.evaluate(incoming => {
        const outgoing = document.querySelector('[data-departing]')!;
        const start = incoming.getBoundingClientRect().top;
        const y = scrollY;
        let error = 0;
        for (const delta of [17, -24, 34, -5, 0]) {
          scrollTo({ top: y + delta, behavior: 'instant' });
          error = Math.max(error, Math.abs(scrollY - y - delta),
            Math.abs(outgoing.getBoundingClientRect().bottom - innerHeight),
            Math.abs(incoming.getBoundingClientRect().top - start));
        }
        return error;
      });
      expect(drift, `boundary ${index + 1} at ${width}px`).toBeLessThan(1);
    }
  }
});

test('fast wheel input leaves time for a reveal and can reverse without queuing scenes', async ({ page }) => {
  const height = 844;
  await page.setViewportSize({ width: 390, height });
  const start = new Date('2027-01-02T06:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 5000));
  await page.goto(URL);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-bm-cover-open]').evaluate((el: HTMLElement) => el.click());
  await page.clock.runFor(1800);

  // Freeze only the animation clock. Chromium still scrolls the actual
  // document immediately and dispatches its own wheel and scroll events.
  const wheel = async (delta: number) => {
    const y = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, delta);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(y + delta);
  };
  const pinned = page.locator('[data-departing], [data-arriving], [data-bm-hold]');
  const stage = page.locator('.bm-passage');
  const ring = stage.locator('.bm-bands');
  const arrival = () => page.locator('#details').evaluate((node: HTMLElement) =>
    Number(node.style.getPropertyValue('--arrive')));
  await wheel(height);
  await page.clock.runFor(500);
  await expect(stage).toHaveAttribute('data-passage', 'letter');
  await expect(ring).toHaveCSS('opacity', '1');
  expect(await arrival()).toBe(0);
  await page.clock.runFor(275);
  expect(await arrival()).toBeGreaterThan(0);
  expect(await arrival()).toBeLessThan(1);
  await page.clock.runFor(825);
  await expect(pinned).toHaveCount(0);

  await wheel(-height);
  await page.clock.runFor(380);
  await expect(ring).toHaveCSS('opacity', '1');
  await wheel(height);
  await page.clock.runFor(480);
  expect(await arrival()).toBe(1);
  await page.clock.runFor(900);
  await expect(pinned).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(height);

  // Overshoot the closing scene. The footer must wait for the ring,
  // then land at exactly the position requested by the wheel.
  await page.locator('#closing').evaluate((el: HTMLElement) => new Promise<void>(resolve => {
    window.addEventListener('scroll', () => resolve(), { once: true });
    scrollTo({ top: el.offsetTop - innerHeight, behavior: 'instant' });
  }));
  await page.clock.runFor(80);
  await wheel(height + 80);
  await page.clock.runFor(500);
  await expect(stage).toHaveAttribute('data-passage', 'signature');
  const footerTop = () => page.locator('.bm-footer').evaluate(el => el.getBoundingClientRect().top);
  expect(Math.abs(await footerTop() - height)).toBeLessThan(1);
  await page.clock.runFor(1100);
  expect(Math.abs(await footerTop() - (height - 80))).toBeLessThan(1);
  await expect(pinned).toHaveCount(0);

  // A multi-screen fling must not show a later section through the cover.
  await wheel(-await page.evaluate(() => scrollY));
  await page.clock.runFor(2100);
  await expect(pinned).toHaveCount(0);
  await wheel(height * 3);
  await page.clock.runFor(32);
  await expect(stage).toHaveAttribute('data-passage', 'letter');
  await expect(page.locator('#programme')).toHaveCSS('opacity', '0');
  await page.clock.runFor(1900);
  await expect(stage).toHaveAttribute('data-passage', 'aisle');
  await expect(page.locator('#programme')).toHaveCSS('opacity', '1');
});

test('the desktop rose glides with the letter and stays continuous at both handoffs', async ({ page }) => {
  const height = 963;
  await page.setViewportSize({ width: 1917, height });
  await page.goto(URL);
  await page.locator('[data-bm-cover-open]').click();
  await page.evaluate(() => document.fonts.ready);

  const samples = await page.evaluate(async () => {
    const rose = document.querySelector<HTMLElement>('.bm-garden')!;
    const start = document.querySelector<HTMLElement>('#details')!.offsetTop;
    const end = document.querySelector<HTMLElement>('#programme')!.offsetTop - innerHeight;
    const center = () => {
      const rect = rose.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };
    const stops = Array.from({ length: 9 }, (_, i) => Math.round(start + (end - start) * i / 8));
    const positions = [start - 1, ...stops, end + 1];
    const frames = [];
    for (const top of [...positions, ...positions.slice().reverse()]) {
      scrollTo({ top, behavior: 'instant' });
      // Check for a one-frame jump before the motion handler can run.
      const before = center();
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      frames.push({ before, after: center() });
    }
    return frames;
  });

  const forward = samples.slice(0, samples.length / 2);
  const backward = samples.slice(forward.length).reverse();
  expect(Math.abs(forward[0].after - height / 2)).toBeLessThan(1);
  for (let i = 0; i < forward.length; i++) {
    expect(Math.abs(forward[i].after - backward[i].after)).toBeLessThan(1);
    if (!i) continue;
    const step = forward[i - 1].after - forward[i].after;
    if (i === 1 || i === forward.length - 1) {
      expect(Math.abs(step)).toBeLessThan(1);
    } else {
      expect(step).toBeGreaterThan(2);
      expect(step).toBeLessThan(height * .03);
    }
  }
  for (let i = 1; i < samples.length; i++) {
    expect(Math.abs(samples[i].before - samples[i - 1].after)).toBeLessThan(1);
  }
});

test('the closing rose and footer move together without snapping back after a wheel gesture', async ({ page }) => {
  const start = new Date('2027-01-02T06:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(+start + 5000));
  for (const [width, height] of [[1917, 963], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(URL);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-bm-cover-open]').evaluate((el: HTMLElement) => el.click());
    await page.clock.runFor(1800);

    const end = await page.locator('.bm-main').evaluate(async main => {
      const y = Math.round(main.getBoundingClientRect().bottom + scrollY - innerHeight);
      await new Promise<void>(resolve => {
        window.addEventListener('scroll', () => resolve(), { once: true });
        scrollTo({ top: y - 65, behavior: 'instant' });
      });
      return y;
    });
    await page.clock.runFor(80);
    const position = () => page.evaluate(() => ({
      rose: document.querySelector('.bm-mark')!.getBoundingClientRect().top,
      bottom: document.querySelector('#closing')!.getBoundingClientRect().bottom,
      footer: document.querySelector('.bm-footer')!.getBoundingClientRect().top,
    }));
    const initial = await position();
    for (const offset of [20, 115, -65]) {
      const before = await position();
      const delta = end + offset - await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, delta);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(end + offset);
      // Native scrolling must not expose the footer before the next frame.
      let last = await position();
      expect(Math.abs(last.rose - before.rose)).toBeLessThan(1);
      for (const ms of [32, 64, 80, 100, 160, 240, 400]) {
        await page.clock.runFor(ms);
        const current = await position();
        expect((last.rose - current.rose) * Math.sign(delta)).toBeGreaterThanOrEqual(-.5);
        expect(Math.abs(current.bottom - current.rose - (initial.bottom - initial.rose))).toBeLessThan(1);
        if (current.footer < height) expect(Math.abs(current.footer - current.bottom)).toBeLessThan(1);
        last = current;
      }
      expect(Math.abs(initial.rose - last.rose - Math.max(0, offset))).toBeLessThan(1);
      expect(await page.evaluate(() => scrollY)).toBe(end + offset);
    }
  }
});
