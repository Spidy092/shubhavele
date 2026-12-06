import { expect, test } from '@playwright/test';

async function headingOrder(page: import('@playwright/test').Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('main h2')].map((h) => (h.textContent ?? '').trim()),
  );
}

function indexOf(headings: string[], text: string) {
  const index = headings.findIndex((h) => h.includes(text));
  expect(index, `heading "${text}" in [${headings.join(' | ')}]`).toBeGreaterThanOrEqual(0);
  return index;
}

const ALL_PAGES = [
  '/',
  '/research/competitors/',
  '/invitations/emerald-arch/',
  '/invitations/little-moon/',
  '/invitations/lotus-lights/',
  '/invitations/mallige-morning/',
  '/invitations/marigold-courtyard/',
  '/invitations/mysuru-royal/',
  '/invitations/naadu/',
  '/invitations/nam-mane/',
  '/invitations/peacock-hall-3d/',
  '/invitations/petal-post/',
  '/invitations/royal-nikah-emerald/',
  '/invitations/kalyanam/',
  '/invitations/chandni-mahal-3d/',
  '/invitations/sealed-in-gold/',
  '/invitations/silk-and-kolam/',
  '/invitations/temple-doors/',
  '/invitations/woodland-birthday/',
];

test('petal-post has its own sections and letter-first order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/petal-post/');

  await expect(page.locator('.pp-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.pp-cover')).toBeHidden();

  await expect(page.locator('.pp-cover')).toHaveCount(1);
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('[data-countdown]')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toHaveText(/\S+/);
  await expect(page.locator('.pp-milestone')).toHaveCount(3);

  const palette = await page.evaluate(() => {
    const root = document.querySelector('.pp') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(palette.bg).toMatch(/249,\s*232,\s*228/);
  expect(palette.color).toMatch(/51,\s*32,\s*31/);

  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Letters & Story')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'The Address on the Envelope'));
  expect(indexOf(headings, 'The Address on the Envelope')).toBeLessThan(indexOf(headings, 'Postmarked Countdown'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});

test('petal-post responsive layout, button centring, venue wrap, dates and no duplicate #details link', async ({
  browser,
}) => {
  test.setTimeout(120000);
  for (const width of [320, 360, 390, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      hasTouch: width < 768,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.goto('/invitations/petal-post/');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    await page.waitForTimeout(450);

    const metrics = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const openBtn = document.querySelector('[data-open]') as HTMLElement;
      const br = openBtn.getBoundingClientRect();
      const place = document.querySelector('.pp-hero-place') as HTMLElement;
      const pr = place.getBoundingClientRect();
      const eventDate = document.querySelector('[data-event-date]')?.textContent?.trim() ?? '';
      const dayOf = document.querySelector('[data-dayof-text]')?.textContent?.trim() ?? '';
      const skipCount = document.querySelectorAll('[data-skip]').length;
      const hasGoToDetails = (document.body.textContent ?? '').includes('Go to event details');
      const detailsLinksInStage = document.querySelectorAll('.pp-stage-actions a[href="#details"]').length;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        vw,
        btnCentreOffset: br.left + br.width / 2 - vw / 2,
        btnWidth: Math.round(br.width),
        btnHeight: Math.round(br.height),
        placeRight: pr.right,
        placeScrollW: place.scrollWidth,
        placeClientW: place.clientWidth,
        eventDate,
        dayOf,
        skipCount,
        hasGoToDetails,
        detailsLinksInStage,
      };
    });

    expect(metrics.scrollWidth, `overflow at ${width}`).toBeLessThanOrEqual(metrics.vw);
    if (width <= 390) {
      expect(Math.abs(metrics.btnCentreOffset), `btn centre at ${width}`).toBeLessThanOrEqual(4);
    }
    if (width === 320) {
      expect(metrics.btnHeight).toBeLessThanOrEqual(52);
    }
    expect(metrics.placeScrollW).toBeLessThanOrEqual(metrics.placeClientW + 1);
    expect(metrics.placeRight).toBeLessThanOrEqual(metrics.vw + 1);
    expect(metrics.eventDate).toContain('Sunday');
    expect(metrics.eventDate).toContain('11 April 2027');
    expect(metrics.dayOf).toContain('11 April 2027');
    expect(metrics.skipCount).toBe(0);
    expect(metrics.hasGoToDetails).toBe(false);
    expect(metrics.detailsLinksInStage).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  }
});

test('petal-post slide-flip: rotation over time, drag-to-peek, interruption, keyboard and reduced motion', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto('/invitations/petal-post/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.pp-cover')).toBeHidden();

  const scene = page.locator('#opening-scene');
  const flipBtn = page.locator('[data-flip]');
  const backFace = scene.locator('[data-scene-back]');

  // Stage & spine geometry
  const geometry = await page.evaluate(() => {
    const s = document.querySelector('#opening-scene') as HTMLElement;
    const l = document.querySelector('[data-pp-leaf]') as HTMLElement;
    const scs = getComputedStyle(s);
    const lcs = getComputedStyle(l);
    return {
      perspective: scs.perspective,
      transformOriginX: parseFloat(lcs.transformOrigin.split(' ')[0]),
      transformStyle: lcs.transformStyle,
    };
  });
  expect(geometry.perspective).toBe('2400px');
  expect(geometry.transformOriginX).toBeLessThanOrEqual(1);
  expect(geometry.transformStyle).toBe('preserve-3d');

  // Helper to read signed rotateY deg and translateX px from computed matrix3d
  const readLeafPose = () =>
    page.evaluate(() => {
      const l = document.querySelector('[data-pp-leaf]') as HTMLElement;
      const raw = getComputedStyle(l).transform;
      if (!raw || raw === 'none') return { angleDeg: 0, tx: 0 };
      const m = raw.match(/^matrix3d\(([^)]+)\)$/);
      if (!m) return { angleDeg: 0, tx: 0 };
      const v = m[1].split(',').map((n) => parseFloat(n.trim()));
      const cos = Math.max(-1, Math.min(1, v[0]));
      const mag = (Math.acos(cos) * 180) / Math.PI;
      const angleDeg = v[8] > 0.0001 ? mag : -mag;
      return { angleDeg, tx: v[12] };
    });

  // 1. Sample rotation over 0 / 200 / 400 / 600 / 800ms via keyboard Enter on button
  await flipBtn.focus();
  await page.evaluate(() => {
    const w = window as unknown as {
      __flipFrames: { t: number; angleDeg: number; tx: number }[];
      __flipDone: Promise<void>;
    };
    const leafEl = document.querySelector('[data-pp-leaf]') as HTMLElement;
    const read = () => {
      const raw = getComputedStyle(leafEl).transform;
      if (!raw || raw === 'none') return { angleDeg: 0, tx: 0 };
      const m = raw.match(/^matrix3d\(([^)]+)\)$/);
      if (!m) return { angleDeg: 0, tx: 0 };
      const v = m[1].split(',').map((n) => parseFloat(n.trim()));
      const cos = Math.max(-1, Math.min(1, v[0]));
      const mag = (Math.acos(cos) * 180) / Math.PI;
      const angleDeg = v[8] > 0.0001 ? mag : -mag;
      return { angleDeg, tx: v[12] };
    };
    w.__flipFrames = [{ t: 0, ...read() }];
    w.__flipDone = new Promise<void>((resolve) => {
      leafEl.addEventListener(
        'transitionstart',
        () => {
          const t0 = performance.now();
          const tick = () => {
            const elapsed = performance.now() - t0;
            w.__flipFrames.push({ t: Math.round(elapsed), ...read() });
            if (elapsed >= 920) {
              resolve();
              return;
            }
            window.requestAnimationFrame(tick);
          };
          window.requestAnimationFrame(tick);
        },
        { once: true },
      );
    });
  });
  await flipBtn.press('Enter');
  await page.evaluate(() => (window as unknown as { __flipDone: Promise<void> }).__flipDone);
  const frames = await page.evaluate(
    () => (window as unknown as { __flipFrames: { t: number; angleDeg: number; tx: number }[] }).__flipFrames,
  );
  const firstMoving = frames.find((f) => Math.abs(f.angleDeg) > 0.5);
  const midFrame = frames.find((f) => Math.abs(f.angleDeg) >= 45 && Math.abs(f.angleDeg) <= 135);
  const reachedEnd = frames.find((f) => Math.abs(f.angleDeg) >= 175);
  const settled = frames[frames.length - 1];
  console.log('[flip-samples]', JSON.stringify({ s0: frames[0], firstMoving, midFrame, reachedEnd, settled }));

  expect(Math.abs(frames[0].angleDeg)).toBeLessThanOrEqual(5);
  expect(firstMoving).toBeTruthy();
  expect(midFrame).toBeTruthy();
  expect(reachedEnd).toBeTruthy();
  expect(reachedEnd!.t).toBeGreaterThanOrEqual(600);
  expect(reachedEnd!.t).toBeLessThanOrEqual(960);
  expect(Math.abs(settled.angleDeg)).toBeGreaterThanOrEqual(175);
  expect(settled.tx).toBeGreaterThan(200);
  // Monotonic progression across sampled frames
  for (let i = 1; i < frames.length; i += 1) {
    expect(Math.abs(frames[i].angleDeg)).toBeGreaterThanOrEqual(Math.abs(frames[i - 1].angleDeg) - 0.5);
  }
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(flipBtn).toHaveText('See the front');
  await expect(backFace).toHaveAttribute('aria-hidden', 'false');

  // Press Enter again to return to front
  await flipBtn.press('Enter');
  await page.waitForTimeout(650);
  const returned = await readLeafPose();
  expect(Math.abs(returned.angleDeg)).toBeLessThanOrEqual(5);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(flipBtn).toHaveText('See the back');

  // 2. Drag 25% across width -> ~45deg while pointer is down; hold & release below threshold springs back to 0
  const box = (await scene.boundingBox())!;
  const dragWidth = box.width - 20;
  const startX = box.x + box.width * 0.8;
  const y = box.y + box.height * 0.5;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX - dragWidth * 0.25, y, { steps: 10 });
  const peekPose = await readLeafPose();
  expect(Math.abs(peekPose.angleDeg)).toBeGreaterThanOrEqual(30);
  expect(Math.abs(peekPose.angleDeg)).toBeLessThanOrEqual(60);
  await page.waitForTimeout(180);
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(750);
  const afterSnapBack = await readLeafPose();
  expect(Math.abs(afterSnapBack.angleDeg)).toBeLessThanOrEqual(5);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'false');

  // 3a. Fast flick over short distance (28%) -> velocity projection commits to 180deg
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX - dragWidth * 0.28, y, { steps: 3 });
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(750);
  const flicked = await readLeafPose();
  expect(Math.abs(flicked.angleDeg)).toBeGreaterThanOrEqual(170);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'true');

  // Return to 0 via button, then test 3b. slow drag past 50% threshold (65%) -> commits to 180deg
  await flipBtn.click();
  await page.waitForTimeout(650);
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX - dragWidth * 0.65, y, { steps: 14 });
  await page.waitForTimeout(180);
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(750);
  const committed = await readLeafPose();
  expect(Math.abs(committed.angleDeg)).toBeGreaterThanOrEqual(170);
  await expect(flipBtn).toHaveAttribute('aria-pressed', 'true');

  // Return to 0 via button, then test mid-turn interruption
  await flipBtn.click();
  await page.waitForTimeout(650);
  await scene.scrollIntoViewIfNeeded();
  const grabBox = (await scene.boundingBox())!;
  const grabX = grabBox.x + grabBox.width * 0.5;
  const grabY = grabBox.y + grabBox.height * 0.5;
  await page.mouse.move(grabX, grabY);
  await page.evaluate(() => {
    const w = window as unknown as { __beforeGrabAngle: number; __afterGrabAngle: number };
    const sceneEl = document.querySelector('#opening-scene') as HTMLElement;
    const leafEl = document.querySelector('[data-pp-leaf]') as HTMLElement;
    const readAngle = () => {
      const raw = getComputedStyle(leafEl).transform;
      if (!raw || raw === 'none') return 0;
      const m = raw.match(/^matrix3d\(([^)]+)\)$/);
      if (!m) return 0;
      const v = m[1].split(',').map((n) => parseFloat(n.trim()));
      const mag = (Math.acos(Math.max(-1, Math.min(1, v[0]))) * 180) / Math.PI;
      return v[8] > 0.0001 ? mag : -mag;
    };
    sceneEl.addEventListener('pointerdown', () => {
      w.__beforeGrabAngle = readAngle();
      queueMicrotask(() => {
        w.__afterGrabAngle = readAngle();
      });
    }, { capture: true, once: true });
    (document.querySelector('[data-flip]') as HTMLElement).click();
  });
  await page.waitForTimeout(380);
  await page.mouse.down();
  const grabCheck = await page.evaluate(() => {
    const w = window as unknown as { __beforeGrabAngle: number; __afterGrabAngle: number };
    return { before: w.__beforeGrabAngle, after: w.__afterGrabAngle };
  });
  expect(Math.abs(grabCheck.before)).toBeGreaterThan(15);
  expect(Math.abs(grabCheck.before)).toBeLessThan(165);
  expect(Math.abs(grabCheck.after - grabCheck.before)).toBeLessThan(5);
  await page.mouse.move(grabX + dragWidth * 0.35, grabY, { steps: 8 });
  const draggedBack = await readLeafPose();
  expect(Math.abs(draggedBack.angleDeg)).toBeLessThan(Math.abs(grabCheck.after));
  await page.mouse.up();
  await page.waitForTimeout(650);
  await context.close();

  // 4. Reduced motion: instant swap <=200ms, no rotation
  const rmContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const rmPage = await rmContext.newPage();
  await rmPage.goto('/invitations/petal-post/');
  await expect(rmPage.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 5000 });
  await rmPage.locator('[data-flip]').click();
  await rmPage.waitForTimeout(190);
  const rmCheck = await rmPage.evaluate(() => {
    const l = document.querySelector('[data-pp-leaf]') as HTMLElement;
    const back = document.querySelector('[data-scene-back]') as HTMLElement;
    const content = document.querySelector('[data-pp-back-content]') as HTMLElement;
    return {
      leafTransform: getComputedStyle(l).transform,
      backHidden: back.getAttribute('aria-hidden'),
      backOpacity: parseFloat(getComputedStyle(back).opacity),
      contentOpacity: parseFloat(getComputedStyle(content).opacity),
    };
  });
  expect(rmCheck.leafTransform).toBe('none');
  expect(rmCheck.backHidden).toBe('false');
  expect(rmCheck.backOpacity).toBeGreaterThanOrEqual(0.95);
  expect(rmCheck.contentOpacity).toBeGreaterThanOrEqual(0.95);
  await rmContext.close();
});

test('petal-post music: single load attempt logged, envelope tap starts song, toggle & single audio element at 390px', async ({
  browser,
}) => {
  test.setTimeout(60000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  const infoLogs: string[] = [];
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.text().includes('[wedding-music]')) infoLogs.push(msg.text());
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.addInitScript(() => {
    (window as unknown as { __playCalls: number }).__playCalls = 0;
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      (window as unknown as { __playCalls: number }).__playCalls += 1;
      return origPlay.apply(this);
    };
  });

  await page.goto('/invitations/petal-post/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);

  const loadCalls = await page.evaluate(() => (window as unknown as { __playCalls: number }).__playCalls);
  expect(loadCalls).toBe(1);
  expect(infoLogs.length).toBe(1);

  await page.locator('[data-pp-cover-open]').tap();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);

  await page.waitForTimeout(450);
  const stateAfterTap = await page.evaluate(() => {
    const audio = document.querySelector('[data-audio]') as HTMLAudioElement;
    const musicBtns = document.querySelectorAll('[data-music]');
    const fab = document.querySelector('[data-pp-music-fab]') as HTMLButtonElement;
    const fr = fab.getBoundingClientRect();
    return {
      audioCount: document.querySelectorAll('audio').length,
      musicBtnCount: musicBtns.length,
      isSameEl: musicBtns[0] === fab,
      src: audio.getAttribute('src'),
      paused: audio.paused,
      volume: audio.volume,
      loop: audio.loop,
      btnLabel: fab.getAttribute('aria-label'),
      fabW: fr.width,
      fabH: fr.height,
      fabVisible: !fab.hidden && getComputedStyle(fab).display !== 'none',
    };
  });

  expect(stateAfterTap.audioCount).toBe(1);
  expect(stateAfterTap.musicBtnCount).toBe(1);
  expect(stateAfterTap.isSameEl).toBe(true);
  expect(stateAfterTap.src).toBe('/audio/bollywood-romance.mp3');
  expect(stateAfterTap.paused).toBe(false);
  expect(stateAfterTap.volume).toBeCloseTo(0.35, 2);
  expect(stateAfterTap.loop).toBe(true);
  expect(stateAfterTap.btnLabel).toBe('Pause music');
  expect(stateAfterTap.fabVisible).toBe(true);
  expect(stateAfterTap.fabW).toBeGreaterThanOrEqual(44);
  expect(stateAfterTap.fabH).toBeGreaterThanOrEqual(44);

  await page.locator('[data-music]').click();
  await expect(page.locator('[data-music]')).toHaveAttribute('aria-label', 'Play music');
  expect(await page.evaluate(() => (document.querySelector('[data-audio]') as HTMLAudioElement).paused)).toBe(true);

  await page.locator('[data-music]').click();
  await expect(page.locator('[data-music]')).toHaveAttribute('aria-label', 'Pause music');
  expect(await page.evaluate(() => (document.querySelector('[data-audio]') as HTMLAudioElement).paused)).toBe(false);

  await page.locator('[data-replay]').click();
  await expect(page.locator('.pp-cover')).toBeVisible();
  await page.locator('[data-pp-cover-open]').tap();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
  expect(await page.evaluate(() => document.querySelectorAll('audio').length)).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('all 19 pages have exact business contact links in the footer', async ({ page }) => {
  for (const route of ALL_PAGES) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    const footerContact = await page.evaluate(() => {
      const mail = document.querySelector('footer a[href="mailto:invitation@bhaivatech.com"]');
      const tel = document.querySelector('footer a[href="tel:+918861331340"]');
      return {
        mailText: mail?.textContent?.trim() ?? null,
        telText: tel?.textContent?.trim() ?? null,
      };
    });
    expect(footerContact.mailText, route).toBe('invitation@bhaivatech.com');
    expect(footerContact.telText, route).toBe('+91 88613 31340');
  }
});

test('petal-post gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/petal-post/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await page.locator('[data-pp-gallery-item]').first().click();
  const lightbox = page.locator('[data-pp-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('petal-post works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/petal-post/');

  await expect(page.locator('.pp-cover')).toBeHidden();
  await expect(page.locator('[data-scene-back]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.locator('.pp-postcard')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );

  await context.close();
});
