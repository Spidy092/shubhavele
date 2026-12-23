import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { inflateSync } from 'node:zlib';

const URL = '/invitations/chandni-mahal-3d/';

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

const getMatrixRotateY = `
  (el) => {
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 0;
    if (t.startsWith('matrix3d(')) {
      const m = t.slice(9, -1).split(',').map(Number);
      return Math.atan2(m[8], m[0]) * (180 / Math.PI);
    }
    return 0;
  }
`;

test('card auto-tilts within 15s (sampled at 0/5/10/15s), hero fits 1280x800, zero console/page errors', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  const scene = page.locator('[data-scene]');
  const cardStage = page.locator('[data-cm-card-stage]');

  // t = 0s: card starts tilted during auto-play showcase
  const rotAt0 = Number(await cardStage.getAttribute('data-rot-y'));
  expect(Math.abs(rotAt0)).toBeGreaterThan(10);

  // t = 5s: still settling (distinct from 0s)
  await page.waitForTimeout(5000);
  const rotAt5 = Number(await cardStage.getAttribute('data-rot-y'));
  expect(Math.abs(rotAt5 - rotAt0)).toBeGreaterThan(5);

  // t = 10s: settled at 0deg, scene marked opened
  await page.waitForTimeout(5000);
  await expect(scene).toHaveClass(/opened/);
  const rotAt10 = Number(await cardStage.getAttribute('data-rot-y'));
  expect(Math.abs(rotAt10)).toBeLessThan(1);

  // t = 15s: stays settled
  await page.waitForTimeout(5000);
  await expect(scene).toHaveClass(/opened/);
  const rotAt15 = Number(await cardStage.getAttribute('data-rot-y'));
  expect(Math.abs(rotAt15)).toBeLessThan(1);

  // The keyboard-operable invitation card is the hero control.
  await expect(cardStage).toHaveAttribute('tabindex', '0');
  await expect(cardStage).toBeInViewport({ ratio: 1 });
  await expect(cardStage).toHaveAccessibleName(/Tap or press Enter or Space to open or close/);
  // Hero fits 1280x800 without scrolling
  const heroFit = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!.getBoundingClientRect();
    const sub = document.querySelector('.cm-hero-sub')!.getBoundingClientRect();
    const control = document.querySelector('[data-cm-card-stage]')!.getBoundingClientRect();
    const stage = document.querySelector('#opening-scene')!.getBoundingClientRect();
    return {
      h1Bottom: h1.bottom,
      subBottom: sub.bottom,
      controlBottom: control.bottom,
      stageBottom: stage.bottom,
    };
  });
  expect(heroFit.h1Bottom).toBeLessThanOrEqual(800);
  expect(heroFit.subBottom).toBeLessThanOrEqual(800);
  expect(heroFit.controlBottom).toBeLessThanOrEqual(800);
  expect(heroFit.stageBottom).toBeLessThanOrEqual(800);
  expect(errors).toEqual([]);
});

test('drag rotates card >30deg with momentum, tap opens kankotri like a book, scroll raises moon and lights palace windows', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });

  const cardStage = page.locator('[data-cm-card-stage]');
  const leaf = page.locator('[data-cm-leaf]');
  const book = page.locator('[data-cm-book]');
  const moon = page.locator('[data-cm-moon]');

  // 1. Ambient canvas behind content and >1% pixel change over 2s
  const zOrder = await page.evaluate(() => {
    const canvas = getComputedStyle(document.querySelector('[data-cm-ambient]')!).zIndex;
    const main = getComputedStyle(document.querySelector('#main')!).zIndex;
    return { canvas: Number(canvas), main: Number(main) };
  });
  expect(zOrder.canvas).toBeLessThan(zOrder.main);

  const shotA = await page.screenshot();
  await page.waitForTimeout(2000);
  const shotB = await page.screenshot();
  expect(diffPngPct(shotA, shotB)).toBeGreaterThan(1.0);

  // 2. Drag rotates card >30deg with momentum after release
  const rotBefore = Number(await cardStage.getAttribute('data-rot-y'));
  const box = (await cardStage.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.42, { steps: 10 });
  const rotAtRelease = Number(await cardStage.getAttribute('data-rot-y'));
  await page.mouse.up();
  await page.waitForTimeout(450);
  const rotAfterMomentum = Number(await cardStage.getAttribute('data-rot-y'));

  expect(Math.abs(rotAtRelease - rotBefore)).toBeGreaterThan(30);
  expect(Math.abs(rotAfterMomentum - rotAtRelease)).toBeGreaterThan(2);
  await expect(cardStage).toHaveAttribute('data-momentum-active', 'false', { timeout: 3000 });

  // 3. Spine-edge book-flip opening measured over time (0..800ms)
  const spineOriginX = await leaf.evaluate((el) => parseFloat(getComputedStyle(el).transformOrigin.split(' ')[0]));
  expect(spineOriginX).toBeLessThanOrEqual(1);

  await page.evaluate(`(() => {
    const fn = ${getMatrixRotateY};
    const sceneEl = document.querySelector('#opening-scene');
    const leafEl = document.querySelector('[data-cm-leaf]');
    const samples = [];
    window.__leafSamples = samples;
    sceneEl.addEventListener('pointerup', () => {
      const start = performance.now();
      const record = () => {
        const elapsed = performance.now() - start;
        samples.push({
          t: elapsed,
          angleAttr: Number(leafEl.dataset.leafAngle),
          matrixY: fn(leafEl),
        });
        if (elapsed < 900) requestAnimationFrame(record);
      };
      requestAnimationFrame(record);
    }, { once: true });
  })()`);

  // Tap on the 3D scene (without drag) opens the kankotri book
  await page.locator('#opening-scene').click();
  await page.waitForTimeout(950);

  const leafSamples = await page.evaluate(
    () => (window as unknown as { __leafSamples: { t: number; angleAttr: number; matrixY: number }[] }).__leafSamples,
  );
  const nearest = (targetMs: number) =>
    leafSamples.reduce((best, cur) => (Math.abs(cur.t - targetMs) < Math.abs(best.t - targetMs) ? cur : best));

  const s0 = nearest(0);
  const s200 = nearest(200);
  const s400 = nearest(400);
  const s600 = nearest(600);
  const s850 = nearest(850);
  expect(Math.abs(s0.angleAttr)).toBeLessThan(20);
  expect(Math.abs(s200.angleAttr)).toBeGreaterThan(15);
  expect(Math.abs(s200.angleAttr)).toBeLessThan(70);
  expect(Math.abs(s400.angleAttr)).toBeGreaterThan(60);
  expect(Math.abs(s400.angleAttr)).toBeLessThan(120);
  expect(Math.abs(s600.angleAttr)).toBeGreaterThan(115);
  expect(Math.abs(s600.angleAttr)).toBeLessThan(170);
  expect(Math.abs(s850.angleAttr)).toBeGreaterThanOrEqual(175);
  await expect(book).toHaveAttribute('data-book-open', 'true');
  await expect(cardStage).toHaveAccessibleName(/Enter or Space/);
  await expect(page.locator('[data-cm-inside-front]')).toHaveAttribute('aria-hidden', 'false');
  await expect(page.locator('[data-cm-inside-front]')).toContainText('Sangeet');
  await expect(page.locator('[data-cm-inside-front]')).toContainText('Wedding');
  await expect(page.locator('[data-cm-inside-front]')).toContainText('Reception');

  // The focusable card itself toggles the kankotri by keyboard.
  const inside = page.locator('[data-cm-inside-front]');
  await cardStage.press('Enter');
  await expect(book).toHaveAttribute('data-book-open', 'false');
  await expect(inside).toHaveAttribute('aria-hidden', 'true');
  await cardStage.press('Space');
  await expect(book).toHaveAttribute('data-book-open', 'true');
  await expect(inside).toHaveAttribute('aria-hidden', 'false');
  await cardStage.press('Enter');
  await expect(book).toHaveAttribute('data-book-open', 'false');
  await expect(inside).toHaveAttribute('aria-hidden', 'true');

  // 4. Scroll raises the moon and lights palace windows one by one
  const getScrollState = () =>
    page.evaluate(() => {
      const m = getComputedStyle(document.querySelector('[data-cm-moon]')!).transform;
      let translateY = 0;
      if (m && m !== 'none') {
        const parts = m.replace(/^matrix(?:3d)?\(/, '').replace(/\)$/, '').split(',').map(Number);
        translateY = m.startsWith('matrix3d(') ? parts[13] : parts[5];
      }
      const lit = document.querySelectorAll('[data-cm-window][data-lit="true"]').length;
      return { translateY, lit };
    });

  const at0 = await getScrollState();
  await page.evaluate(() => window.scrollTo({ top: 320, behavior: 'instant' }));
  await page.waitForTimeout(160);
  const at320 = await getScrollState();
  await page.evaluate(() => window.scrollTo({ top: 750, behavior: 'instant' }));
  await page.waitForTimeout(160);
  const at750 = await getScrollState();
  await page.evaluate(() => window.scrollTo({ top: 1250, behavior: 'instant' }));
  await page.waitForTimeout(160);
  const at1250 = await getScrollState();

  expect(at320.translateY).toBeLessThan(at0.translateY);
  expect(at750.translateY).toBeLessThan(at320.translateY);
  expect(at1250.translateY).toBeLessThan(at750.translateY);
  expect(at320.lit).toBeGreaterThan(at0.lit);
  expect(at750.lit).toBeGreaterThan(at320.lit);
  expect(at1250.lit).toBe(12);
  await expect(moon).toBeVisible();

  expect(errors).toEqual([]);
});

test('390px zero-scroll monogram on card + countdown, canonical dates/events, branding, overflow, and axe WCAG AA', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 15000 });

  // The invitation has one cover monogram, inside the card, visible without scrolling.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const cardMono = page.locator('[data-cm-card-stage] [data-cm-card-monogram]');
  await expect(page.locator('[data-cm-card-monogram]')).toHaveCount(1);
  await expect(cardMono).toBeVisible();
  await expect(cardMono).toHaveText('M & A');

  const cardMonoBox = (await cardMono.boundingBox())!;
  expect(cardMonoBox.y).toBeGreaterThanOrEqual(0);
  expect(cardMonoBox.y + cardMonoBox.height).toBeLessThanOrEqual(844);

  // Countdown ticks
  const sec1 = await page.locator('[data-cd-secs]').textContent();
  await page.waitForTimeout(1250);
  const sec2 = await page.locator('[data-cd-secs]').textContent();
  expect(sec1).toMatch(/^\d{2}$/);
  expect(sec2).toMatch(/^\d{2}$/);
  expect(sec2).not.toBe(sec1);

  // Canonical date & events
  const saveTheDate = page.getByRole('region', { name: 'Save the date', exact: true });
  await saveTheDate.locator('summary', { hasText: 'Reveal the date' }).click();
  const eventDate = saveTheDate.locator('[data-event-date]');
  await expect(eventDate).toBeVisible();
  await expect(eventDate).toContainText('Friday, 26 March 2027');
  await expect(eventDate).toContainText('7:00 PM IST');
  await expect(saveTheDate.locator('[data-event-venue]')).toBeVisible();
  await expect(saveTheDate.locator('[data-event-venue]')).toHaveText('The Moonlit Palace, Udaipur');
  const venueGuide = page.getByRole('region', { name: 'Venue and the Lake', exact: true });
  await expect(venueGuide.locator('[data-event-venue]')).toBeVisible();
  await expect(venueGuide.locator('[data-event-venue]')).toHaveText('The Moonlit Palace, Udaipur');

  const programme = page.locator('#programme');
  await expect(programme).toContainText('Sangeet');
  await expect(programme).toContainText('Thu 25 Mar 2027');
  await expect(programme).toContainText('7:00 PM IST');
  await expect(programme).toContainText('midnight blue & silver');
  await expect(programme).toContainText('Wedding');
  await expect(programme).toContainText('Fri 26 Mar 2027');
  await expect(programme).toContainText('indigo & gold');
  await expect(programme).toContainText('Reception');
  await expect(programme).toContainText('9:00 PM IST');
  await expect(programme).toContainText('ivory & gold');

  // Share preview metadata
  const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
  const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
  const ogImg = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(ogTitle).toContain('Meera Sharma & Arjun Mehta');
  expect(ogTitle).toContain('Shubhavele');
  expect(ogDesc).toBeTruthy();
  expect(ogImg).toContain('/art/chandni-mahal-3d.webp');

  // Footer branding & contacts
  const footer = page.locator('.cm-footer');
  const madeWith = footer.getByRole('link', { name: 'Made with Shubhavele' });
  await expect(madeWith).toBeVisible();
  await expect(madeWith).toHaveAttribute('href', '/');
  await expect(footer.getByRole('link', { name: 'invitation@bhaivatech.com' })).toBeVisible();
  await expect(footer.getByRole('link', { name: '+91 88613 31340' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Browse more invitations' })).toHaveAttribute('href', '/#collection');

  // Music toggle check before network request tracking
  const playBtn = page.getByRole('button', { name: 'Play music', exact: true });
  await playBtn.click();
  await expect(page.getByRole('button', { name: 'Pause music', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('audio')).toHaveJSProperty('loop', true);
  await expect(page.locator('audio')).toHaveJSProperty('volume', 0.35);
  await page.getByRole('button', { name: 'Pause music', exact: true }).click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await page.waitForLoadState('networkidle');

  await expect(page.locator('[data-rsvp]')).toHaveCount(0);

  // Zero horizontal overflow across 320/360/390/768/1440 (both closed & open book)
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
    const diff = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(diff, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }

  // Settle reveals and run axe WCAG AA
  await page.evaluate(async () => {
    const step = Math.ceil(window.innerHeight / 2);
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(300);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('reduced-motion and no-JS keep card open and all content visible', async ({ browser }) => {
  // Reduced motion: card shown open immediately, all 12 windows lit
  const rmCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(URL, { waitUntil: 'networkidle' });
  await expect(rmPage.locator('[data-scene]')).toHaveClass(/opened/);
  await expect(rmPage.locator('[data-cm-book]')).toHaveAttribute('data-book-open', 'true');
  await expect(rmPage.locator('[data-cm-inside-front]')).toContainText('Sangeet');
  expect(await rmPage.locator('[data-cm-window][data-lit="true"]').count()).toBe(12);
  await rmCtx.close();

  // No-JS: card open, full invitation content visible
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const noJsPage = await noJsCtx.newPage();
  await noJsPage.goto(URL);
  await expect(noJsPage.getByRole('heading', { level: 1 })).toHaveText('Meera Sharma & Arjun Mehta');
  await expect(noJsPage.locator('[data-cm-inside-front]')).toContainText('Sangeet');
  await expect(noJsPage.getByRole('heading', { name: 'The Three Evenings' })).toBeVisible();
  await expect(noJsPage.getByRole('link', { name: 'Get directions' })).toBeVisible();
  await noJsCtx.close();
});
