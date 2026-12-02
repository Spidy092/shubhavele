import { expect, test } from '@playwright/test';

// Per-template layout coverage (docs/per-template-layouts.md). The shared
// behaviours (RSVP, wishes, language toggle, gift QR, edit preview, .ics)
// are covered in tests/invitations.spec.ts; these tests assert what makes
// each layout distinct: its own palette, section set and section order.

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

test('emerald-arch has its own sections in artifact order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/emerald-arch/');

  // Cover: splitting panels + lanterns, opened by its own button.
  await expect(page.locator('.ea-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await expect(page.locator('.ea-cover')).toBeHidden();

  // Distinctive sections exist.
  await expect(page.locator('.ea-ticker')).toHaveCount(1);
  await expect(page.locator('.ea-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('.ea-scratch-canvas')).toHaveCount(1);
  await expect(page.locator('.ea-milestone')).toHaveCount(3);

  // Section order: countdown and scratch come before the story.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Counting Down')).toBeLessThan(indexOf(headings, 'Scratch to Reveal'));
  expect(indexOf(headings, 'Scratch to Reveal')).toBeLessThan(indexOf(headings, 'Our Story So Far'));
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'Wishes wall')).toBeLessThan(indexOf(headings, 'RSVP'));
  expect(errors).toEqual([]);
});

test('emerald-arch scratch reveal button reveals the dates', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await page.getByRole('button', { name: 'Reveal the dates without scratching' }).click();
  await expect(page.locator('[data-ea-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('.ea-scratch-under')).toContainText('Haldi & Mehendi');
  await expect(page.locator('.ea-scratch-under')).toContainText('Wedding Ceremony');
});

test('emerald-arch gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await page.locator('[data-ea-gallery-item]').first().click();
  const lightbox = page.locator('[data-ea-lightbox]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('temple-doors has its own sections in story-first order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/temple-doors/');

  // Cover: doors part via its own button.
  await expect(page.locator('.td-cover')).toBeVisible();
  await page.getByRole('button', { name: 'Open the Invitation' }).click();
  await expect(page.locator('.td-cover')).toBeHidden();

  // No emerald-isms: no arch countdown tiles, no ticker, no scratch card.
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('.td-cover')).toHaveCount(1);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await expect(page.getByText('Until the doors part')).toBeVisible();
  await expect(page.locator('.td-milestone')).toHaveCount(3);

  // Section order: story first, then venue, then celebrations, then details;
  // RSVP before wishes (the reverse of emerald-arch).
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'The Venue')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'RSVP')).toBeLessThan(indexOf(headings, 'Wishes wall'));
  expect(errors).toEqual([]);
});

test('the two templates are visibly distinct at a glance', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  const emerald = await page.evaluate(() => {
    const root = document.querySelector('.ea') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  await page.goto('/invitations/temple-doors/');
  const temple = await page.evaluate(() => {
    const root = document.querySelector('.td') as HTMLElement;
    const style = getComputedStyle(root);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(emerald.bg).not.toEqual(temple.bg);
  expect(emerald.color).not.toEqual(temple.color);
  // Emerald page base is ivory #faf5e9; temple-doors base is cream #faf0de.
  expect(emerald.bg).toMatch(/250,\s*245,\s*233/);
  expect(temple.bg).toMatch(/250,\s*240,\s*222/);
});

test('per-template pages work without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const slug of ['emerald-arch', 'temple-doors']) {
    await page.goto('/invitations/' + slug + '/');
    // No cover without JS (rendered hidden); details are readable in the DOM.
    await expect(page.locator('.ea-cover, .td-cover')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
      'href',
      /^https:\/\/www\.google\.com\/maps/,
    );
  }
  await context.close();
});

const sharedEngineTargets = [
  {
    slug: 'mysuru-royal',
    openAction: 'Enter the courtyard',
    scratchText: 'Lalitha Mahal Palace',
    revealHint: /Revealed/,
    tapOpenLabel: 'Reveal ceremony note',
    tapCloseLabel: 'Hide ceremony note',
    tapContent: 'Filter coffee',
  },
  {
    slug: 'petal-post',
    openAction: 'Open the Invitation',
    scratchText: 'Empress Botanical Garden',
    revealHint: /Revealed/,
    tapOpenLabel: 'Lift the flap to read the postscript',
    tapCloseLabel: 'Fold the flap back',
    tapContent: 'See you at the wedding',
  },
  {
    slug: 'sealed-in-gold',
    openAction: 'Open the Invitation',
    scratchText: 'Bengaluru and Pune',
    revealHint: /Revealed/,
    tapOpenLabel: 'Break the wax seal to reveal the venue',
    tapCloseLabel: 'Hide venue seal',
    tapContent: 'The Gilded Courtyard',
  },
  {
    slug: 'little-moon',
    openAction: 'Lift the clouds',
    scratchText: 'Lalbagh Botanical Garden',
    revealHint: /Revealed/,
    tapOpenLabel: 'Reveal moon note',
    tapCloseLabel: 'Hide moon note',
    tapContent: 'Nila felt the first gentle flutter',
  },
];

test('shared scratch-to-reveal and tap-to-reveal engines work across templates', async ({ page }) => {
  // Four full page loads + opens; allow extra time under full-suite load.
  test.setTimeout(120000);
  for (const item of sharedEngineTargets) {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/invitations/${item.slug}/`);
    await page.getByRole('button', { name: item.openAction }).press('Enter');

    const canvas = page.locator('[data-scratch-canvas]');
    const revealBtn = page.locator('[data-scratch-reveal]');
    const hint = page.locator('[data-scratch-hint]');
    const under = page.locator('[data-scratch-under]');

    await expect(canvas).toHaveCount(1);
    await expect(canvas).not.toHaveClass(/done/);
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    await expect(canvas).toHaveClass(/done/);
    await expect(revealBtn).toBeHidden();
    await expect(hint).toHaveText(item.revealHint);
    await expect(under).toContainText(item.scratchText);

    const tapBtn = page.locator('[data-tap-reveal]').first();
    const targetId = await tapBtn.getAttribute('aria-controls');
    expect(targetId).toBeTruthy();
    const tapTarget = page.locator(`#${targetId}`);

    await expect(tapBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(tapBtn).toHaveText(item.tapOpenLabel);
    await expect(tapTarget).toBeHidden();

    await tapBtn.press('Enter');
    await expect(tapBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(tapBtn).toHaveText(item.tapCloseLabel);
    await expect(tapTarget).toBeVisible();
    await expect(tapTarget).toContainText(item.tapContent);

    await tapBtn.click();
    await expect(tapBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(tapBtn).toHaveText(item.tapOpenLabel);
    await expect(tapTarget).toBeHidden();

    expect(errors).toEqual([]);
  }
});

test('shared scratch and tap-reveal content is readable without JavaScript', async ({ browser }) => {
  // Five page loads without JS; allow extra time under full-suite load.
  test.setTimeout(120000);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const item of [
    { slug: 'emerald-arch', scratchText: 'Wedding Ceremony', tapContent: '' },
    ...sharedEngineTargets,
  ]) {
    await page.goto(`/invitations/${item.slug}/`);
    await expect(page.locator('[data-scratch-canvas]')).toBeHidden();
    await expect(page.locator('[data-scratch-reveal]')).toBeHidden();
    await expect(page.locator('[data-scratch-under]')).toBeVisible();
    await expect(page.locator('[data-scratch-under]')).toContainText(item.scratchText);
    if (item.tapContent) {
      await expect(page.locator('[data-tap-reveal]').first()).toBeHidden();
      await expect(page.locator('[data-reveal-target]').first()).toBeVisible();
      await expect(page.locator('[data-reveal-target]').first()).toContainText(item.tapContent);
    }
  }
  await context.close();
});

test('reduced motion immediately finishes scratch cards and toggles tap-reveal cleanly', async ({ browser }) => {
  // Four page loads; allow extra time under full-suite load.
  test.setTimeout(120000);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  for (const item of [
    { slug: 'emerald-arch', openAction: 'Open the arch', scratchText: 'Wedding Ceremony', tapContent: '' },
    ...sharedEngineTargets.slice(0, 3),
  ]) {
    await page.goto(`/invitations/${item.slug}/`);
    await page.getByRole('button', { name: item.openAction }).press('Enter');
    await expect(page.locator('[data-scratch-canvas]')).toHaveClass(/done/);
    await expect(page.locator('[data-scratch-reveal]')).toBeHidden();
    await expect(page.locator('[data-scratch-hint]')).toHaveText(/Revealed/);
    await expect(page.locator('[data-scratch-under]')).toContainText(item.scratchText);
    if (item.tapContent) {
      const tapBtn = page.locator('[data-tap-reveal]').first();
      const targetId = await tapBtn.getAttribute('aria-controls');
      const tapTarget = page.locator(`#${targetId}`);
      await tapBtn.click();
      await expect(tapBtn).toHaveAttribute('aria-expanded', 'true');
      await expect(tapTarget).toBeVisible();
    }
  }
  await context.close();
});

test('naadu has its own sections in demo order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/naadu/');

  // Ticket gate: punching the ticket restyles it and starts the page.
  await expect(page.getByRole('button', { name: 'PUNCH THE TICKET' })).toBeVisible();
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
  await expect(page.locator('.na')).toHaveClass(/na-punched/);
  await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();

  // Distinctive sections exist; no RSVP form (the demo has none).
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  await expect(page.locator('.na-bus-figure')).toHaveCount(1);
  await expect(page.locator('.na-polaroid')).toHaveCount(3);
  await expect(page.locator('.na-signcard')).toHaveCount(4);
  await expect(page.locator('.na-programme-step')).toHaveCount(4);
  await expect(page.locator('.na-tile')).toHaveCount(4);
  await expect(page.locator('[data-cd-days]')).toHaveText(/^\d{2,}$/);
  await expect(page.locator('[data-scratch-canvas]')).toHaveCount(1);
  await expect(page.locator('.na-before-board')).toHaveCount(1);
  await expect(page.getByText('#AnandWedsDivya').first()).toBeVisible();

  // Section order mirrors the demo: street, families, details, bus, story,
  // events, programme, countdown, before-you-come, closing, wishes.
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Down the Orange Road')).toBeLessThan(indexOf(headings, 'Together with their families'));
  expect(indexOf(headings, 'Together with their families')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(indexOf(headings, 'You’re invited.')).toBeLessThan(indexOf(headings, 'The Wedding Special'));
  expect(indexOf(headings, 'The Wedding Special')).toBeLessThan(indexOf(headings, 'OUR STORY'));
  expect(indexOf(headings, 'OUR STORY')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'HOUR BY HOUR'));
  expect(indexOf(headings, 'HOUR BY HOUR')).toBeLessThan(indexOf(headings, 'COUNTING THE DAYS'));
  expect(indexOf(headings, 'COUNTING THE DAYS')).toBeLessThan(indexOf(headings, 'BEFORE YOU COME'));
  expect(indexOf(headings, 'BEFORE YOU COME')).toBeLessThan(indexOf(headings, 'A ticket for the couple'));
  expect(errors).toEqual([]);
});

test('naadu bell cord animates pull before revealing the wedding date banner', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  const cord = page.locator('[data-tap-reveal]');
  const cordLine = page.locator('[data-na-cord]');
  const bell = page.locator('[data-na-bell]');
  const busReveal = page.locator('.na-bus-reveal');
  const banner = page.locator('#na-bus-banner');
  await busReveal.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(busReveal).toHaveClass(/in/);
  await expect(cord).toHaveAttribute('aria-expanded', 'false');
  await expect(banner).toBeHidden();

  const [initCordBox, initBellBox, initWrapBox] = await Promise.all([
    cordLine.boundingBox(),
    bell.boundingBox(),
    busReveal.boundingBox(),
  ]);
  const initialCordHeight = initCordBox?.height ?? 0;
  const initialBellOffset = (initBellBox?.y ?? 0) - (initWrapBox?.y ?? 0);
  expect(initialCordHeight).toBeGreaterThan(40);

  // Sample in-page at 200ms, 450ms, and 700ms after the real mouse click fires,
  // avoiding Playwright IPC drift past the 1000ms timer under parallel suite load.
  const samplePromise = page.evaluate(() => {
    const cordBtn = document.querySelector<HTMLButtonElement>('[data-tap-reveal]')!;
    const cordEl = document.querySelector<HTMLElement>('[data-na-cord]')!;
    const bellEl = document.querySelector<HTMLElement>('[data-na-bell]')!;
    const wrapEl = document.querySelector<HTMLElement>('.na-bus-reveal')!;
    const bannerEl = document.querySelector<HTMLElement>('#na-bus-banner')!;
    return new Promise<
      Array<{
        t: number;
        cordH: number;
        bellOffset: number;
        expanded: string | null;
        bannerHidden: boolean;
        pulling: boolean;
      }>
    >((resolve) => {
      const samples: Array<{
        t: number;
        cordH: number;
        bellOffset: number;
        expanded: string | null;
        bannerHidden: boolean;
        pulling: boolean;
      }> = [];
      const onStart = () => {
        const t0 = performance.now();
        const take = () => {
          samples.push({
            t: Math.round(performance.now() - t0),
            cordH: cordEl.getBoundingClientRect().height,
            bellOffset: bellEl.getBoundingClientRect().y - wrapEl.getBoundingClientRect().y,
            expanded: cordBtn.getAttribute('aria-expanded'),
            bannerHidden: Boolean(bannerEl.hidden) || getComputedStyle(bannerEl).display === 'none',
            pulling: wrapEl.classList.contains('na-cord-pulling'),
          });
        };
        setTimeout(take, 200);
        setTimeout(take, 450);
        setTimeout(() => {
          take();
          resolve(samples);
        }, 700);
      };
      const observer = new MutationObserver(() => {
        if (!wrapEl.classList.contains('na-cord-pulling')) return;
        observer.disconnect();
        onStart();
      });
      observer.observe(wrapEl, { attributes: true, attributeFilter: ['class'] });
    });
  });

  await cord.click();
  const samples = await samplePromise;
  expect(samples).toHaveLength(3);
  for (const s of samples) {
    expect(s.pulling).toBe(true);
    expect(s.expanded).toBe('false');
    expect(s.bannerHidden).toBe(true);
  }
  const maxCordHeight = Math.max(...samples.map((s) => s.cordH));
  const maxBellDrop = Math.max(...samples.map((s) => s.bellOffset - initialBellOffset));
  expect(maxCordHeight).toBeGreaterThan(80);
  expect(maxBellDrop).toBeGreaterThanOrEqual(20);

  await expect(cord).toHaveAttribute('aria-expanded', 'true');
  await expect(cord).toHaveText('Hide the date');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('SATURDAY 23 January 2027');
  await expect(banner).toContainText('Save the date');

  await cord.press('Enter');
  await expect(cord).toHaveAttribute('aria-expanded', 'false');
  await expect(banner).toBeHidden();
});

test('naadu gallery lightbox opens, pages and closes', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  await page.locator('[data-na-gallery-item]').first().click();
  const lightbox = page.locator('[data-na-lightbox]');
  await expect(lightbox).toBeVisible();
  await expect(page.locator('[data-na-lb-count]')).toHaveText('1 / 3');
  await expect(page.locator('[data-na-lb-caption]')).toHaveText('The tea shop, where it began');

  await page.getByRole('button', { name: 'Next photo' }).click();
  await expect(page.locator('[data-na-lb-count]')).toHaveText('2 / 3');
  await expect(page.locator('[data-na-lb-caption]')).toHaveText('The bus stand, monsoon evening');

  await page.getByRole('button', { name: 'Previous photo' }).click();
  await expect(page.locator('[data-na-lb-count]')).toHaveText('1 / 3');

  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
});

test('naadu countdown ticks and chai sip lowers liquid level with steam', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  const secs = page.locator('[data-cd-secs]');
  const first = await secs.textContent();
  await page.waitForTimeout(1500);
  const second = await secs.textContent();
  expect(first).toMatch(/^\d{2}$/);
  expect(second).toMatch(/^\d{2}$/);
  expect(second).not.toEqual(first);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);

  const chaiScene = page.locator('[data-na-chai]');
  const liquid = page.locator('[data-na-chai-liquid]');
  const sipBtn = page.getByRole('button', { name: 'Sip the chai' });
  await chaiScene.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await sipBtn.scrollIntoViewIfNeeded();

  await expect(chaiScene).toHaveAttribute('data-sip-level', '3');
  const fullSceneTop = (await chaiScene.boundingBox())?.y ?? 0;
  const fullLiquidTop = (await liquid.boundingBox())?.y ?? 0;
  const fullOffset = fullLiquidTop - fullSceneTop;

  await sipBtn.click();
  await expect(page.locator('[data-na-sip-status]')).toHaveText(/hot, sweet/);
  await expect(chaiScene).toHaveClass(/na-sipping/);
  await expect(chaiScene).toHaveAttribute('data-sip-level', '2');
  await page.waitForTimeout(750);
  const sip1SceneTop = (await chaiScene.boundingBox())?.y ?? 0;
  const sip1LiquidTop = (await liquid.boundingBox())?.y ?? 0;
  const sip1Offset = sip1LiquidTop - sip1SceneTop;
  expect(sip1Offset).toBeGreaterThan(fullOffset + 5);

  await sipBtn.click();
  await expect(chaiScene).toHaveAttribute('data-sip-level', '1');
  await sipBtn.click();
  await expect(chaiScene).toHaveAttribute('data-sip-level', '0');
  await expect(page.locator('[data-na-sip-status]')).toHaveText(/last drop/);
  await sipBtn.click();
  await expect(chaiScene).toHaveAttribute('data-sip-level', '3');
});

test('naadu ticket punch shows hole and tearing stub before pill state', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  const stage = page.locator('[data-na-ticket-stage]');
  const hole = page.locator('[data-na-punch-hole]');
  const stub = page.locator('[data-na-ticket-stub]');

  await expect(hole).toBeHidden();
  await expect(stub).toBeHidden();

  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await Promise.all([
    expect(page.locator('.na')).toHaveClass(/na-punched/),
    expect(stage).toHaveClass(/na-punching/),
    expect(hole).toBeVisible(),
    expect(stub).toBeVisible(),
  ]);

  await page.waitForTimeout(1250);
  await expect(stage).not.toHaveClass(/na-punching/);
  await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();
});

test('naadu scroll scenes and bus drive-in respond to scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  const busFigure = page.locator('[data-na-bus]');
  const busBoard = page.locator('[data-na-bus-board]');
  const streetFigure = page.locator('[data-na-scroll="street"]');

  // At top of page, bus is still far down the road and date board is hidden.
  await expect(busBoard).toBeHidden();
  const initialBusScale = await busFigure.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--na-bus-scale') || '1'),
  );
  const initialStreetCp = await streetFigure.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--na-cp') || '0'),
  );
  expect(initialBusScale).toBeLessThan(0.6);

  // Scroll to street scene: scroll progress changes noticeably.
  await streetFigure.scrollIntoViewIfNeeded();
  await page.waitForTimeout(80);
  const midStreetCp = await streetFigure.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--na-cp') || '0'),
  );
  expect(midStreetCp).not.toBeCloseTo(initialStreetCp, 1);

  // Scroll bus into view center: bus drives up to full scale and reveals board.
  await busFigure.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(120);
  await expect(busFigure).toHaveClass(/na-bus-arrived/);
  await expect(busBoard).toBeVisible();
  await expect(busBoard).toContainText('23 JAN 2027');
  const arrivedBusScale = await busFigure.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--na-bus-scale') || '0'),
  );
  expect(arrivedBusScale).toBeGreaterThan(0.9);

  // Verify the bus art itself renders the dark date text inside the roof board (half-scale 506x506).
  const textPixelsInRoofBoard = await page.evaluate(async () => {
    const res = await fetch('/art/naadu-bus.webp');
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    // SVG roof board interior (between yellow circles): x=380..632, y=308..344 -> half-scale x=190..316, y=154..172
    const data = ctx.getImageData(190, 154, 126, 18).data;
    let darkMaroonPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r < 160 && g < 90 && b < 80) darkMaroonPixels += 1;
    }
    return darkMaroonPixels;
  });
  expect(textPixelsInRoofBoard).toBeGreaterThan(80);
});

test('naadu moving trains cross viewport continuously without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/invitations/naadu/');
  const trains = page.locator('[data-na-train]');
  await expect(trains).toHaveCount(4);

  const firstTrain = trains.first();
  const x1 = (await firstTrain.boundingBox())?.x ?? 0;
  await page.waitForTimeout(450);
  const x2 = (await firstTrain.boundingBox())?.x ?? 0;
  expect(x2).not.toEqual(x1);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('naadu falling petals change >2% of viewport pixels over 2s', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  // Position over the families board (no train track inside viewport) and let reveal settle.
  await page.locator('.na-families').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(page.locator('.na-board')).toHaveClass(/in/);
  await page.waitForTimeout(900);

  const shotA = await page.screenshot({ type: 'png' });
  await page.waitForTimeout(2000);
  const shotB = await page.screenshot({ type: 'png' });

  const changedPct = await page.evaluate(
    async ([aB64, bB64]) => {
      const load = (b64: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = 'data:image/png;base64,' + b64;
        });
      const [imgA, imgB] = await Promise.all([load(aB64), load(bB64)]);
      const canvas = document.createElement('canvas');
      canvas.width = imgA.width;
      canvas.height = imgA.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(imgA, 0, 0);
      const dataA = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(imgB, 0, 0);
      const dataB = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let changed = 0;
      const total = canvas.width * canvas.height;
      for (let i = 0; i < dataA.length; i += 4) {
        const diff =
          Math.abs(dataA[i] - dataB[i]) +
          Math.abs(dataA[i + 1] - dataB[i + 1]) +
          Math.abs(dataA[i + 2] - dataB[i + 2]);
        if (diff > 18) changed += 1;
      }
      return (changed / total) * 100;
    },
    [shotA.toString('base64'), shotB.toString('base64')],
  );

  expect(changedPct).toBeGreaterThan(2);
});

test('naadu polaroid carousel swipes, buttons and arrow keys update centred slide at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  const carousel = page.locator('[data-na-carousel]');
  const track = page.locator('[data-na-carousel-track]');
  const slides = page.locator('[data-na-slide]');
  const count = page.locator('[data-na-carousel-count]');

  await carousel.scrollIntoViewIfNeeded();
  await expect(slides.nth(1)).toHaveAttribute('data-active', 'true');
  await expect(slides.nth(1)).toHaveClass(/na-polaroid--centre/);
  await expect(count).toHaveText('2 / 3');

  // Mouse drag left on the track advances to 3 / 3 and does not open the lightbox.
  const initialScrollLeft = await track.evaluate((el) => el.scrollLeft);
  const trackBox = await track.boundingBox();
  expect(trackBox).toBeTruthy();
  if (trackBox) {
    const y = trackBox.y + trackBox.height * 0.5;
    await page.mouse.move(trackBox.x + trackBox.width * 0.72, y);
    await page.mouse.down();
    await page.mouse.move(trackBox.x + trackBox.width * 0.15, y, { steps: 10 });
    await page.mouse.up();
  }
  await expect(page.locator('[data-na-lightbox]')).toBeHidden();
  await expect(slides.nth(2)).toHaveAttribute('data-active', 'true');
  await expect(slides.nth(2)).toHaveClass(/na-polaroid--centre/);
  await expect(count).toHaveText('3 / 3');
  const draggedScrollLeft = await track.evaluate((el) => el.scrollLeft);
  expect(draggedScrollLeft).toBeGreaterThan(initialScrollLeft + 20);

  // Previous arrow returns to 2 / 3, then Next advances centred slide to 3 / 3.
  await page.getByRole('button', { name: 'Previous story photo' }).click();
  await expect(slides.nth(1)).toHaveAttribute('data-active', 'true');
  await expect(count).toHaveText('2 / 3');

  await page.getByRole('button', { name: 'Next story photo' }).click();
  await expect(slides.nth(2)).toHaveAttribute('data-active', 'true');
  await expect(slides.nth(2)).toHaveClass(/na-polaroid--centre/);
  await expect(count).toHaveText('3 / 3');

  // Keyboard ArrowLeft steps back to 2 / 3, then 1 / 3.
  await track.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(slides.nth(1)).toHaveAttribute('data-active', 'true');
  await expect(count).toHaveText('2 / 3');

  await page.keyboard.press('ArrowLeft');
  await expect(slides.nth(0)).toHaveAttribute('data-active', 'true');
  await expect(count).toHaveText('1 / 3');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('naadu scratch stub reveals the date', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
  await page.getByRole('button', { name: 'Reveal the date without scratching' }).click();
  await expect(page.locator('[data-na-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('[data-scratch-under]')).toContainText('Saturday 23 January 2027');
  await expect(page.locator('[data-scratch-under]')).toContainText('The Village Green, Vellavoor');
});

test('naadu details are readable without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/invitations/naadu/');
  // No ticket button without JS; the invitation itself stays readable.
  await expect(page.getByRole('button', { name: 'PUNCH THE TICKET' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps/,
  );
  await expect(page.locator('#na-bus-banner')).toBeVisible();
  await expect(page.locator('#na-bus-banner')).toContainText('SATURDAY 23 January 2027');
  await expect(page.locator('[data-scratch-canvas]')).toBeHidden();
  await expect(page.locator('[data-scratch-reveal]')).toBeHidden();
  await expect(page.locator('[data-scratch-under]')).toBeVisible();
  await expect(page.locator('[data-scratch-under]')).toContainText('Saturday 23 January 2027');
  await expect(page.getByRole('heading', { name: 'Engagement' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reception' })).toBeVisible();
  await expect(page.getByText('BEFORE YOU COME')).toBeVisible();
  await context.close();
});

test('naadu reduced motion finishes the scratch stub immediately', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
  await expect(page.locator('[data-scratch-canvas]')).toHaveClass(/done/);
  await expect(page.locator('[data-scratch-reveal]')).toBeHidden();
  await expect(page.locator('[data-na-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('[data-scratch-under]')).toContainText('Saturday 23 January 2027');
  // The bus sits at its final size with no drive-in motion.
  await expect(page.locator('.na-bus-figure')).toHaveClass(/in/);
  await context.close();
});

test('pointer drag scratches the foil and triggers reveal at threshold', async ({ page }) => {
  await page.goto('/invitations/marigold-courtyard/');
  await page.getByRole('button', { name: 'Open the Invitation' }).press('Enter');

  const canvas = page.locator('[data-scratch-canvas]');
  const revealBtn = page.locator('[data-scratch-reveal]');
  const hint = page.locator('[data-scratch-hint]');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;

  // Sweep across the foil in horizontal bands to clear past the 42% threshold.
  for (let row = 0.2; row <= 0.82; row += 0.14) {
    const y = box.y + box.height * row;
    await page.mouse.move(box.x + box.width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 10 });
    await page.mouse.up();
  }

  await expect(canvas).toHaveClass(/done/);
  await expect(revealBtn).toBeHidden();
  await expect(hint).toHaveText(/Revealed/);
});
