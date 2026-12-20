import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseDemo } from '../src/templates/midnight-groove/parse';
import { localInstant, dateLabels, wallTime } from '../src/templates/midnight-groove/time';
import demo from '../src/templates/midnight-groove/demo.json' with { type: 'json' };

const path = '/invitations/midnight-groove/';

test('the New Year filter opens its only invitation and the catalogue link returns', async ({ page }) => {
  await page.goto('/#collection');
  await page.locator('[data-filter="new-year"]').click();
  const card = page.locator('.invite-grid article:visible');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Midnight Groove');
  await card.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  await card.locator('a').click();
  await expect(page).toHaveURL(path);
  await page.locator('[data-cover-skip]').click();
  await page.getByText('Browse more invitations').click();
  await expect(page).toHaveURL('/#collection');
});

async function expectCoverOnly(page: Page) {
  await expect(page.locator('.mg-inside')).toBeHidden();
  await expect(page.locator('[data-open]')).toBeInViewport();
  expect(await page.evaluate(() => {
    const stage = document.querySelector('.mg-stage')!;
    return [scrollY, document.documentElement.scrollHeight - innerHeight, stage.scrollTop, stage.scrollHeight - stage.clientHeight];
  })).toEqual([0, 0, 0, 0]);
}

for (const [width, height] of [[320,568],[360,780],[390,844],[768,1024],[1440,900],[844,390],[1920,963]]) {
  test(`cover, keyboard opening and return fit ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') errors.push(url.href);
    });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('[data-cover-skip]')).toBeInViewport({ ratio: .95 });
    await expect(page.locator('.mg-seal')).toBeInViewport({ ratio: .95 });
    await expect(page.locator('h1')).toHaveText('Midnight Groove');
    await expectCoverOnly(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const open = page.locator('[data-open]');
    await open.press('Enter');
    await expect(page.locator('#invitation')).toBeFocused();
    await expect(page).toHaveURL(path + '#invitation');
    await expect(page.locator('.mg-stage')).toBeHidden();
    await expect(page.locator('.mg-ticket')).toBeInViewport();
    await page.locator('[data-return]').click();
    await expect(open).toBeFocused();
    await expectCoverOnly(page);
    expect(errors).toEqual([]);
  });
}

test('a quick tap carries the sleeve, label and title straight into the opening', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(path);
  const result = await page.evaluate(() => {
    const stage = document.querySelector('.mg-stage')!;
    for (const animation of stage.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 140;
    }
    const pose = () => ['.mg-vinyl', '.mg-label', '.mg-jacket', '.mg-intro'].map(selector => {
      const { x, y } = stage.querySelector(selector)!.getBoundingClientRect();
      return [x, y];
    }).flat();
    const before = pose();
    document.querySelector<HTMLAnchorElement>('[data-open]')!.click();
    const after = pose();
    return Math.max(...before.map((n, i) => Math.abs(n - after[i])));
  });
  expect(result).toBeLessThan(1);
  await expect(page.locator('[data-motion-skip]')).toBeVisible();
});

test('the record moves on arrival, plays through a resize and can replay from the note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', event => {
      if (event.animationName === 'mg-pull') document.body.dataset.pulled = 'true';
    });
  });
  await page.goto(path);
  await expect(page.locator('body')).toHaveAttribute('data-pulled', 'true');
  await page.locator('[data-open]').click();
  await expect(page.locator('[data-motion-skip]')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 780 });
  // Observe real playback without pausing, seeking or advancing a simulated clock.
  const result = await page.evaluate(async () => {
    const disc = document.querySelector('.mg-record .mg-vinyl')!;
    const burst = document.querySelector('.mg-burst')!;
    const positions = new Set<number>();
    let peak = 0;
    while (document.querySelector('main')?.dataset.view === 'opening') {
      positions.add(Math.round(disc.getBoundingClientRect().top));
      peak = Math.max(peak, Number(getComputedStyle(burst).opacity));
      await new Promise(requestAnimationFrame);
    }
    return { positions: positions.size, peak };
  });
  expect(result.positions).toBeGreaterThan(3);
  expect(result.peak).toBeGreaterThan(.4);
  await expect(page.locator('#invitation')).toBeFocused();
  await page.getByRole('button', { name: 'Replay opening' }).click();
  await expect(page.locator('[data-motion-skip]')).toBeFocused();
  await expect(page.locator('#invitation')).toBeFocused();
  await page.goBack();
  await expectCoverOnly(page);
});

test('motion continues through the artist, track list, venue and finale', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', e => {
      const section = (e.target as Element).closest('section');
      if (section) section.dataset.played = (section.dataset.played || '') + e.animationName + ' ';
    });
  });
  await page.goto(path + '#invitation');
  await expect(page.locator('.mg-letter')).toHaveAttribute('data-played', /mg-unpack/);
  for (const [part, name] of [['artist', 'photo'], ['set', 'track'], ['place', 'lift'], ['end', 'firework']]) {
    const section = page.locator('.mg-' + part);
    await section.scrollIntoViewIfNeeded();
    await expect(section).toHaveAttribute('data-played', new RegExp('mg-' + name));
  }
});

test('skip works during motion, back and refresh keep the right destination', async ({ page }) => {
  await page.goto(path);
  // Hold a frame so slow engines also exercise the mid-animation skip.
  const active = await page.evaluate(() => {
    document.querySelector<HTMLAnchorElement>('[data-open]')!.click();
    const animations = document.getAnimations();
    animations.forEach(animation => animation.pause());
    return document.querySelector('.mg-record .mg-vinyl')!.getAnimations().length;
  });
  expect(active).toBe(1);
  await page.locator('[data-motion-skip]').click();
  expect(await page.locator('.mg-record .mg-vinyl').evaluate(el => el.getAnimations().length)).toBe(0);
  await expect(page.locator('#details')).toBeFocused();
  await page.waitForTimeout(demo.opening.duration + 100);
  await expect(page).toHaveURL(path + '#details');
  await page.reload();
  await expect(page.locator('#details')).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(path);
  await expectCoverOnly(page);
  await page.goForward();
  await expect(page.locator('#details')).toBeInViewport();
});

test('scroll and focus cannot bypass the sleeve, including during playback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await page.mouse.move(140, 385);
  await page.mouse.wheel(0, 900);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('End');
  await page.evaluate(() => {
    window.scrollTo({ top: 9999, behavior: 'instant' });
    document.querySelector<HTMLElement>('#details')!.focus();
  });
  await expectCoverOnly(page);
  await page.evaluate(() => {
    document.querySelector<HTMLAnchorElement>('[data-open]')!.click();
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = 800;
    }
  });
  await page.mouse.wheel(0, 900);
  await page.keyboard.press('PageDown');
  await page.evaluate(() => dispatchEvent(new Event('touchmove')));
  await expect(page.locator('.mg-inside')).toHaveJSProperty('inert', true);
  await expect(page.locator('[data-motion-skip]')).toBeFocused();
  await expect(page.locator('[data-motion-skip]')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.mg-record .mg-vinyl')).toBeInViewport();
  await expect(page.locator('.mg-ticket')).not.toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#invitation')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('.mg-footer')).toBeInViewport();
  await page.locator('[data-return]').click();
  await expectCoverOnly(page);
  await page.locator('[data-record]').click();
  await expect(page.locator('#invitation')).toBeFocused();
  await page.locator('[data-replay]').click();
  await expectCoverOnly(page);
});

test('a real mobile swipe stays on the sleeve, then scrolls the opened invitation', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native touch injection uses the Chromium debugging protocol');
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  const cdp = await page.context().newCDPSession(page);
  const swipe = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 584 }] });
    for (let y = 568; y > 180; y -= 28) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await page.goto(path);
  await swipe();
  await expectCoverOnly(page);
  await page.locator('[data-open]').tap();
  await expect(page.locator('#invitation')).toBeFocused();
  await swipe();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.close();
});

test('reduced motion and touch bypass the spin after rotation', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: {width: 390, height: 844}, reducedMotion: 'reduce' });
  await page.goto(path);
  await page.setViewportSize({width: 844, height: 390});
  await page.locator('[data-record]').tap();
  await expect(page.locator('#invitation')).toBeFocused();
  expect(await page.locator('.mg-record .mg-vinyl').evaluate(el => el.getAnimations().length)).toBe(0);
  await page.locator('[data-replay]').tap();
  await page.locator('[data-play-opening]').tap();
  await expect(page.locator('[data-motion-skip]')).toBeVisible();
  await page.locator('[data-motion-skip]').tap();
  await expect(page.locator('#details')).toBeFocused();
  await page.close();
});

test('no script still gives the artist, admission, dates and an overnight calendar', async ({ browser, request }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: {width: 320, height: 568} });
  await page.goto(path);
  await expectCoverOnly(page);
  await page.locator('[data-open]').click();
  await expect(page).toHaveURL(path + '#invitation');
  await expect(page.locator('.mg-ticket')).toBeVisible();
  await expect(page.locator('.mg-artist')).toContainText(demo.artist.name);
  await expect(page.locator('video[controls]')).toHaveCount(1);
  await expect(page.locator('.mg-place')).toContainText(demo.entry);
  await expect(page.locator('.mg-reminder')).toContainText(demo.venue);
  await expect(page.locator('.mg-set li').last()).toContainText('1 Jan');
  await expect(page.locator('[data-music]')).toBeHidden();
  await expect(page.locator('[data-directions]')).toHaveCount(0);
  const ics = await request.get((await page.locator('[data-calendar]').getAttribute('href'))!);
  expect(await ics.text()).toMatch(/DTSTART:20261231T143000Z\r\nDTEND:20261231T200000Z\r\nSUMMARY:Midnight Groove\r\n/);
  expect(await ics.text()).toContain(`LOCATION:${demo.venue}\\, ${demo.city}`);
  await page.locator('[data-return]').click();
  await expectCoverOnly(page);
  await page.locator('[data-cover-skip]').click();
  await expect(page.locator('#details')).toBeInViewport();
  await page.close();
});

test('guest and long local edits update all placements, time zone and download, then reset', async ({ page }) => {
  await page.setViewportSize({width: 320, height: 568});
  await page.goto(path + '?guest=' + encodeURIComponent('ತಾರಾ'));
  await page.locator('[data-cover-skip]').click();
  await expect(page.locator('[data-dedication]')).toContainText('ತಾರಾ');
  await page.locator('[data-edit-panel] summary').click();
  await page.locator('[name=city]').fill('Mysuru');
  const relocated = await page.locator('[data-calendar]').evaluate((a: HTMLAnchorElement) => fetch(a.href).then(r => r.text()));
  expect(relocated).toContain(`LOCATION:${demo.venue}\\, Mysuru`);
  const title = 'ಹೊಸ ವರ್ಷದ ಸಂಭ್ರಮ ' + 'Dance'.repeat(22);
  await page.locator('input[name=guest]').fill('A'.repeat(60));
  await page.locator('input[name=host]').fill('ನಮ್ಮ' + 'LongName'.repeat(10));
  await page.locator('input[name=title]').fill(title);
  await page.locator('textarea[name=description]').fill('ತಾರಾ '.repeat(80));
  await page.locator('[name=venue]').fill('');
  await page.locator('[name=date]').fill('2027-12-31T23:00');
  await expect(page.locator('[data-edit-status]')).toContainText('before the first set');
  await page.locator('[name=date]').fill('2027-12-31T18:00');
  await page.locator('[name=artist]').fill('DJ Nova');
  await expect(page.locator('.mg-preview')).toContainText(title);
  await expect(page.locator('.mg-set')).toContainText('DJ Nova');
  await expect(page.locator('.mg-rest [data-field=year]')).toHaveText('2028');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const calendar = await page.locator('[data-calendar]').evaluate((a: HTMLAnchorElement) => fetch(a.href).then(r => r.text()));
  expect(calendar).toContain('DTSTART:20271231T123000Z');
  expect(calendar).toContain('DTEND:20271231T200000Z');
  expect(calendar).not.toContain('LOCATION:');
  await page.getByRole('button', { name: 'View invitation' }).click();
  await expect(page.locator('h1')).toHaveText(title);
  await expect(page.locator('.mg-inside')).toBeHidden();
  await page.locator('[data-cover-skip]').click();
  await expect(page.locator('[data-guest-name], [data-field=guest]')).toHaveText('A'.repeat(60));
  await page.locator('[data-edit-panel] summary').click();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.locator('h1')).toHaveText(demo.title);
  await expect(page.locator('[data-calendar]')).toHaveAttribute('href', '/invitations/midnight-groove.ics');
  await page.locator('input[name=title]').fill('Private draft');
  await page.reload();
  await expect(page.locator('h1')).toHaveText(demo.title);
});

test('native and clipboard share never transmit personalisation or URL parameters', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: (data: ShareData) => document.body.dataset.shared = data.url });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => document.body.dataset.copied = text } });
  });
  await page.goto(path + '?guest=Leela#invitation');
  await page.locator('[data-share]').last().click();
  const clean = new URL(path, page.url()).href;
  await expect(page.locator('body')).toHaveAttribute('data-shared', clean);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', {value: undefined}));
  await page.locator('[data-share]').first().click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', clean);
  await expect(page.locator('[data-status]')).toContainText('copied');
});

test('sound requires intent, artist clip takes over and captions load', async ({ page }) => {
  await page.goto(path);
  const audio = page.locator('audio');
  const film = page.locator('video');
  await expect(audio).toHaveJSProperty('paused', true);
  await expect(film).toHaveJSProperty('paused', true);
  const playPosition = await page.locator('[data-music]').boundingBox();
  await page.locator('[data-music]').click();
  await expect(audio).toHaveJSProperty('paused', false);
  await expect(page.locator('[data-music]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('[data-music]').boundingBox()).toEqual(playPosition);
  await page.locator('[data-cover-skip]').click();
  await page.locator('[data-film]').click();
  await expect(audio).toHaveJSProperty('paused', true);
  await expect.poll(() => film.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);
  // Respect the browser's caption preference and exercise turning CC on.
  await film.evaluate((el: HTMLVideoElement) => { el.textTracks[0].mode = 'showing'; });
  await expect.poll(() => film.evaluate((el: HTMLVideoElement) => el.textTracks[0].cues?.length)).toBe(2);
  await page.locator('[data-music]').click();
  await expect(film).toHaveJSProperty('paused', true);
  await page.locator('[data-music]').click();
  await expect(audio).toHaveJSProperty('paused', true);
});

test('missing media has a readable fallback and a working skip', async ({ page }) => {
  await page.route('**/media/midnight-groove/**', route => route.abort());
  await page.goto(path);
  await expect(page.locator('.mg-jacket img')).toBeHidden();
  await page.locator('[data-music]').click();
  await expect(page.locator('[data-status]')).toContainText('unavailable');
  await page.locator('[data-cover-skip]').click();
  await expect(page.locator('#details')).toBeFocused();
  await page.locator('[data-film]').click();
  await expect(page.locator('[data-film-error]')).toBeVisible();
  await expect(page.getByText(demo.artist.film.transcript)).toBeVisible();
});

test('alternate language, optional sections, links, validation and venue time boundaries', () => {
  const variant = parseDemo({
    ...demo, languages: ['kn'], artist: undefined, venue: undefined, soundtrack: undefined,
    sections: ['venue','programme'], title: 'ಹೊಸ ವರ್ಷದ ಸಂಭ್ರಮ', links: [],
    map: { approved: true, label: 'ನಕ್ಷೆ', href: 'https://maps.example.test/' },
  });
  expect(variant.sections).toEqual(['venue','programme']);
  expect(variant.artist).toBeUndefined();
  expect(dateLabels(variant.times[0], variant.timeZone, 'kn').full).toMatch(/[\u0c80-\u0cff]/);
  expect(wallTime(variant.times[2], 'Asia/Kolkata')).toBe('2027-01-01T00:00');
  expect(localInstant('2027-03-14T02:30', 'America/New_York')).toBeUndefined();
  expect(localInstant('2027-07-01T20:00', 'America/New_York')?.toISOString()).toBe('2027-07-02T00:00:00.000Z');
  for (const invalid of [
    { timeZone: 'No/SuchZone' }, { sections: ['venue','venue'] }, { date: 'invalid' },
    { sleeve: '//tracker.invalid/a.webp' }, { links: [{label:'test',href:'javascript:void(0)'}] },
    { map: { ...variant.map, approved: false } },
  ]) expect(() => parseDemo({...demo,...invalid})).toThrow();
});

test('countdown moves from doors to farewell at the venue instants', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T13:30:00Z') });
  await page.goto(path + '#invitation');
  await expect(page.locator('[data-countdown]')).toContainText('1 hour ');
  await page.clock.fastForward(3600000);
  await expect(page.locator('[data-countdown]')).toContainText('dance floor');
  await page.clock.fastForward(6 * 3600000);
  await expect(page.locator('[data-countdown]')).toContainText('Thanks');
});

test('axe on the full demo including the open editor', async ({ page }) => {
  await page.setViewportSize({width: 320, height: 568});
  await page.goto(path);
  const closed = await new AxeBuilder({ page }).analyze();
  expect(closed.violations.map(rule => rule.id)).toEqual([]);
  await page.locator('[data-cover-skip]').click();
  await page.locator('[data-edit-panel] summary').click();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations.map(rule => [rule.id, ...rule.nodes.map(n => n.target)])).toEqual([]);
});
