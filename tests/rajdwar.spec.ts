import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { inflateSync } from 'node:zlib';

const URL = '/invitations/rajdwar/';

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

test('auto-opens within 15s (sampled at 0/5/10/15s) with CSS 3D palace gates and fits 1280x800', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  const scene = page.locator('[data-scene]');
  const cover = page.locator('[data-rj-cover]');

  // t = 0s: gate cover visible, keystone monogram visible, not yet opened
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);
  const closedShot = await page.screenshot();

  // Wait toward t ~ 4.5s: still closed while unlatch glow progresses
  await page.waitForTimeout(3600);
  await expect(cover).toBeVisible();
  await expect(scene).not.toHaveClass(/opened/);

  // Auto-open fires (~6.4s): gates swing open in CSS 3D over 1000ms
  await page.waitForFunction(
    () => document.querySelector('[data-scene]')?.classList.contains('opened'),
    null,
    { timeout: 6000 },
  );
  await page.waitForTimeout(380);
  const midShot = await page.screenshot();
  expect(diffPngPct(closedShot, midShot)).toBeGreaterThan(1.0);

  // t = 10s: fully open, cover hidden
  await page.waitForTimeout(3800);
  await expect(scene).toHaveClass(/opened/);
  await expect(cover).toBeHidden();

  // t = 15s: stays open, hero headline, subtitle, canonical line, primary CTA and gate visual fit 1280x800
  await page.waitForTimeout(5000);
  await expect(scene).toHaveClass(/opened/);
  const heroFit = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!.getBoundingClientRect();
    const sub = document.querySelector('.rj-hero-sub')!.getBoundingClientRect();
    const canonical = document.querySelector('.rj-hero-canonical')!.getBoundingClientRect();
    const openBtn = document.querySelector('[data-open]')!.getBoundingClientRect();
    const visual = document.querySelector('#opening-scene')!.getBoundingClientRect();
    return {
      h1Bottom: h1.bottom,
      subBottom: sub.bottom,
      canonicalBottom: canonical.bottom,
      btnBottom: openBtn.bottom,
      visualBottom: visual.bottom,
    };
  });
  expect(heroFit.h1Bottom).toBeLessThanOrEqual(800);
  expect(heroFit.subBottom).toBeLessThanOrEqual(800);
  expect(heroFit.canonicalBottom).toBeLessThanOrEqual(800);
  expect(heroFit.btnBottom).toBeLessThanOrEqual(800);
  expect(heroFit.visualBottom).toBeLessThanOrEqual(800);
  expect(errors).toEqual([]);
});

test('390px keystone monogram + countdown, drag gate doors >30deg, scroll walk-through & ambient motion >1%', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Cover keystone monogram visible at 390px with zero scroll
  const coverMono = await page.locator('[data-rj-cover-monogram]').boundingBox();
  expect(coverMono).not.toBeNull();
  expect(coverMono!.y).toBeGreaterThanOrEqual(0);
  expect(coverMono!.y + coverMono!.height).toBeLessThanOrEqual(844);

  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });
  await expect(page.locator('[data-rj-cover]')).toBeHidden();

  // Hero keystone monogram + live countdown visible in first viewport with ZERO scrolling at 390px
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const heroMono = page.locator('[data-rj-hero-monogram]');
  await expect(heroMono).toBeVisible();
  await expect(heroMono).toHaveText('R & A');
  const heroMonoBox = await heroMono.boundingBox();
  expect(heroMonoBox).not.toBeNull();
  expect(heroMonoBox!.y).toBeGreaterThanOrEqual(0);
  expect(heroMonoBox!.y + heroMonoBox!.height).toBeLessThanOrEqual(844);

  const cdBox = await page.locator('.rj-countdown').boundingBox();
  expect(cdBox).not.toBeNull();
  expect(cdBox!.y).toBeGreaterThan(heroMonoBox!.y);
  const sec1 = await page.locator('[data-cd-secs]').textContent();
  await page.waitForTimeout(1250);
  const sec2 = await page.locator('[data-cd-secs]').textContent();
  expect(sec1).toMatch(/^\d{2}$/);
  expect(sec2).toMatch(/^\d{2}$/);
  expect(sec2).not.toBe(sec1);

  // Desktop: Drag gate doors wider (>30 deg rotation change), button toggle, and keyboard ArrowRight/ArrowLeft
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);

  const stage = page.locator('[data-rj-gate-stage]');
  const frame = page.locator('[data-rj-gate-frame]');
  const startAngle = Number(await frame.getAttribute('data-gate-angle'));
  expect(startAngle).toBeCloseTo(66, 0);

  const stageBox = (await stage.boundingBox())!;
  const dragStartX = stageBox.x + stageBox.width * 0.65;
  const dragY = stageBox.y + stageBox.height * 0.52;
  await page.mouse.move(dragStartX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragStartX + stageBox.width * 0.35, dragY, { steps: 10 });
  const draggedAngle = Number(await frame.getAttribute('data-gate-angle'));
  expect(draggedAngle - startAngle).toBeGreaterThan(30);
  await page.mouse.up();
  await page.waitForTimeout(650);
  const settledWideAngle = Number(await frame.getAttribute('data-gate-angle'));
  expect(settledWideAngle).toBeGreaterThan(105);

  // Toggle back via button, then test keyboard ArrowRight/ArrowLeft
  const pushBtn = page.locator('[data-rj-push-doors]');
  await expect(pushBtn).toHaveAttribute('aria-pressed', 'true');
  await pushBtn.click();
  await page.waitForTimeout(650);
  expect(Number(await frame.getAttribute('data-gate-angle'))).toBeLessThan(75);

  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(650);
  expect(Number(await frame.getAttribute('data-gate-angle'))).toBeGreaterThan(105);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(650);
  expect(Number(await frame.getAttribute('data-gate-angle'))).toBeLessThan(75);

  // Sky canvas sits behind main content and ambient marigold petals change >1% pixels over 2s
  const zOrder = await page.evaluate(() => {
    const canvas = Number(getComputedStyle(document.querySelector('[data-rj-sky]')!).zIndex);
    const main = Number(getComputedStyle(document.querySelector('#main')!).zIndex);
    return { canvas, main };
  });
  expect(zOrder.canvas).toBeLessThan(zOrder.main);

  const shot1 = await page.screenshot();
  await page.waitForTimeout(2000);
  const shot2 = await page.screenshot();
  const ambientDiff = diffPngPct(shot1, shot2);
  expect(ambientDiff).toBeGreaterThan(1.0);

  // Scroll walk-through: gate frame recedes in CSS 3D, sky deepens dusk -> night, windows light up, rooms enter
  const sky = page.locator('[data-rj-sky]');
  expect(await sky.getAttribute('data-sky-phase')).toBe('dusk');
  expect(Number(await sky.getAttribute('data-lit-windows'))).toBe(0);

  await page.locator('#programme').scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  expect(Number(await frame.getAttribute('data-gate-recede'))).toBeGreaterThan(0.3);
  await expect(page.locator('[data-rj-room="0"]')).toHaveAttribute('data-room-entered', 'true');
  await expect(page.locator('[data-rj-room="1"]')).toHaveAttribute('data-room-entered', 'true');

  await page.locator('.rj-footer').scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  expect(await sky.getAttribute('data-sky-phase')).toBe('night');
  expect(Number(await sky.getAttribute('data-lit-windows'))).toBeGreaterThanOrEqual(7);

  expect(errors).toEqual([]);
});

test('canonical dates, single programme, branding, music FAB, RSVP/wishes, overflow at 320-1440, axe WCAG AA', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });

  // Canonical line & single programme
  await expect(page.locator('[data-event-date]')).toContainText('Saturday, 20 November 2027');
  await expect(page.locator('[data-event-date]')).toContainText('6:30 PM IST');
  await expect(page.locator('.rj-hero-canonical')).toContainText('Wedding');
  await expect(page.locator('.rj-hero [data-event-venue]')).toContainText('The Rajwada Heritage Palace, Jaipur');

  const programme = page.locator('#programme');
  await expect(programme.locator('.rj-room')).toHaveCount(3);
  await expect(programme).toContainText('Sangeet');
  await expect(programme).toContainText('Fri 19 Nov 2027');
  await expect(programme).toContainText('7:00 PM IST');
  await expect(programme).toContainText('royal blue & silver');
  await expect(programme).toContainText('Wedding');
  await expect(programme).toContainText('Sat 20 Nov 2027');
  await expect(programme).toContainText('6:30 PM IST');
  await expect(programme).toContainText('crimson & gold');
  await expect(programme).toContainText('Reception');
  await expect(programme).toContainText('8:30 PM IST');
  await expect(programme).toContainText('ivory & gold');

  // English-only & no banned phrases
  await expect(page.locator('[data-lang-toggle]')).toHaveCount(0);
  const bodyLower = (await page.locator('body').innerText()).toLowerCase();
  expect(bodyLower).not.toContain('elegant celebration');
  expect(bodyLower).not.toContain('a day to remember');

  // Share preview metadata
  const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
  const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
  const ogImg = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogTitle).toContain('Rajveer Singh Rathore & Anaya Shekhawat');
  expect(ogTitle).toContain('Shubhavele');
  expect(ogDesc).toBeTruthy();
  expect(ogImg).toContain('/art/rajdwar.webp');

  // No top bar, single music FAB 46x46, single footer share + branding
  await expect(page.locator('header.site-header')).toHaveCount(0);
  const musicFab = page.locator('[data-rj-music-fab]');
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

  const footer = page.locator('.rj-footer');
  await expect(footer.getByRole('link', { name: 'Made with Shubhavele' })).toHaveAttribute('href', '/');
  await expect(footer.getByRole('link', { name: 'invitation@bhaivatech.com' })).toBeVisible();
  await expect(footer.getByRole('link', { name: '+91 88613 31340' })).toBeVisible();
  await expect(footer.getByRole('button', { name: 'Share demo link' })).toHaveCount(1);
  await expect(footer.getByRole('link', { name: 'Browse more invitations' })).toHaveAttribute('href', '/#collection');

  // Wishes & RSVP confirmations show monogram + Made with Shubhavele with zero network requests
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

  const rsvpBrand = page.locator('[data-rj-rsvp-brand]');
  await expect(rsvpBrand).toBeHidden();
  await page.getByRole('button', { name: 'Confirm RSVP (demo)' }).click();
  await expect(page.locator('[data-rsvp-status]')).toContainText('Thank you');
  await expect(rsvpBrand).toBeVisible();
  await expect(rsvpBrand).toContainText('R & A');
  await expect(rsvpBrand).toContainText('Made with Shubhavele');

  const wishBrand = page.locator('[data-rj-wish-brand]');
  await expect(wishBrand).toBeHidden();
  await page.locator('[data-wish-form] input[name="author"]').fill('Surya Uncle');
  await page.locator('[data-wish-form] textarea[name="message"]').fill('Warmest blessings from Jodhpur.');
  await page.getByRole('button', { name: 'Leave a wish (demo)' }).click();
  await expect(page.locator('[data-wish-status]')).toContainText('Thank you');
  await expect(wishBrand).toBeVisible();
  await expect(wishBrand).toContainText('R & A');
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
  await kbPage.locator('[data-rj-cover-open]').focus();
  await kbPage.keyboard.press('Enter');
  await expect(kbPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(kbPage.locator('[data-rj-cover]')).toBeHidden();
  await expect(kbPage.locator('[data-open]')).toBeFocused();

  // Replay restores cover
  await kbPage.locator('[data-replay]').click();
  await expect(kbPage.locator('[data-rj-cover]')).toBeVisible();
  await kbCtx.close();

  // Reduced motion opens immediately
  const rmCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(URL);
  await expect(rmPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(rmPage.locator('[data-rj-cover]')).toBeHidden();
  await rmCtx.close();

  // No-JS renders full content immediately
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const noJsPage = await noJsCtx.newPage();
  await noJsPage.goto(URL);
  await expect(noJsPage.getByRole('heading', { level: 1 })).toHaveText('Rajveer Singh Rathore & Anaya Shekhawat');
  await expect(noJsPage.getByRole('heading', { name: 'Three Palace Rooms' })).toBeVisible();
  await expect(noJsPage.getByRole('link', { name: 'Get directions' })).toBeVisible();
  await noJsCtx.close();
});
