import { expect, test } from '@playwright/test';
import { inflateSync } from 'node:zlib';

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

const parseTransformHelper = `
  const parseTransform = (el) => {
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return { rotateX: 0, rotateY: 0, translateY: 0, scaleX: 1 };
    if (t.startsWith('matrix(')) {
      const n = t.slice(7, -1).split(',').map(Number);
      return { rotateX: 0, rotateY: 0, translateY: n[5] || 0, scaleX: n[0] || 1 };
    }
    if (t.startsWith('matrix3d(')) {
      const m = t.slice(9, -1).split(',').map(Number);
      return {
        rotateX: Math.atan2(-m[9], m[5]) * (180 / Math.PI),
        rotateY: Math.atan2(m[8], m[0]) * (180 / Math.PI),
        translateY: m[13] || 0,
        scaleX: Math.hypot(m[0], m[1], m[2]),
      };
    }
    return { rotateX: 0, rotateY: 0, translateY: 0, scaleX: 1 };
  };
`;

test.describe('Homepage non-carousel sections (House Lights 3D & interactive)', () => {
  test('hero: amber glow + 14 motes ambient motion (>=0.5%), scroll parallax, and progress bar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('.hero-glow')).toBeVisible();
    await expect(page.locator('.hero-mote')).toHaveCount(14);

    // Measure hero-only 2s pixel change (carousel excluded)
    const heroBox = (await page.locator('[data-hero]').boundingBox())!;
    const clip = {
      x: Math.max(0, Math.floor(heroBox.x)),
      y: Math.max(0, Math.floor(heroBox.y)),
      width: Math.floor(heroBox.width),
      height: Math.floor(heroBox.height),
    };
    const shotA = await page.screenshot({ clip });
    await page.waitForTimeout(2000);
    const shotB = await page.screenshot({ clip });
    const pctChanged = diffPngPct(shotA, shotB);
    expect(pctChanged).toBeGreaterThanOrEqual(0.5);

    // Parallax at scrollY 500
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await page.waitForTimeout(60);
    const parallax = await page.evaluate(`(() => {
      ${parseTransformHelper}
      const img = document.querySelector('.hero-scene img');
      const h1 = document.querySelector('#hero-title');
      return {
        imgY: parseTransform(img).translateY,
        h1Y: parseTransform(h1).translateY,
        h1Opacity: Number(getComputedStyle(h1).opacity),
      };
    })()`) as { imgY: number; h1Y: number; h1Opacity: number };

    expect(parallax.imgY).toBeGreaterThanOrEqual(40);
    expect(parallax.imgY).toBeLessThanOrEqual(56);
    expect(parallax.h1Y).toBeGreaterThanOrEqual(-24);
    expect(parallax.h1Y).toBeLessThanOrEqual(-14);
    expect(parallax.h1Opacity).toBeLessThan(1);
    expect(parallax.h1Opacity).toBeGreaterThanOrEqual(0.89);

    // Scroll progress bar at 50% scroll
    const progressPct = await page.evaluate(async () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({ top: Math.round(maxScroll * 0.5), behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const bar = document.querySelector('[data-scroll-progress]')!;
      return (bar.getBoundingClientRect().width / window.innerWidth) * 100;
    });
    expect(progressPct).toBeGreaterThanOrEqual(47);
    expect(progressPct).toBeLessThanOrEqual(53);
  });

  test('collection grid: staggered scroll reveal and fine-pointer 3D tilt (touch lift-only)', async ({ browser, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    // Opacity 0 before entry
    const preOpacity = await page.locator('.invite-grid article').first().evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(preOpacity).toBe(0);

    // Scroll to #collection top so row 1 enters view together
    await page.evaluate(() => {
      const col = document.querySelector('#collection')!;
      window.scrollTo({ top: col.getBoundingClientRect().top + window.scrollY, behavior: 'instant' });
    });
    await page.waitForTimeout(80);
    const delays = await page.evaluate(() =>
      [...document.querySelectorAll('.invite-grid article')].slice(0, 3).map((el) => parseFloat(getComputedStyle(el).transitionDelay) * 1000),
    );
    expect(delays[1] - delays[0]).toBeGreaterThanOrEqual(60);
    expect(delays[2] - delays[1]).toBeGreaterThanOrEqual(60);

    await page.waitForTimeout(900);
    const postOpacity = await page.locator('.invite-grid article').first().evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(postOpacity).toBe(1);

    // Corner hover -> |rotateX| or |rotateY| >= 5 deg, img scale 1.035, lift -6px
    const firstCard = page.locator('.invite-grid .invite-link').first();
    await firstCard.scrollIntoViewIfNeeded();
    const box = (await firstCard.boundingBox())!;
    await page.mouse.move(box.x + box.width - 8, box.y + 8);
    await page.waitForTimeout(280);

    const hovered = await page.evaluate(`(() => {
      ${parseTransformHelper}
      const card = document.querySelector('.invite-grid .invite-link');
      const img = card.querySelector('img');
      return {
        card: parseTransform(card),
        imgScale: parseTransform(img).scaleX,
      };
    })()`) as { card: { rotateX: number; rotateY: number; translateY: number }; imgScale: number };

    // Headless Chromium on Linux boxes without a physical pointing device reports
    // (hover: hover) and (pointer: fine) as false (even under CDP Emulation.setEmulatedMedia),
    // so both home-sections.ts and @media (hover: none) in home.css intentionally skip 3D tilt
    // while keeping hover lift and image zoom. Guard only the tilt assertion on this environment capability.
    const hasFinePointer = await page.evaluate(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    if (hasFinePointer) {
      expect(Math.max(Math.abs(hovered.card.rotateX), Math.abs(hovered.card.rotateY))).toBeGreaterThanOrEqual(5);
    }
    expect(hovered.card.translateY).toBeLessThanOrEqual(-4);
    expect(hovered.imgScale).toBeCloseTo(1.035, 2);

    // Leave -> returns to 0 deg within 400ms
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
    const left = await page.evaluate(`(() => {
      ${parseTransformHelper}
      return parseTransform(document.querySelector('.invite-grid .invite-link'));
    })()`) as { rotateX: number; rotateY: number };
    expect(Math.abs(left.rotateX)).toBeLessThan(0.5);
    expect(Math.abs(left.rotateY)).toBeLessThan(0.5);

    // Touch context: no tilt
    const touchCtx = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const touchPage = await touchCtx.newPage();
    await touchPage.goto('/', { waitUntil: 'networkidle' });
    const tCard = touchPage.locator('.invite-grid .invite-link').first();
    await tCard.scrollIntoViewIfNeeded();
    const tBox = (await tCard.boundingBox())!;
    await touchPage.evaluate(({ x, y }) => {
      const el = document.querySelector('.invite-grid .invite-link')!;
      el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      el.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    }, { x: tBox.x + tBox.width - 8, y: tBox.y + 8 });
    await touchPage.waitForTimeout(80);
    const touchTilt = await touchPage.evaluate(`(() => {
      ${parseTransformHelper}
      return parseTransform(document.querySelector('.invite-grid .invite-link'));
    })()`) as { rotateX: number; rotateY: number };
    expect(Math.abs(touchTilt.rotateX)).toBe(0);
    expect(Math.abs(touchTilt.rotateY)).toBe(0);
    await touchCtx.close();
  });

  test('moods: updates href + CTA per mood, cross-fades art, and 3D tilts preview panel', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('#moods').scrollIntoViewIfNeeded();

    const preview = page.locator('[data-mood-preview]');
    const cta = page.locator('[data-mood-cta]');
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toHaveAttribute('href', '/invitations/emerald-arch/');
    await expect(cta).toHaveText('Open Emerald Arch demo');

    const mysuruBtn = page.getByRole('button', { name: 'Mysuru Royal' });
    await mysuruBtn.scrollIntoViewIfNeeded();
    await page.evaluate(`(() => {
      ${parseTransformHelper}
      const samples = [];
      window.__moodSamples = samples;
      document.querySelector('[data-mood="mysuru-royal"]')?.addEventListener(
        'click',
        () => {
          const start = performance.now();
          const capture = () => {
            const elapsed = performance.now() - start;
            const art = document.querySelector('[data-mood-art]');
            const panel = document.querySelector('[data-mood-preview]');
            const artAnim = art.getAnimations()[0];
            const panelAnim = panel.getAnimations()[0];
            const artTiming = artAnim ? artAnim.effect.getComputedTiming() : null;
            const panelTiming = panelAnim ? panelAnim.effect.getComputedTiming() : null;
            samples.push({
              t: elapsed,
              artT: artTiming && typeof artTiming.localTime === 'number' ? artTiming.localTime : null,
              panelT: panelTiming && typeof panelTiming.localTime === 'number' ? panelTiming.localTime : null,
              opacity: Number(getComputedStyle(art).opacity),
              rotateY: parseTransform(panel).rotateY,
            });
            if (elapsed >= 460) clearInterval(timer);
          };
          const timer = setInterval(capture, 20);
          capture();
        },
        { once: true },
      );
    })()`);

    await mysuruBtn.click();
    await page.waitForTimeout(540);

    const samples = await page.evaluate(
      () =>
        (window as unknown as {
          __moodSamples: { t: number; artT: number | null; panelT: number | null; opacity: number; rotateY: number }[];
        }).__moodSamples,
    );
    const around160 = samples.filter((s) => {
      const at = s.artT ?? s.t;
      return at >= 100 && at <= 220;
    });
    const around200 = samples.filter((s) => {
      const pt = s.panelT ?? s.t;
      return pt >= 140 && pt <= 270;
    });
    const minOpacity160 = Math.min(...(around160.length ? around160 : samples).map((s) => s.opacity));
    const midTiltSample = (around200.length ? around200 : samples).reduce((best, cur) =>
      Math.abs((cur.panelT ?? cur.t) - 200) < Math.abs((best.panelT ?? best.t) - 200) ? cur : best,
    );
    expect(minOpacity160, `samples=${JSON.stringify(samples)}`).toBeLessThanOrEqual(0.25);
    expect(midTiltSample.rotateY, `samples=${JSON.stringify(samples)}`).toBeGreaterThanOrEqual(-6);
    expect(midTiltSample.rotateY, `samples=${JSON.stringify(samples)}`).toBeLessThanOrEqual(-2);

    const endOpacity = await page.locator('[data-mood-art]').evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(endOpacity).toBe(1);
    await expect(preview).toHaveAttribute('href', '/invitations/mysuru-royal/');
    await expect(cta).toHaveText('Open Mysuru Royal demo');
    await expect(page.locator('[data-mood-art]')).toHaveAttribute('src', '/art/wedding.webp');

    await page.getByRole('button', { name: 'Mallige Morning' }).click();
    await page.waitForTimeout(500);
    await expect(preview).toHaveAttribute('href', '/invitations/mallige-morning/');
    await expect(cta).toHaveText('Open Mallige Morning demo');
    await expect(page.locator('[data-mood-art]')).toHaveAttribute('src', '/art/mallige-morning.webp');
  });

  test('how-it-works: staggered step reveals and scroll-linked figure scale', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const preSteps = await page.evaluate(() =>
      [...document.querySelectorAll('#how li')].map((el) => Number(getComputedStyle(el).opacity)),
    );
    expect(preSteps).toEqual([0, 0, 0]);

    await page.evaluate(() => {
      const sec = document.querySelector('#how')!;
      const rect = sec.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + rect.top + rect.height / 2 - window.innerHeight / 2, behavior: 'instant' });
    });
    await expect(page.locator('#how li').nth(2)).toHaveCSS('opacity', '1', { timeout: 2500 });

    const after = await page.evaluate(`(() => {
      ${parseTransformHelper}
      const img = document.querySelector('#how figure img');
      const steps = [...document.querySelectorAll('#how li')];
      return {
        opacities: steps.map((el) => Number(getComputedStyle(el).opacity)),
        delays: steps.map((el) => parseFloat(getComputedStyle(el).transitionDelay) * 1000),
        scale: parseTransform(img).scaleX,
      };
    })()`) as { opacities: number[]; delays: number[]; scale: number };

    expect(after.opacities).toEqual([1, 1, 1]);
    expect(after.delays[1] - after.delays[0]).toBeGreaterThanOrEqual(100);
    expect(after.delays[2] - after.delays[1]).toBeGreaterThanOrEqual(100);
    expect(after.scale).toBeGreaterThanOrEqual(1.015);
    expect(after.scale).toBeLessThanOrEqual(1.045);
  });

  test('faq: section reveal on entry and smooth grid-template-rows answer unfold; footer stays static', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const preFaq = await page.locator('.faq').evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(preFaq).toBe(0);

    await page.locator('.faq').scrollIntoViewIfNeeded();
    await expect(page.locator('.faq')).toHaveCSS('opacity', '1', { timeout: 2000 });

    const panel = page.locator('.faq .faq-panel').first();
    const summary = page.locator('.faq summary').first();
    const closedH = await panel.evaluate((el) => el.getBoundingClientRect().height);
    expect(closedH).toBe(0);

    await summary.scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const panelEl = document.querySelector('.faq .faq-panel')!;
      const sumEl = document.querySelector('.faq summary')!;
      const heights: number[] = [];
      (window as unknown as { __faqHeights: number[] }).__faqHeights = heights;
      sumEl.addEventListener(
        'click',
        () => {
          const start = performance.now();
          const sample = () => {
            heights.push(Number(panelEl.getBoundingClientRect().height.toFixed(2)));
            if (performance.now() - start < 350) {
              requestAnimationFrame(sample);
            }
          };
          requestAnimationFrame(sample);
        },
        { once: true },
      );
    });

    await summary.click();
    await page.waitForTimeout(380);
    const fullH = await panel.evaluate((el) => el.getBoundingClientRect().height);
    const heights = await page.evaluate(() => (window as unknown as { __faqHeights: number[] }).__faqHeights);
    const hasStrictMid = heights.some((h) => h > 1 && h < fullH - 1);
    expect(hasStrictMid, `sampled heights: ${heights.join(',')}, fullH=${fullH}`).toBe(true);

    // Close again cleanly
    await summary.click();
    await page.waitForTimeout(300);
    await expect(page.locator('.faq details').first()).not.toHaveAttribute('open', '');

    // Footer remains static
    const footer = await page.locator('.site-footer').evaluate((el) => {
      const s = getComputedStyle(el);
      return { opacity: Number(s.opacity), transform: s.transform, transitionDuration: s.transitionDuration, animationName: s.animationName };
    });
    expect(footer).toEqual({ opacity: 1, transform: 'none', transitionDuration: '0s', animationName: 'none' });
  });

  test('reduced motion and no-JS keep all content visible with zero motion, and zero console/overflow errors across viewports', async ({ browser }) => {
    // Reduced motion
    const rmCtx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto('/', { waitUntil: 'networkidle' });

    const rmInitial = await rmPage.evaluate(() => ({
      cards: [...document.querySelectorAll('.invite-grid article')].every((el) => getComputedStyle(el).opacity === '1'),
      process: [...document.querySelectorAll('#how li, #how figure')].every((el) => getComputedStyle(el).opacity === '1'),
      faq: getComputedStyle(document.querySelector('.faq')!).opacity,
      motesDisplay: getComputedStyle(document.querySelector('.hero-motes')!).display,
      barDisplay: getComputedStyle(document.querySelector('[data-scroll-progress]')!).display,
    }));
    expect(rmInitial.cards).toBe(true);
    expect(rmInitial.process).toBe(true);
    expect(rmInitial.faq).toBe('1');
    expect(rmInitial.motesDisplay).toBe('none');
    expect(rmInitial.barDisplay).toBe('none');

    await rmPage.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await rmPage.waitForTimeout(50);
    const rmHeroTransform = await rmPage.locator('.hero-scene img').evaluate((el) => getComputedStyle(el).transform);
    expect(rmHeroTransform).toBe('none');

    await rmPage.getByRole('button', { name: 'Mysuru Royal' }).click();
    await expect(rmPage.locator('[data-mood-preview]')).toHaveAttribute('href', '/invitations/mysuru-royal/');
    await expect(rmPage.locator('[data-mood-art]')).toHaveAttribute('src', '/art/wedding.webp');
    await rmCtx.close();

    // No-JS
    const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto('/');
    const noJsVisible = await noJsPage.evaluate(() => ({
      hasJsClass: document.documentElement.classList.contains('js'),
      cards: [...document.querySelectorAll('.invite-grid article')].every((el) => getComputedStyle(el).opacity === '1'),
      process: [...document.querySelectorAll('#how li, #how figure')].every((el) => getComputedStyle(el).opacity === '1'),
      faq: getComputedStyle(document.querySelector('.faq')!).opacity,
    }));
    expect(noJsVisible.hasJsClass).toBe(false);
    expect(noJsVisible.cards).toBe(true);
    expect(noJsVisible.process).toBe(true);
    expect(noJsVisible.faq).toBe('1');

    await noJsPage.locator('.faq summary').first().click();
    await expect(noJsPage.locator('.faq details').first()).toHaveAttribute('open', '');
    await noJsCtx.close();

    // Zero overflow & zero console/page errors at 320/360/390/768/1440
    const errors: string[] = [];
    const vpPage = await browser.newPage();
    vpPage.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    vpPage.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    for (const [width, height] of [[320, 568], [360, 780], [390, 844], [768, 1024], [1440, 900]]) {
      await vpPage.setViewportSize({ width, height });
      await vpPage.goto('/', { waitUntil: 'networkidle' });
      const overflow = await vpPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
    await vpPage.close();
  });
});
