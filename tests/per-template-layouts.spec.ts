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

test('naadu bell cord reveals the wedding date banner', async ({ page }) => {
  await page.goto('/invitations/naadu/');
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');

  const cord = page.locator('[data-tap-reveal]');
  const banner = page.locator('#na-bus-banner');
  await cord.scrollIntoViewIfNeeded();
  await expect(cord).toHaveAttribute('aria-expanded', 'false');
  await expect(banner).toBeHidden();

  await cord.press('Enter');
  await expect(cord).toHaveAttribute('aria-expanded', 'true');
  await expect(cord).toHaveText('Hide the date');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('SATURDAY 23 January 2027');
  await expect(banner).toContainText('Save the date');

  await cord.click();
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

test('naadu countdown ticks and chai sip shows steam', async ({ page }) => {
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

  await page.getByRole('button', { name: 'Sip the chai' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Sip the chai' }).click();
  await expect(page.locator('[data-na-sip-status]')).toHaveText(/hot, sweet/);
  await expect(page.locator('[data-na-chai]')).toHaveClass(/na-sipping/);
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
