import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { inflateSync } from 'node:zlib';

const URL = '/invitations/classic-ivory/';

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

test('auto-opens within 15s (sampled at 0/5/10/15s) with ink-draw printing and fits 1280x800', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  const scene = page.locator('[data-scene]');
  const cover = page.locator('[data-ci-cover]');

  // t = 0s: broadsheet cover visible, printing masthead/ink-draw, not yet opened
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);
  const closedShot = await page.screenshot();

  // Wait up to t = 5s: still closed while printing completes
  await page.waitForTimeout(4800);
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);

  // Auto-open fires (~6.2s): cover sheet turns on left spine over 900ms
  await page.waitForFunction(
    () => document.querySelector('[data-scene]')?.classList.contains('opened'),
    null,
    { timeout: 6000 },
  );
  await page.waitForTimeout(350);
  const midShot = await page.screenshot();
  expect(diffPngPct(closedShot, midShot)).toBeGreaterThan(1.0);

  // t = 10s: fully open, cover hidden
  await page.waitForTimeout(3800);
  await expect(scene).toHaveClass(/opened/);
  await expect(cover).toBeHidden();

  // t = 15s: stays open, hero headline, subtitle, primary action and visual fit 1280x800
  await page.waitForTimeout(5000);
  await expect(scene).toHaveClass(/opened/);
  const heroFit = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!.getBoundingClientRect();
    const sub = document.querySelector('.ci-hero-sub')!.getBoundingClientRect();
    const openBtn = document.querySelector('[data-open]')!.getBoundingClientRect();
    const visual = document.querySelector('#opening-scene')!.getBoundingClientRect();
    return {
      h1Bottom: h1.bottom,
      subBottom: sub.bottom,
      btnBottom: openBtn.bottom,
      visualBottom: visual.bottom,
    };
  });
  expect(heroFit.h1Bottom).toBeLessThanOrEqual(800);
  expect(heroFit.subBottom).toBeLessThanOrEqual(800);
  expect(heroFit.btnBottom).toBeLessThanOrEqual(800);
  expect(heroFit.visualBottom).toBeLessThanOrEqual(800);
  expect(errors).toEqual([]);
});

test('390px masthead monogram + ticking countdown, drag corner peel, scroll turns pages, stained-glass drift >1%', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Cover monogram visible at 390px with zero scroll
  const coverMono = await page.locator('[data-ci-cover-monogram]').boundingBox();
  expect(coverMono).not.toBeNull();
  expect(coverMono!.y).toBeGreaterThanOrEqual(0);
  expect(coverMono!.y + coverMono!.height).toBeLessThanOrEqual(844);

  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });
  await expect(page.locator('[data-ci-cover]')).toBeHidden();

  // Masthead monogram visible in the first viewport; Round A puts the countdown in Save the Date.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const heroMono = page.locator('[data-ci-hero-monogram]');
  await expect(heroMono).toBeVisible();
  await expect(heroMono).toHaveText('S & D');
  const heroMonoBox = await heroMono.boundingBox();
  expect(heroMonoBox).not.toBeNull();
  expect(heroMonoBox!.y).toBeGreaterThanOrEqual(0);
  expect(heroMonoBox!.y + heroMonoBox!.height).toBeLessThanOrEqual(844);

  const saveTheDate = page.getByRole('region', { name: 'Save the date', exact: true });
  const timer = saveTheDate.getByRole('timer', { name: 'Countdown to the wedding' });
  await timer.scrollIntoViewIfNeeded();
  await expect(timer).toBeInViewport();
  const seconds = timer.locator('[data-cd-secs]');
  await expect(seconds).toHaveText(/^\d{2}$/);
  const sec1 = await seconds.textContent();
  await expect.poll(() => seconds.textContent()).not.toBe(sec1);
  await expect(seconds).toHaveText(/^\d{2}$/);

  // Desktop: Drag corner peel & book-flip (1:1 track, spring back, full peel to Reception, mid-turn interrupt)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);

  const stage = page.locator('[data-ci-folio-stage]');
  const book = page.locator('[data-ci-folio-book]');
  const leaf = page.locator('[data-ci-leaf]');
  const under = page.locator('[data-ci-under]');
  const stageBox = (await stage.boundingBox())!;
  const bookBox = (await book.boundingBox())!;

  // Use the visible book, not the figure's caption, as the pointer hit target.
  const startX = bookBox.x + bookBox.width * 0.82;
  const startY = bookBox.y + bookBox.height * 0.78;
  const hitVisibleBook = () => book.evaluate((el, { x, y }) => {
    const hit = document.elementFromPoint(x, y);
    return !!hit && el.contains(hit);
  }, { x: startX, y: startY });
  await expect.poll(hitVisibleBook).toBe(true);

  // 25% drag peeks ~-45deg, then springs back to 0 on release
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // Slow peek drag: pause between steps so the release velocity stays
  // low. A fast flick projects past -90 and flips to -180 (Apple
  // projection in finishDrag); a peek must spring back to 0.
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(startX - (stageBox.width * 0.25 * i) / 8, startY);
    await page.waitForTimeout(40);
  }
  const peekAngle = Number(await leaf.getAttribute('data-leaf-angle'));
  expect(peekAngle).toBeLessThan(-25);
  expect(peekAngle).toBeGreaterThan(-70);
  await page.mouse.up();
  await page.waitForTimeout(650);
  const springBackAngle = Number(await leaf.getAttribute('data-leaf-angle'));
  expect(Math.abs(springBackAngle)).toBeLessThan(3);

  // The visible folio uses arrow keys; Round A hides the legacy hero flip button.
  await expect(stage).toHaveAccessibleName(/Right Arrow/);
  await stage.press('ArrowRight');
  await page.waitForTimeout(950);
  const openAngle = Number(await leaf.getAttribute('data-leaf-angle'));
  expect(openAngle).toBeLessThan(-170);
  await expect(under).toHaveAttribute('aria-hidden', 'false');
  await expect(under).toContainText('Reception');
  await expect(under).toContainText('The Harbour View Hall, Kochi');
  await expect(book).toHaveAttribute('data-book-open', 'true');

  // Freeze JS time only while coordinating native input across the live turn.
  // Otherwise Playwright round trips can finish the 500ms turn before mousedown.
  const turnClock = new Date();
  await page.clock.install({ time: turnClock });
  await page.clock.pauseAt(new Date(turnClock.getTime() + 10000));
  await stage.press('ArrowLeft');
  await page.clock.runFor(220);
  // Grab mid-flight and drag back toward open (-180) with no jump.
  const midAngle = Number(await leaf.getAttribute('data-leaf-angle'));
  expect(midAngle).toBeLessThan(-10);
  expect(midAngle).toBeGreaterThan(-175);
  await expect.poll(hitVisibleBook).toBe(true);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await expect(stage).toHaveAttribute('data-dragging', 'true');
  expect(Number(await leaf.getAttribute('data-leaf-angle'))).toBe(midAngle);
  await page.mouse.move(startX - stageBox.width * 0.4, startY, { steps: 6 });
  const grabbedAngle = Number(await leaf.getAttribute('data-leaf-angle'));
  expect(grabbedAngle).toBeLessThan(midAngle);
  await page.mouse.up();
  await page.clock.resume();
  await page.waitForTimeout(650);

  // Ensure front page state is restored before keyboard test
  if (Number(await leaf.getAttribute('data-leaf-angle')) <= -90) {
    await stage.press('ArrowLeft');
    await page.waitForTimeout(650);
  }
  expect(Math.abs(Number(await leaf.getAttribute('data-leaf-angle')))).toBeLessThan(3);
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(950);
  expect(Number(await leaf.getAttribute('data-leaf-angle'))).toBeLessThan(-170);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(650);

  // Stained-glass canvas sits behind main content and changes >1% pixels over 2s
  const zOrder = await page.evaluate(() => {
    const canvas = Number(getComputedStyle(document.querySelector('[data-ci-stained-glass]')!).zIndex);
    const main = Number(getComputedStyle(document.querySelector('#main')!).zIndex);
    return { canvas, main };
  });
  expect(zOrder.canvas).toBeLessThan(zOrder.main);

  const shot1 = await page.screenshot();
  await page.waitForTimeout(2000);
  const shot2 = await page.screenshot();
  expect(diffPngPct(shot1, shot2)).toBeGreaterThan(1.0);

  // Scrolling turns broadsheet pages 1 -> 2 -> 3 and advances stained-glass bloom
  const bloomBefore = Number(await page.locator('[data-ci-stained-glass]').getAttribute('data-glass-bloom'));
  expect(bloomBefore).toBe(0);

  await page.locator('#programme').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await expect(page.locator('[data-ci-page="2"]')).toHaveAttribute('data-page-turned', 'true');
  const bloomMid = Number(await page.locator('[data-ci-stained-glass]').getAttribute('data-glass-bloom'));
  expect(bloomMid).toBeGreaterThan(0.15);

  await page.locator('#couple').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await expect(page.locator('[data-ci-page="3"]')).toHaveAttribute('data-page-turned', 'true');
  await expect(page.locator('#main')).toHaveAttribute('data-active-folio', '3');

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

  // Canonical line & single programme
  const saveTheDate = page.getByRole('region', { name: 'Save the date', exact: true });
  await saveTheDate.locator('summary', { hasText: 'Reveal the date' }).click();
  const eventDate = saveTheDate.locator('[data-event-date]');
  await expect(eventDate).toBeVisible();
  await expect(eventDate).toContainText('Sunday, 25 April 2027');
  await expect(eventDate).toContainText('11:00 AM IST');
  const venue = "St. Mary's Church, Kochi";
  await expect(saveTheDate.locator('[data-event-venue]')).toBeVisible();
  await expect(saveTheDate.locator('[data-event-venue]')).toContainText(venue);
  const venueGuide = page.getByRole('region', { name: 'Venue and Guest Guide', exact: true });
  await expect(venueGuide.locator('[data-event-venue]')).toBeVisible();
  await expect(venueGuide.locator('[data-event-venue]')).toContainText(venue);

  const programme = page.locator('#programme');
  await expect(programme.locator('.ci-programme-row')).toHaveCount(2);
  await expect(programme).toContainText('Holy Matrimony');
  await expect(programme).toContainText('Sun 25 Apr 2027');
  await expect(programme).toContainText('11:00 AM IST');
  await expect(programme).toContainText('ivory & gold');
  await expect(programme).toContainText('Reception');
  await expect(programme).toContainText('7:00 PM IST');
  await expect(programme).toContainText('The Harbour View Hall, Kochi');
  await expect(programme).toContainText('pastel & gold');

  // English-only & no banned phrases
  await expect(page.locator('[data-lang-toggle]')).toHaveCount(0);
  const bodyLower = (await page.locator('body').innerText()).toLowerCase();
  expect(bodyLower).not.toContain('elegant celebration');
  expect(bodyLower).not.toContain('a day to remember');

  // Share preview metadata
  const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
  const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
  const ogImg = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogTitle).toContain('Sarah Thomas & David Mathew');
  expect(ogTitle).toContain('Shubhavele');
  expect(ogDesc).toBeTruthy();
  expect(ogImg).toContain('/art/classic-ivory.webp');

  // No top bar, single music FAB 46x46, single footer share + branding
  await expect(page.locator('header.site-header')).toHaveCount(0);
  const musicFab = page.locator('[data-ci-music-fab]');
  await expect(musicFab).toBeVisible();
  const fabBox = (await musicFab.boundingBox())!;
  expect(Math.round(fabBox.width)).toBe(46);
  expect(Math.round(fabBox.height)).toBe(46);

  await musicFab.click();
  await expect(musicFab).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('audio')).toHaveJSProperty('loop', true);
  await expect(page.locator('audio')).toHaveJSProperty('volume', 0.35);
  await musicFab.click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);

  const footer = page.locator('.ci-footer');
  await expect(footer.getByRole('link', { name: 'Made with Shubhavele' })).toHaveAttribute('href', '/');
  await expect(footer.getByRole('link', { name: 'invitation@bhaivatech.com' })).toBeVisible();
  await expect(footer.getByRole('link', { name: '+91 88613 31340' })).toBeVisible();
  await expect(footer.getByRole('button', { name: 'Share demo link' })).toHaveCount(1);
  await expect(footer.getByRole('link', { name: 'Browse more invitations' })).toHaveAttribute('href', '/#collection');

  // Wish confirmation show monogram + Made with Shubhavele with zero network requests
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((img) => {
      img.loading = 'eager';
      return img.decode().catch(() => {});
    }));
  });
  await page.waitForLoadState('networkidle');

  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));

  await expect(page.locator('[data-rsvp]')).toHaveCount(0);

  const wishBrand = page.locator('[data-ci-wish-brand]');
  await expect(wishBrand).toBeHidden();
  await page.locator('[data-wish-form] input[name="author"]').fill('Thomas Uncle');
  await page.locator('[data-wish-form] textarea[name="message"]').fill('God bless you both.');
  await page.getByRole('button', { name: 'Leave a wish (demo)' }).click();
  await expect(page.locator('[data-wish-status]')).toContainText('Thank you');
  await expect(wishBrand).toBeVisible();
  await expect(wishBrand).toContainText('S & D');
  await expect(wishBrand).toContainText('Made with Shubhavele');
  expect(requests).toEqual([]);

  // Zero horizontal overflow at 320, 360, 390, 768, 1440
  for (const [width, height] of [[320, 568], [360, 780], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode();
      }));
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
  await page.waitForTimeout(800);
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
  await kbPage.locator('[data-ci-cover-open]').focus();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(kbPage.locator('[data-ci-cover]')).toBeHidden();
  await expect(kbPage.getByRole('heading', { level: 1 })).toBeFocused();

  // Replay restores cover
  const replay = kbPage.getByRole('button', { name: 'Replay opening' });
  await expect(replay).toBeVisible();
  await expect(replay).toHaveAttribute('aria-controls', 'classic-ivory-cover');
  await replay.focus();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('[data-ci-cover]')).toBeVisible();
  await expect(kbPage.locator('[data-ci-cover-open]')).toBeFocused();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.getByRole('heading', { level: 1 })).toBeFocused();
  await kbCtx.close();

  // Reduced motion opens immediately with instant reception flip
  const rmCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(URL);
  await expect(rmPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(rmPage.locator('[data-ci-cover]')).toBeHidden();
  await rmPage.getByRole('button', { name: 'Replay opening' }).click();
  await expect(rmPage.locator('[data-ci-cover]')).toBeVisible();
  await expect(rmPage.locator('[data-ci-cover-open]')).toBeFocused();
  await rmPage.keyboard.press('Enter');
  await expect(rmPage.locator('[data-ci-cover]')).toBeHidden();
  await rmPage.getByRole('group', { name: /^Broadsheet front page/ }).press('ArrowRight');
  await expect(rmPage.locator('[data-ci-under]')).toHaveAttribute('aria-hidden', 'false');
  await rmCtx.close();

  // No-JS renders full content immediately
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const noJsPage = await noJsCtx.newPage();
  await noJsPage.goto(URL);
  await expect(noJsPage.getByRole('heading', { level: 1 })).toHaveText('Sarah Thomas & David Mathew');
  await expect(noJsPage.getByRole('heading', { name: 'Sunday Programme' })).toBeVisible();
  await expect(noJsPage.getByRole('link', { name: 'Get directions' })).toBeVisible();
  await noJsCtx.close();
});
test('Classic Ivory keyboard cover hands focus to the visible invitation heading', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: {width: 390, height: 844} });
  try {
    const page = await ctx.newPage();
    await page.goto(URL, {waitUntil: 'domcontentloaded'});
    const cover = page.locator('[data-ci-cover-open]');
    await cover.focus();
    await expect(cover).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ci-cover]')).toBeHidden();
    const title = page.getByRole('heading', {level: 1, name: 'Sarah Thomas & David Mathew'});
    await expect(title).toBeVisible();
    await expect(title).toBeFocused();
  } finally {
    await ctx.close();
  }
});
