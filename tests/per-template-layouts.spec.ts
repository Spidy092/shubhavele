import { expect, test, type Page } from '@playwright/test';

// Per-template layout coverage (docs/per-template-layouts.md). The shared
// behaviours (wishes, language toggle, gift QR, edit preview, .ics)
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

  // Cover: splitting panels + lanterns, auto-playing open on load.
  await expect(page.locator('.ea-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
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
  expect(headings).not.toContain('RSVP');
  expect(errors).toEqual([]);
});

test('emerald-arch scratch card reveals the dates on Tab-focus', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  // The reveal button is gone (fix round, 2026-12-03): Tab-focus on the
  // card itself reveals the dates, with no click or keypress.
  const card = page.locator('[data-scratch-card]');
  await card.scrollIntoViewIfNeeded();
  let focused = false;
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    focused = await card.evaluate((el) => document.activeElement === el);
    if (focused) break;
  }
  expect(focused).toBe(true);
  await expect(page.locator('[data-ea-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('.ea-scratch-under')).toContainText('Haldi & Mehendi');
  await expect(page.locator('.ea-scratch-under')).toContainText('Wedding Ceremony');
});

test('emerald-arch gallery lightbox opens and closes', async ({ page }) => {
  await page.goto('/invitations/emerald-arch/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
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

  // Cover: doors part by themselves on load (eInvit Heritage Gate behaviour).
  await expect(page.locator('.td-cover')).toBeVisible();
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  await expect(page.locator('.td-cover')).toBeHidden();

  // No emerald-isms: no arch countdown tiles, no ticker, no scratch card.
  await expect(page.locator('[data-cd-days]')).toHaveCount(0);
  await expect(page.locator('.td-cover')).toHaveCount(1);
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await expect(page.getByText('Until the doors part')).toBeVisible();
  await expect(page.locator('.td-milestone')).toHaveCount(3);

  // Section order: story first, then venue, then celebrations, then details;
  const headings = await headingOrder(page);
  expect(indexOf(headings, 'Our Story So Far')).toBeLessThan(indexOf(headings, 'The Venue'));
  expect(indexOf(headings, 'The Venue')).toBeLessThan(indexOf(headings, 'The Celebrations'));
  expect(indexOf(headings, 'The Celebrations')).toBeLessThan(indexOf(headings, 'You’re invited.'));
  expect(headings).not.toContain('RSVP');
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
    scratchText: 'Lalitha Mahal Palace',
    revealHint: /Revealed/,
    // Former tap-to-reveal ceremony note; now a scroll reveal, always shown on scroll.
    noteContent: 'Filter coffee',
  },
  {
    slug: 'petal-post',
    scratchText: 'Empress Botanical Garden',
    revealHint: /Revealed/,
    noteContent: 'See you at the wedding',
  },
  {
    slug: 'sealed-in-gold',
    scratchText: 'Bengaluru and Pune',
    revealHint: /Revealed/,
    noteContent: 'The Gilded Courtyard',
    noteIsVenueHeading: true,
  },
  {
    slug: 'little-moon',
    scratchText: 'Lalbagh Botanical Garden',
    revealHint: /Revealed/,
    noteContent: 'Nila felt the first gentle flutter',
  },
];

function sharedRevealNote(page: Page, item: { noteContent: string; noteIsVenueHeading?: boolean }) {
  // Sealed in Gold also repeats the venue inside an intentionally closed date disclosure.
  if (item.noteIsVenueHeading) {
    return page.getByRole('region', { name: item.noteContent, exact: true })
      .getByRole('heading', { name: item.noteContent, exact: true, level: 2 });
  }
  return page.getByText(item.noteContent).first();
}

test('shared scratch-by-drag and scroll-reveal work across templates', async ({ page }) => {
  // Four full page loads + auto-play opens; allow extra time under full-suite load.
  test.setTimeout(120000);
  for (const item of sharedEngineTargets) {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/invitations/${item.slug}/`);
    // Openings auto-play; wait for the scene instead of clicking an open button.
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });

    const canvas = page.locator('[data-scratch-canvas]');
    const hint = page.locator('[data-scratch-hint]');
    const under = page.locator('[data-scratch-under]');

    await expect(canvas).toHaveCount(1);
    await expect(canvas).not.toHaveClass(/done/);
    // No reveal button any more (fix round, 2026-12-03): drag is the
    // primary path and Tab-focus is the keyboard path.
    await expect(page.locator('[data-scratch-reveal]')).toHaveCount(0);
    // Drag is the primary path: the hint says so.
    await expect(hint).toHaveText(/Drag/);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    if (box) {
      for (let row = 0.2; row <= 0.82; row += 0.14) {
        const y = box.y + box.height * row;
        await page.mouse.move(box.x + box.width * 0.1, y);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.9, y, { steps: 10 });
        await page.mouse.up();
      }
    }
    await expect(canvas).toHaveClass(/done/);
    await expect(hint).toHaveText(item.revealHint);
    await expect(under).toContainText(item.scratchText);

    // The former tap-to-reveal note is now a scroll reveal: no button gates
    // it, and scrolling it into view reveals it.
    await expect(page.locator('[data-tap-reveal]')).toHaveCount(0);
    const note = sharedRevealNote(page, item);
    const noteHost = item.noteIsVenueHeading ? note : page.locator('[data-scroll-reveal]', { hasText: item.noteContent }).first();
    await noteHost.scrollIntoViewIfNeeded();
    await expect(noteHost).toHaveClass(/in/);
    await expect(note).toBeVisible();

    expect(errors).toEqual([]);
  }
});

test('shared scratch and scroll-reveal content is readable without JavaScript', async ({ browser }) => {
  // Five page loads without JS; allow extra time under full-suite load.
  test.setTimeout(120000);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const item of [
    { slug: 'emerald-arch', scratchText: 'Wedding Ceremony', noteContent: '' },
    ...sharedEngineTargets,
  ]) {
    await page.goto(`/invitations/${item.slug}/`);
    await expect(page.locator('[data-scratch-canvas]')).toBeHidden();
    await expect(page.locator('[data-scratch-reveal]')).toHaveCount(0);
    await expect(page.locator('[data-scratch-under]')).toBeVisible();
    await expect(page.locator('[data-scratch-under]')).toContainText(item.scratchText);
    if (item.noteContent) {
      // No tap-to-reveal buttons anywhere; the former reveal notes are plain
      // readable text without scripting.
      await expect(page.locator('[data-tap-reveal]')).toHaveCount(0);
      await expect(sharedRevealNote(page, item)).toBeVisible();
    }
  }
  await context.close();
});

test('reduced motion immediately finishes scratch cards and shows scroll reveals', async ({ browser }) => {
  // Four page loads; allow extra time under full-suite load.
  test.setTimeout(120000);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  for (const item of [
    { slug: 'emerald-arch', scratchText: 'Wedding Ceremony', noteContent: '' },
    ...sharedEngineTargets.slice(0, 3),
  ]) {
    await page.goto(`/invitations/${item.slug}/`);
    // Openings auto-play instantly under reduced motion; no click needed.
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    await expect(page.locator('[data-scratch-canvas]')).toHaveClass(/done/);
    await expect(page.locator('[data-scratch-reveal]')).toHaveCount(0);
    await expect(page.locator('[data-scratch-hint]')).toHaveText(/Revealed/);
    await expect(page.locator('[data-scratch-under]')).toContainText(item.scratchText);
    if (item.noteContent) {
      await expect(page.locator('[data-tap-reveal]')).toHaveCount(0);
      await expect(sharedRevealNote(page, item)).toBeVisible();
    }
  }
  await context.close();
});

test('naadu has its own sections in demo order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/invitations/naadu/');

  // Naadu opens only after a guest punches the ticket.
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });
  await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();

  // Distinctive sections exist; no RSVP form (the demo has none).
  await expect(page.locator('[data-rsvp]')).toHaveCount(0);
  await expect(page.locator('.na-bus-figure')).toHaveCount(1);
  await expect(page.locator('.na-polaroid')).toHaveCount(3);
  await expect(page.locator('.na-signcard')).toHaveCount(4);
  await expect(page.locator('.na-programme-step')).toHaveCount(4);
  await expect(page.locator('.na-tile')).toHaveCount(4);
  const days = page.locator('[data-cd-days]');
  await expect(days).toHaveCount(2);
  await expect(days).toHaveText([/^\d{2,}$/, /^\d{2,}$/]);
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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

  const secs = page.locator('[data-cd-secs]');
  await expect(secs).toHaveCount(2);
  await expect(secs).toHaveText([/^\d{2}$/, /^\d{2}$/]);
  const first = await secs.allTextContents();
  await page.waitForTimeout(1500);
  const second = await secs.allTextContents();
  expect(first[0]).toBe(first[1]);
  expect(second[0]).toBe(second[1]);
  expect(second[0]).toMatch(/^\d{2}$/);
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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });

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

test('naadu scratch stub reveals the date on Tab-focus', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });
  // The reveal button is gone (fix round, 2026-12-03): Tab-focus on the
  // card itself reveals the date, with no click or keypress.
  const card = page.locator('[data-scratch-card]');
  await card.scrollIntoViewIfNeeded();
  let focused = false;
  for (let i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    focused = await card.evaluate((el) => document.activeElement === el);
    if (focused) break;
  }
  expect(focused).toBe(true);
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
  await expect(page.locator('[data-scratch-reveal]')).toHaveCount(0);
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
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await expect(page.locator('.na')).toHaveClass(/na-punched/, { timeout: 10000 });
  await expect(page.locator('[data-scratch-canvas]')).toHaveClass(/done/);
  await expect(page.locator('[data-scratch-reveal]')).toHaveCount(0);
  await expect(page.locator('[data-na-scratch-hint]')).toHaveText(/Revealed/);
  await expect(page.locator('[data-scratch-under]')).toContainText('Saturday 23 January 2027');
  // The bus sits at its final size with no drive-in motion.
  await expect(page.locator('.na-bus-figure')).toHaveClass(/in/);
  await context.close();
});

test('pointer drag scratches the foil and triggers reveal at threshold', async ({ page }) => {
  await page.goto('/invitations/marigold-courtyard/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });

  const canvas = page.locator('[data-scratch-canvas]');
  const hint = page.locator('[data-scratch-hint]');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;

  // Foil coverage, sampled the same way the engine measures it (alpha channel,
  // every 40th pixel): erased % must cross the 42% reveal threshold.
  const erasedPct = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext('2d')!;
      const data = ctx.getImageData(0, 0, el.width, el.height).data;
      let total = 0;
      let cleared = 0;
      for (let i = 3; i < data.length; i += 160) {
        total += 1;
        if (data[i] === 0) cleared += 1;
      }
      return total ? Math.round((cleared / total) * 100) : 0;
    });
  const erasedBefore = await erasedPct();
  expect(erasedBefore).toBeLessThan(42);

  // Sweep across the foil in horizontal bands to clear past the 42% threshold.
  for (let row = 0.2; row <= 0.82; row += 0.14) {
    const y = box.y + box.height * row;
    await page.mouse.move(box.x + box.width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 10 });
    await page.mouse.up();
  }

  await expect(canvas).toHaveClass(/done/);
  await expect(hint).toHaveText(/Revealed/);
  const erasedAfter = await erasedPct();
  console.log(`[scratch] marigold foil erased: ${erasedBefore}% -> ${erasedAfter}% (threshold 42%)`);
  expect(erasedAfter).toBeGreaterThanOrEqual(42);
});

test('scratch card reveals on keyboard Tab-focus alone, with no click or keypress', async ({
  page,
}) => {
  test.setTimeout(300000);
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    const card = page.locator('[data-scratch-card]');
    await expect(card).toHaveCount(1);
    await expect(page.locator('[data-scratch-canvas]')).not.toHaveClass(/done/);
    await card.scrollIntoViewIfNeeded();
    // Tab from the top of the page until the scratch card itself has focus.
    let focused = false;
    for (let i = 0; i < 120; i += 1) {
      await page.keyboard.press('Tab');
      focused = await card.evaluate((el) => document.activeElement === el);
      if (focused) break;
    }
    if (!focused) {
      failures.push(`${slug}: Tab never reached the scratch card`);
      continue;
    }
    // Focus alone — no click, no keypress — must clear the foil.
    await expect(page.locator('[data-scratch-canvas]')).toHaveClass(/done/, { timeout: 5000 });
    await expect(page.locator('[data-scratch-hint]')).toHaveText(/Revealed/);
    console.log(`[scratch-focus] ${slug}: foil cleared by Tab-focus alone`);
  }
  expect(failures).toEqual([]);
});

test('mouse click on the scratch card does NOT clear the foil; drag still reveals', async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto('/invitations/marigold-courtyard/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
  const canvas = page.locator('[data-scratch-canvas]');
  const hint = page.locator('[data-scratch-hint]');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;
  const erasedPct = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext('2d')!;
      const data = ctx.getImageData(0, 0, el.width, el.height).data;
      let total = 0;
      let cleared = 0;
      for (let i = 3; i < data.length; i += 160) {
        total += 1;
        if (data[i] === 0) cleared += 1;
      }
      return total ? Math.round((cleared / total) * 100) : 0;
    });
  expect(await erasedPct()).toBeLessThan(42);
  // A plain mouse click focuses the card, but :focus-visible does not match
  // for mouse focus, so the foil must stay.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  await expect(canvas).not.toHaveClass(/done/);
  await expect(hint).not.toHaveText(/Revealed/);
  expect(await erasedPct()).toBeLessThan(42);
  // Drag still reveals 0% -> >= 42% as before.
  for (let row = 0.2; row <= 0.82; row += 0.14) {
    const y = box.y + box.height * row;
    await page.mouse.move(box.x + box.width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 10 });
    await page.mouse.up();
  }
  await expect(canvas).toHaveClass(/done/);
  await expect(hint).toHaveText(/Revealed/);
  const erasedAfter = await erasedPct();
  console.log(`[scratch-guard] marigold click kept foil, drag erased ${erasedAfter}% (threshold 42%)`);
  expect(erasedAfter).toBeGreaterThanOrEqual(42);
});

/* ---------- Button-free interaction model (2026-12-03 rebuild) ---------- */

const buttonFreeRoutes = [
  'emerald-arch',
  'temple-doors',
  'sealed-in-gold',
  'peacock-hall-3d',
  'mysuru-royal',
  'lotus-lights',
  'mallige-morning',
  'marigold-courtyard',
  'petal-post',
  'silk-and-kolam',
  'woodland-birthday',
  'nam-mane',
  'little-moon',
  'naadu',
];

test('openings resolve on load or after the Naadu ticket punch', async ({ page }) => {
  // Sealed-in-gold auto-plays over 12s, temple-doors over 8s; allow headroom.
  test.setTimeout(180000);
  for (const slug of buttonFreeRoutes) {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    // The open control has become the post-open "View event details" action.
    await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();
    expect(errors).toEqual([]);
  }
});

test('temple doors part during the opening window and the gold seal cracks first', async ({ page }) => {
  // Temple doors: the parting choreography starts at once and finishes by ~8s.
  await page.goto('/invitations/temple-doors/');
  await expect(page.locator('.td-cover')).toHaveClass(/td-cover--parting/, { timeout: 3000 });
  await expect(page.locator('.td-cover')).toBeHidden({ timeout: 12000 });

  // Sealed-in-gold: the seal crack draws itself (eInvit Royal Seal behaviour)
  // well before the gatefold finishes opening at ~12s.
  await page.goto('/invitations/sealed-in-gold/');
  await page.waitForTimeout(3200);
  const crack = await page.evaluate(() => {
    const el = document.querySelector<SVGGeometryElement>('.sig-crack-main');
    if (!el) return null;
    const style = getComputedStyle(el);
    return { offset: parseFloat(style.strokeDashoffset), opacity: parseFloat(style.opacity) };
  });
  expect(crack).not.toBeNull();
  expect(crack!.opacity).toBeGreaterThan(0);
  expect(crack!.offset).toBeLessThan(100);
  await expect(page.locator('.sig-cover')).toBeHidden({ timeout: 15000 });
});

test('sections reveal on scroll and the scroll-progress bar fills', async ({ page }) => {
  await page.goto('/invitations/mysuru-royal/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });

  const bar = page.locator('[data-scroll-progress-bar]');
  await expect(bar).toHaveCount(1);
  // At progress 0 the bar is scaleX(0) — zero-width, so Playwright counts it
  // hidden; assert on its data-progress attribute instead.
  const topProgress = await bar.evaluate((el) => parseFloat(el.dataset.progress ?? '0'));
  expect(topProgress).toBeLessThan(0.05);

  // The wishes form sits below the fold: hidden until scrolled into view.
  const wishes = page.locator('[data-wish-form]');
  await expect(wishes).not.toHaveClass(/in/);
  await wishes.scrollIntoViewIfNeeded();
  await expect(wishes).toHaveClass(/in/);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  const bottomProgress = await bar.evaluate((el) => parseFloat(el.dataset.progress ?? '0'));
  expect(bottomProgress).toBeGreaterThan(0.8);
  // At progress > 0 the bar has non-zero width and is visible.
  await expect(bar).toBeVisible();
});

test('peacock 3D card tilts on pointer move, zooms on wheel, drags to rotate and spins 360 to reveal events', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/invitations/peacock-hall-3d/');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });

  const stage = page.locator('[data-ph-card-stage]');
  const scene = page.locator('[data-scene="card-3d"]');
  await stage.scrollIntoViewIfNeeded();
  const sceneBox = await scene.boundingBox();
  expect(sceneBox).toBeTruthy();
  if (!sceneBox) return;

  // Pointer-move tilt (the behaviour Toran lacked on desktop): moving across
  // the scene without pressing tilts the card.
  await page.mouse.move(sceneBox.x + sceneBox.width * 0.2, sceneBox.y + sceneBox.height * 0.5);
  await page.mouse.move(sceneBox.x + sceneBox.width * 0.85, sceneBox.y + sceneBox.height * 0.5, { steps: 8 });
  const tiltY = await stage.evaluate((el) => parseFloat(el.dataset.tiltY ?? '0'));
  expect(Math.abs(tiltY)).toBeGreaterThan(2);

  // Wheel over the scene zooms the card.
  await page.mouse.move(sceneBox.x + sceneBox.width * 0.5, sceneBox.y + sceneBox.height * 0.5);
  await page.mouse.wheel(0, -600);
  const zoom = await stage.evaluate((el) => parseFloat(el.dataset.zoom ?? '1'));
  expect(zoom).toBeGreaterThan(1);

  // Drag rotates the card freely in 3D.
  const rotYBefore = await stage.evaluate((el) => parseFloat(el.dataset.rotY ?? '0'));
  const stageBox = await stage.boundingBox();
  expect(stageBox).toBeTruthy();
  if (stageBox) {
    const y = stageBox.y + stageBox.height * 0.5;
    await page.mouse.move(stageBox.x + stageBox.width * 0.3, y);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + stageBox.width * 0.6, y, { steps: 10 });
    await page.mouse.up();
  }
  const rotYAfter = await stage.evaluate((el) => parseFloat(el.dataset.rotY ?? '0'));
  const dragDegrees = Math.abs(rotYAfter - rotYBefore);
  console.log(`[drag-3d] peacock rotation change: ${dragDegrees.toFixed(1)} degrees`);
  expect(dragDegrees).toBeGreaterThan(30);

  // A full 360-degree drag spin reveals the events list on the back.
  // Re-measure the card box: after the small drag the card sits rotated, so
  // drag from inside its current bounds and travel a fixed 520px (pointer
  // capture keeps the drag on the card even past its edge).
  const spinBox = await stage.boundingBox();
  expect(spinBox).toBeTruthy();
  if (spinBox) {
    const y = spinBox.y + spinBox.height * 0.5;
    const startX = spinBox.x + spinBox.width * 0.2;
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX + 520, y, { steps: 24 });
    await page.mouse.up();
  }
  await expect(scene).toHaveClass(/flipped/);
  await expect(scene).toHaveClass(/ph-showing-back/);
  await expect(page.locator('[data-scene-back]')).toHaveAttribute('aria-hidden', 'false');
});

test('ambient particles move on a shared-engine template', async ({ page }) => {
  await page.goto('/invitations/mysuru-royal/');
  await expect(page.locator('[data-ambient-particles]')).toHaveCount(1);
  const changed = await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-ambient-particles]')!;
    const ctx = canvas.getContext('2d')!;
    const snap = () => {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const out = new Uint8Array(Math.ceil(data.length / 16));
      for (let i = 0, j = 0; i < data.length; i += 16, j += 1) {
        out[j] = data[i] + data[i + 1] + data[i + 2];
      }
      return out;
    };
    const a = snap();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const b = snap();
    let changedPixels = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (Math.abs(a[i] - b[i]) > 12) changedPixels += 1;
    }
    return changedPixels;
  });
  expect(changed).toBeGreaterThan(50);
});

test('buttons audit: tap-to-reveal is gone except the naadu bell cord; flip alternatives are de-emphasised and scratch has no button', async ({
  page,
}) => {
  test.setTimeout(180000);
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'mallige-morning') {
      // The approved jasmine/dial design is user-initiated, not a shared cover.
      const bloom = page.locator('[data-mallige-cover] .bloom-shape').first();
      await expect(bloom).toHaveCSS('opacity', '0');
      await page.getByRole('button', { name: 'Pull the jasmine strand' }).press('Enter');
      await expect(bloom).toHaveCSS('opacity', '1');
      await expect(page.getByRole('heading', { name: 'The morning dial' })).toBeFocused();
    } else {
      if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
      await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    }
    const tapCount = await page.locator('[data-tap-reveal]').count();
    expect(tapCount, `${slug} tap-reveal buttons`).toBe(slug === 'naadu' ? 1 : 0);
    const flips = page.locator('[data-flip]');
    const flipCount = await flips.count();
    for (let i = 0; i < flipCount; i += 1) {
      await expect(flips.nth(i)).toHaveClass(/text-action/);
    }
    const scratchBtns = page.locator('[data-scratch-reveal]');
    await expect(scratchBtns).toHaveCount(0);
    if (slug === 'mallige-morning') {
      // Bloom motion was exercised above; its progress indicator tracks the wedding date.
      await expect(page.getByRole('progressbar', { name: 'Progress toward wedding morning' })).toBeVisible();
    } else {
      const ambient = slug === 'naadu' ? '[data-na-petals-canvas]' : '[data-ambient-particles]';
      await expect(page.locator(ambient)).toHaveCount(1);
      await expect(page.locator('[data-scroll-progress-bar]')).toHaveCount(1);
    }
  }
});

test('keyboard Enter on the open control opens the invitation instantly', async ({ page }) => {
  // Commit early so the press lands well before the 3.4s auto-play timer.
  await page.goto('/invitations/mysuru-royal/', { waitUntil: 'commit' });
  const openBtn = page.getByRole('button', { name: 'Enter the courtyard' });
  await openBtn.press('Enter');
  await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 3000 });
  await expect(page.getByRole('button', { name: 'View event details' })).toBeVisible();
});

/* ---------- Six-criterion definition of done (2026-12-03, founder check) ----------
   Every criterion is asserted by a MEASUREMENT, per template, not by code presence. */

type OpeningProbe = { kind: 'cover' | 'transform' | 'opacity' | 'punched'; selector: string };

const openingProbes: Record<string, OpeningProbe> = {
  'emerald-arch': { kind: 'cover', selector: '.ea-cover' },
  'temple-doors': { kind: 'cover', selector: '.td-cover' },
  'sealed-in-gold': { kind: 'cover', selector: '.sig-cover' },
  'peacock-hall-3d': { kind: 'cover', selector: '.ph-cover' },
  'lotus-lights': { kind: 'cover', selector: '.ll-cover' },
  'mallige-morning': { kind: 'cover', selector: '.mm-cover' },
  'marigold-courtyard': { kind: 'cover', selector: '.mc-cover' },
  'petal-post': { kind: 'cover', selector: '.pp-cover' },
  'silk-and-kolam': { kind: 'cover', selector: '.sk-cover' },
  'nam-mane': { kind: 'cover', selector: '.nm-cover' },
  'mysuru-royal': { kind: 'transform', selector: '.layer-left' },
  'woodland-birthday': { kind: 'transform', selector: '.wb-scene-decoration .layer-left' },
  'little-moon': { kind: 'opacity', selector: '.lm-cloud-layer--left' },
  naadu: { kind: 'punched', selector: '.na' },
};

test('criterion 1: openings obey their trigger, sampled at 0/5/10/15s', async ({
  page,
}) => {
  // 14 templates x 15s of sampling; allow headroom under full-suite load.
  test.setTimeout(360000);
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    const probe = openingProbes[slug];
    // DOMContentLoaded: module scripts have run, so the auto-play timer has
    // just started — the 0s sample is a true closed state.
    await page.goto(`/invitations/${slug}/`, { waitUntil: 'domcontentloaded' });
    const sample = () =>
      page.evaluate((p: OpeningProbe) => {
        const scene = document.querySelector('[data-scene]');
        const opened = !!scene?.classList.contains('opened');
        let coverOpacity: number | null = null;
        let coverPresent: boolean | null = null;
        let layer: string | null = null;
        const el = document.querySelector(p.selector) as HTMLElement | null;
        if (el) {
          const cs = getComputedStyle(el);
          if (p.kind === 'cover') {
            coverOpacity = parseFloat(cs.opacity);
            const rect = el.getBoundingClientRect();
            coverPresent =
              cs.display !== 'none' && cs.visibility !== 'hidden' && coverOpacity > 0.01 && rect.width > 0;
          } else if (p.kind === 'punched') {
            layer = el.classList.contains('na-punched') ? 'punched' : 'not-punched';
          } else if (p.kind === 'opacity') {
            layer = cs.opacity;
          } else {
            layer = cs.transform;
          }
        }
        return { opened, coverOpacity, coverPresent, layer };
      }, probe);
    const series = [await sample()];
    for (let i = 0; i < 3; i += 1) {
      await page.waitForTimeout(5000);
      series.push(await sample());
    }
    console.log(`[criterion-1] ${slug}: ${JSON.stringify(series)}`);
    const check = (cond: boolean, msg: string) => {
      if (!cond) failures.push(`${slug}: ${msg}`);
    };
    check(!series[0].opened, 'not closed at 0s');
    if (slug === 'naadu') {
      check(series.every(value => !value.opened && value.layer === 'not-punched'), 'ticket did not wait for guest input');
      await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
      await expect(page.locator('[data-scene]')).toHaveClass(/opened/);
      await expect(page.locator('.na')).toHaveClass(/na-punched/);
      continue;
    }
    check(series[3].opened, 'not open at 15s');
    if (probe.kind === 'cover') {
      check(series[0].coverPresent === true, 'cover not present at 0s');
      check((series[0].coverOpacity ?? 0) > 0.5, 'cover not opaque at 0s');
      check(series[3].coverPresent === false, 'cover not gone at 15s');
    } else if (probe.kind === 'punched') {
      check(series[0].layer === 'not-punched', 'ticket punched already at 0s');
      check(series[3].layer === 'punched', 'ticket not punched at 15s');
    } else if (probe.kind === 'opacity') {
      check(parseFloat(series[0].layer ?? '1') > 0.5, 'clouds not visible at 0s');
      check(parseFloat(series[3].layer ?? '1') < 0.1, 'clouds not gone at 15s');
    } else {
      check(series[0].layer !== series[3].layer, 'gate transform unchanged 0s -> 15s');
    }
  }
  expect(failures).toEqual([]);
});

const isIdentityTransform = (t: string) =>
  t === 'none' || /^matrix\(1, 0, 0, 1, (-?0(\.0+)?), (-?0(\.0+)?)\)$/.test(t);

test('criterion 2: every below-fold section reveals on scroll on all 14 templates', async ({ page }) => {
  test.setTimeout(300000);
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    const hostSelector = slug === 'naadu' ? '.na-rv' : '[data-scroll-reveal]';
    const measure = () =>
      page.evaluate(
        (sel: string) =>
          [...document.querySelectorAll(sel)].map((el) => {
            const host = el as HTMLElement;
            const rect = host.getBoundingClientRect();
            const cs = getComputedStyle(host);
            return {
              belowFold: rect.top > window.innerHeight,
              opacity: parseFloat(cs.opacity),
              transform: cs.transform,
              hasIn: host.classList.contains('in'),
              // Naadu parallax/bus hosts settle at a non-identity transform
              // by design (scale 0.94 / drive-in offset); only .in + opacity
              // can be asserted for those.
              parallax:
                host.hasAttribute('data-na-scroll') || host.hasAttribute('data-na-bus'),
            };
          }),
        hostSelector,
      );
    const before = await measure();
    const belowFold = before.filter((h) => h.belowFold);
    if (belowFold.length === 0) failures.push(`${slug}: no below-fold sections found`);
    for (const h of belowFold) {
      if (h.hasIn) failures.push(`${slug}: below-fold host already revealed at load`);
      if (!(h.opacity < 0.95 || (!h.parallax && !isIdentityTransform(h.transform)))) {
        failures.push(`${slug}: below-fold host fully visible at load (opacity ${h.opacity})`);
      }
    }
    // Walk the page top to bottom in half-viewport steps so every reveal fires.
    await page.evaluate(async () => {
      const step = Math.ceil(window.innerHeight / 2);
      for (let y = 0; y <= document.body.scrollHeight; y += step) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
    });
    await page.waitForTimeout(1200);
    const after = await measure();
    const hiddenAfter = after.filter(
      (h) => !h.hasIn || h.opacity < 0.95 || (!h.parallax && !isIdentityTransform(h.transform)),
    ).length;
    console.log(`[criterion-2] ${slug}: ${before.length} reveal hosts, ${belowFold.length} below fold, ${hiddenAfter} still hidden after scroll`);
    if (hiddenAfter > 0) failures.push(`${slug}: ${hiddenAfter} sections still hidden after scroll`);
  }
  expect(failures).toEqual([]);
});

test('criterion 4: ambient particles change more than 1% of VISIBLE SCREEN pixels over 2s with no input', async ({
  page,
}) => {
  test.setTimeout(600000);
  const failures: string[] = [];
  // Diff two viewport screenshots in the page: load both as Images, draw to
  // a canvas and count a pixel changed when the summed per-channel diff > 12.
  // This measures what a guest actually sees — the round-1 canvas-only
  // getImageData numbers did not reproduce and are never trusted again.
  const screenDiffPct = async (aB64: string, bB64: string) =>
    page.evaluate(
      async ({ a, b }: { a: string; b: string }) => {
        const load = (b64: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('screenshot image failed to load'));
            img.src = `data:image/png;base64,${b64}`;
          });
        const [imgA, imgB] = await Promise.all([load(a), load(b)]);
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
          if (
            Math.abs(dataA[i] - dataB[i]) +
              Math.abs(dataA[i + 1] - dataB[i + 1]) +
              Math.abs(dataA[i + 2] - dataB[i + 2]) >
            12
          ) {
            changed += 1;
          }
        }
        return (changed / total) * 100;
      },
      { a: aB64, b: bB64 },
    );
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    const runs: number[] = [];
    for (let run = 0; run < 2; run += 1) {
      // Settle 2s past the opening transition, then two screenshots 2s apart.
      await page.waitForTimeout(2000);
      const shotA = (await page.screenshot()).toString('base64');
      await page.waitForTimeout(2000);
      const shotB = (await page.screenshot()).toString('base64');
      runs.push(await screenDiffPct(shotA, shotB));
    }
    console.log(
      `[criterion-4] ${slug}: run1 ${runs[0].toFixed(2)}%, run2 ${runs[1].toFixed(2)}% visible screen pixels changed over 2s`,
    );
    if (runs[0] <= 1) failures.push(`${slug}: run1 ${runs[0].toFixed(2)}% <= 1%`);
    if (runs[1] <= 1) failures.push(`${slug}: run2 ${runs[1].toFixed(2)}% <= 1%`);
  }
  expect(failures).toEqual([]);
});

test('criterion 5: button inventory maps every button to a real action on all 14 templates', async ({
  page,
}) => {
  test.setTimeout(180000);
  // Dataset keys that name a real action or a keyboard/tap alternative kept
  // for access (open/replay/music/language/share/wishes-submit/calendar/
  // lightbox close/gallery nav/carousel nav/flip/spin/
  // cover-open keyboard control / naadu playful actions). The scratch
  // button is gone (fix round, 2026-12-03) — focus-to-reveal replaces it.
  const allowedKeys = new Set([
    'music',
    'replay',
    'open',
    'flip',
    'phSpin',
    'langBtn',
    'share',
    'bless',
    'addCalendar',
    'carouselPrev',
    'carouselNext',
    'naSip',
    'naPunch',
    'tapReveal',
  ]);
  const allowedKeyPattern =
    /CoverOpen$|LbClose$|GalleryItem$|GalleryPrev$|GalleryNext$|LbPrev$|LbNext$|CarouselPrev$|CarouselNext$|CarouselDot$|MusicFab$|ShareFab$/;
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 20000 });
    // Zero scratch-reveal buttons in the built HTML on every template.
    const scratchCount = await page.locator('[data-scratch-reveal]').count();
    if (scratchCount !== 0) failures.push(`${slug}: ${scratchCount} scratch-reveal buttons remain`);
    const buttons = await page.evaluate(() =>
      [...document.querySelectorAll('button')].map((b) => ({
        name: (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' '),
        type: b.type,
        keys: Object.keys(b.dataset),
        visible: b.offsetParent !== null && !b.hidden,
      })),
    );
    const visible = buttons.filter((b) => b.visible);
    const offenders: string[] = [];
    for (const btn of visible) {
      const ok =
        btn.type === 'submit' ||
        btn.type === 'reset' ||
        btn.keys.some((k) => allowedKeys.has(k) || allowedKeyPattern.test(k));
      if (!ok) offenders.push(`${btn.name} [${btn.keys.join(',')}] type=${btn.type}`);
    }
    console.log(
      `[criterion-5] ${slug}: ${visible.length} visible buttons: ${visible.map((b) => b.name).join(' | ')}`,
    );
    if (offenders.length > 0) failures.push(`${slug}: ${offenders.join('; ')}`);
  }
  expect(failures).toEqual([]);
});

test('criterion 6a: reduced motion shows all content on all 14 templates', async ({ browser }) => {
  test.setTimeout(300000);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    if (slug === 'naadu') await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await expect(page.locator('[data-scene]')).toHaveClass(/opened/, { timeout: 10000 });
    await page.waitForTimeout(1200);
    const hostSelector = slug === 'naadu' ? '.na-rv' : '[data-scroll-reveal]';
    const result = await page.evaluate((sel: string) => {
      const hosts = [...document.querySelectorAll(sel)] as HTMLElement[];
      const badOpacity = hosts.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.95).length;
      const headings = [...document.querySelectorAll('h1, h2')].filter(
        (el) => (el as HTMLElement).offsetParent !== null,
      ).length;
      const scratchDone = !!document.querySelector('[data-scratch-canvas]')?.classList.contains('done');
      return { hosts: hosts.length, badOpacity, headings, scratchDone };
    }, hostSelector);
    console.log(`[criterion-6a] ${slug}: ${JSON.stringify(result)}`);
    if (result.badOpacity > 0) failures.push(`${slug}: ${result.badOpacity} hosts hidden under reduced motion`);
    if (!result.scratchDone) failures.push(`${slug}: scratch not finished under reduced motion`);
    if (result.headings === 0) failures.push(`${slug}: no headings visible under reduced motion`);
  }
  await context.close();
  expect(failures).toEqual([]);
});

test('criterion 6b: no-JS shows all content on all 14 templates', async ({ browser }) => {
  test.setTimeout(300000);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const failures: string[] = [];
  for (const slug of buttonFreeRoutes) {
    await page.goto(`/invitations/${slug}/`);
    const hostSelector = slug === 'naadu' ? '.na-rv' : '[data-scroll-reveal]';
    const result = await page.evaluate((sel: string) => {
      const hosts = [...document.querySelectorAll(sel)] as HTMLElement[];
      const badOpacity = hosts.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.95).length;
      const under = document.querySelector('[data-scratch-under]');
      const underVisible =
        !!under &&
        getComputedStyle(under).visibility !== 'hidden' &&
        (under as HTMLElement).offsetParent !== null;
      const headings = [...document.querySelectorAll('h1, h2')].filter(
        (el) => (el as HTMLElement).offsetParent !== null,
      ).length;
      return { hosts: hosts.length, badOpacity, underVisible, headings };
    }, hostSelector);
    console.log(`[criterion-6b] ${slug}: ${JSON.stringify(result)}`);
    if (result.badOpacity > 0) failures.push(`${slug}: ${result.badOpacity} hosts hidden without JS`);
    if (!result.underVisible) failures.push(`${slug}: scratch content not visible without JS`);
    if (result.headings === 0) failures.push(`${slug}: no headings visible without JS`);
  }
  await context.close();
  expect(failures).toEqual([]);
});
