import { expect, test } from '@playwright/test';

const expectedTemplates = [
  { id: 'mysuru-royal', name: 'Mysuru Royal' },
  { id: 'lotus-lights', name: 'Lotus Lights' },
  { id: 'mallige-morning', name: 'Mallige Morning' },
  { id: 'marigold-courtyard', name: 'Marigold Courtyard' },
  { id: 'petal-post', name: 'Petal Post' },
  { id: 'silk-and-kolam', name: 'Silk & Kolam' },
  { id: 'emerald-arch', name: 'Emerald Arch' },
  { id: 'temple-doors', name: 'Temple Doors' },
  { id: 'sealed-in-gold', name: 'Sealed in Gold' },
  { id: 'peacock-hall-3d', name: 'Peacock Hall 3D' },
  { id: 'naadu', name: 'Naadu' },
  { id: 'royal-nikah-emerald', name: 'Royal Nikah Emerald' },
  { id: 'kalyanam', name: 'Kalyanam' },
  { id: 'deepa-muhurtham', name: 'Deepa Muhurtham' },
  { id: 'chandni-mahal-3d', name: 'Chandni Mahal 3D' },
  { id: 'classic-ivory', name: 'Classic Ivory' },
  { id: 'rajdwar', name: 'Rajdwar' },
  { id: 'blush-minimal', name: 'Blush Minimal' },
  { id: 'deepotsav', name: 'Deepotsav' },
  { id: 'ivory-editorial', name: 'Ivory Editorial' },
  { id: 'cinematic-night', name: 'Cinematic Night' },
  { id: 'thiruvathira', name: 'Thiruvathira' },
  { id: 'kankotri', name: 'Kankotri' },
  { id: 'panna', name: 'Panna' },
  { id: 'bengaluru-in-bloom', name: 'Bengaluru in Bloom' },
  { id: 'woodland-birthday', name: 'Woodland Birthday' },
  { id: 'nam-mane', name: 'Nam Mane' },
  { id: 'little-moon', name: 'Little Moon' },
  { id: 'midnight-groove', name: 'Midnight Groove' },
];

const templateCount = expectedTemplates.length;

test.describe('Invitation templates 3D showcase carousel', () => {
  test('renders every ordered card directly above #collection and every linked route returns 200', async ({ page, request }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');

    const showcase = page.locator('section.showcase');
    await expect(showcase).toBeVisible();
    await expect(showcase).toHaveClass(/carousel-active/);

    // Showcase appears directly above #collection in DOM and vertical order.
    const boxes = await page.evaluate(() => {
      const s = document.querySelector('section.showcase');
      const c = document.querySelector('section#collection');
      return {
        isPreviousSibling: s?.nextElementSibling === c,
        sBottom: s?.getBoundingClientRect().bottom ?? 0,
        cTop: c?.getBoundingClientRect().top ?? 0,
      };
    });
    expect(boxes.isPreviousSibling).toBe(true);
    expect(boxes.sBottom).toBeLessThanOrEqual(boxes.cTop + 2);

    await expect(showcase.locator('#showcase-title')).toHaveText(`${templateCount} invitation templates`);
    const stripText = await showcase.locator('.showcase-strip').innerText();
    let lastPos = -1;
    for (const item of expectedTemplates) {
      const pos = stripText.indexOf(item.name);
      expect(pos, `${item.name} in strip`).toBeGreaterThan(lastPos);
      lastPos = pos;
    }
    expect(stripText).toContain('— in one turning ring.');

    const cards = showcase.locator('[data-showcase-card]');
    await expect(cards).toHaveCount(templateCount);
    for (let i = 0; i < expectedTemplates.length; i += 1) {
      const card = cards.nth(i);
      const href = await card.getAttribute('href');
      expect(href).toBe(`/invitations/${expectedTemplates[i].id}/`);
      const res = await request.get(href!);
      expect(res.status(), href!).toBe(200);
    }

    const browse = showcase.getByRole('link', { name: 'Browse All Templates' });
    await expect(browse).toHaveAttribute('href', '#collection');

    expect(errors).toEqual([]);
  });

  test('auto-rotates continuously at ~4s per card (sampled at 0s, 5s, 10s, 20s) and updates aria-live status', async ({ page }) => {
    test.setTimeout(45000);
    await page.goto('/');

    await expect(page.locator('section.showcase')).toHaveClass(/carousel-active/);

    const sample = async () => {
      return page.evaluate(() => {
        const r = document.querySelector<HTMLElement>('[data-showcase-ring]')!;
        const s = document.querySelector<HTMLElement>('[data-showcase-status]')!;
        return {
          frontIndex: Number(r.dataset.frontIndex),
          angle: parseFloat(r.style.getPropertyValue('--ring-angle') || '0'),
          statusText: s.textContent ?? '',
        };
      });
    };

    const s0 = await sample();
    expect(s0.statusText).toMatch(new RegExp(`^Showing .+ — [0-9]+ of ${templateCount}$`));

    await page.waitForTimeout(5000);
    const s5 = await sample();

    await page.waitForTimeout(5000);
    const s10 = await sample();

    await page.waitForTimeout(10000);
    const s20 = await sample();

    // Must advance over 10s and 20s at roughly one card per four seconds.
    expect(s10.frontIndex).not.toBe(s0.frontIndex);
    expect(s20.frontIndex).not.toBe(s10.frontIndex);
    const delta10 = Math.abs(s10.angle - s0.angle);
    const delta20 = Math.abs(s20.angle - s0.angle);
    const degreesPerCard = 360 / templateCount;
    expect(delta10 / degreesPerCard).toBeGreaterThan(1.85);
    expect(delta10 / degreesPerCard).toBeLessThan(3.15);
    expect(delta20 / degreesPerCard).toBeGreaterThan(3.75);
    expect(delta20 / degreesPerCard).toBeLessThan(6.25);
    expect(s5.angle).not.toBe(s0.angle);
    expect(s20.statusText).toContain(`— ${s20.frontIndex + 1} of ${templateCount}`);
  });

  test('pauses while pointer hovers the stage (5s) and resumes 3s after hover ends', async ({ page }) => {
    test.setTimeout(25000);
    await page.goto('/');
    const stage = page.locator('[data-showcase-stage]');
    const ring = page.locator('[data-showcase-ring]');
    await stage.scrollIntoViewIfNeeded();
    const box = (await stage.boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(150);

    const beforeHover = await ring.evaluate((el) => ({
      index: el.dataset.frontIndex,
      angle: parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    }));

    await page.waitForTimeout(5000);

    const afterHover = await ring.evaluate((el) => ({
      index: el.dataset.frontIndex,
      angle: parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    }));
    expect(afterHover.index).toBe(beforeHover.index);
    expect(afterHover.angle).toBeCloseTo(beforeHover.angle, 1);

    // Move pointer away and verify it stays paused briefly then resumes after 3s.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1200);
    const beforeResume = await ring.evaluate((el) =>
      parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    );
    expect(beforeResume).toBeCloseTo(afterHover.angle, 1);

    await page.waitForTimeout(3000);
    const afterResume = await ring.evaluate((el) =>
      parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    );
    expect(Math.abs(afterResume - afterHover.angle)).toBeGreaterThan(3);
  });

  test('horizontal drag (>100px) changes front card and arrows step one card per press', async ({ page }) => {
    await page.goto('/');
    const stage = page.locator('[data-showcase-stage]');
    const ring = page.locator('[data-showcase-ring]');
    await stage.scrollIntoViewIfNeeded();

    const prevBtn = page.getByRole('button', { name: 'Previous template' });
    const nextBtn = page.getByRole('button', { name: 'Next template' });

    const startIdx = Number(await ring.getAttribute('data-front-index'));
    await nextBtn.click();
    await expect(ring).toHaveAttribute('data-front-index', String((startIdx + 1) % templateCount), { timeout: 2000 });
    await page.waitForTimeout(450);

    const afterFirstNext = Number(await ring.getAttribute('data-front-index'));
    await nextBtn.click();
    await expect(ring).toHaveAttribute('data-front-index', String((afterFirstNext + 1) % templateCount), { timeout: 2000 });
    await page.waitForTimeout(450);

    const afterSecondNext = Number(await ring.getAttribute('data-front-index'));
    await prevBtn.click();
    await expect(ring).toHaveAttribute('data-front-index', String((afterSecondNext + templateCount - 1) % templateCount), { timeout: 2000 });
    await page.waitForTimeout(450);

    // Drag horizontally by > 100px on the stage.
    const box = (await stage.boundingBox())!;
    const beforeDragIdx = Number(await ring.getAttribute('data-front-index'));
    const beforeDragAngle = await ring.evaluate((el) =>
      parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    );
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx + 70, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 70, cy, { steps: 10 });
    await page.mouse.up();

    const afterDragIdx = Number(await ring.getAttribute('data-front-index'));
    const afterDragAngle = await ring.evaluate((el) =>
      parseFloat((el as HTMLElement).style.getPropertyValue('--ring-angle') || '0'),
    );
    expect(Math.abs(afterDragAngle - beforeDragAngle)).toBeGreaterThanOrEqual(26);
    expect(afterDragIdx).not.toBe(beforeDragIdx);
  });

  test('supports touch swipe on mobile with zero horizontal overflow across 320/360/390/768/1440', async ({ browser }) => {
    const widths = [
      [320, 568],
      [360, 780],
      [390, 844],
      [768, 1024],
      [1440, 900],
    ];
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const radii: Record<number, number> = {};
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(page.locator('section.showcase')).toHaveClass(/carousel-active/);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
      radii[width] = await page.locator('[data-showcase-ring]').evaluate((el) =>
        parseFloat((el as HTMLElement).style.getPropertyValue('--ring-r') || '0'),
      );
    }
    expect(radii[320]).toBeLessThan(radii[768]);
    expect(radii[768]).toBeLessThan(radii[1440]);
    expect(errors).toEqual([]);
    await page.close();

    // Touch swipe at 390px
    const touchCtx = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const touchPage = await touchCtx.newPage();
    await touchPage.goto('/');
    const stage = touchPage.locator('[data-showcase-stage]');
    await stage.scrollIntoViewIfNeeded();
    const touchAction = await stage.evaluate((el) => getComputedStyle(el).touchAction);
    expect(touchAction).toContain('pan-y');

    const ring = touchPage.locator('[data-showcase-ring]');
    const beforeIdx = Number(await ring.getAttribute('data-front-index'));
    const box = (await stage.boundingBox())!;
    await touchPage.evaluate(async ({ x, y }) => {
      const target = document.querySelector('[data-showcase-stage]')!;
      target.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: x + 65, clientY: y, bubbles: true }));
      for (let step = 1; step <= 6; step += 1) {
        target.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: x + 65 - step * 22, clientY: y, bubbles: true }));
      }
      target.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: x - 67, clientY: y, bubbles: true }));
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });

    const afterIdx = Number(await ring.getAttribute('data-front-index'));
    expect(afterIdx).not.toBe(beforeIdx);
    await touchCtx.close();
  });

  test('renders static complete grid under reduced motion and without JavaScript', async ({ browser }) => {
    const rmCtx = await browser.newContext({ reducedMotion: 'reduce' });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto('/');
    const rmShowcase = rmPage.locator('section.showcase');
    await expect(rmShowcase).not.toHaveClass(/carousel-active/);
    await expect(rmShowcase.locator('[data-showcase-controls]')).toBeHidden();
    await expect(rmShowcase.locator('[data-showcase-card]')).toHaveCount(templateCount);
    await expect(rmShowcase.locator('[data-showcase-card]').first()).toBeVisible();
    await expect(rmShowcase.locator('[data-showcase-card]').last()).toBeVisible();
    const angleBefore = await rmShowcase.locator('[data-showcase-ring]').evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue('--ring-angle'),
    );
    await rmPage.waitForTimeout(1500);
    const angleAfter = await rmShowcase.locator('[data-showcase-ring]').evaluate((el) =>
      (el as HTMLElement).style.getPropertyValue('--ring-angle'),
    );
    expect(angleBefore).toBe('');
    expect(angleAfter).toBe('');
    await rmCtx.close();

    const noJsCtx = await browser.newContext({ javaScriptEnabled: false });
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto('/');
    const noJsShowcase = noJsPage.locator('section.showcase');
    await expect(noJsShowcase).not.toHaveClass(/carousel-active/);
    await expect(noJsShowcase.locator('[data-showcase-card]')).toHaveCount(templateCount);
    await expect(noJsShowcase.locator('[data-showcase-card]').first()).toBeVisible();
    await expect(noJsShowcase.locator('[data-showcase-card]').last()).toBeVisible();
    await expect(noJsShowcase.getByRole('link', { name: 'Browse All Templates' })).toBeVisible();
    await noJsCtx.close();
  });
});
