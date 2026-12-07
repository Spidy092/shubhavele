// blush-verify.mjs — Batch 1 interaction verification for Blush Minimal at 390px (and 1440px desktop).
// Usage: node blush-verify.mjs [baseUrl] [outDir]
//   baseUrl default http://localhost:4326 ; outDir default /data/home/verify-batch1
// Checks: hero has no countdown/date/venue/CTA/photo/music-error; countdown in section 2 ticks;
// music FAB toggles (no error line); RSVP envelope opens the form; bloom renders; screenshots.
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] || 'http://localhost:4326';
const outDir = process.argv[3] || '/data/home/verify-batch1';
mkdirSync(outDir, { recursive: true });
const url = `${base}/invitations/blush-minimal/`;
const results = {};
const note = (k, v) => { results[k] = v; console.log(`${k}: ${JSON.stringify(v)}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(2000);

// 1. Open the cover (tap a cover-open control if visible).
const tapped = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button, [role="button"], a')].filter((e) => {
    const r = e.getBoundingClientRect();
    const t = (e.textContent || '').toLowerCase();
    return r.top < 844 && r.bottom > 0 && r.width > 0 && /tap|open|enter|begin|start|reveal|lift|break|ring/.test(t);
  });
  if (btns.length) { btns[0].click(); return btns[0].textContent.trim().slice(0, 60); }
  return null;
});
note('coverTap', tapped);
await page.waitForTimeout(3000);

// 2. Hero screenshot (first viewport).
await page.screenshot({ path: join(outDir, 'blush-hero-390.png') });
note('heroScreenshot', 'blush-hero-390.png');

// 3. Hero content check (first viewport): no countdown/date/venue/CTA/photo/music-error.
const hero = await page.evaluate(() => {
  const vh = 844;
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && r.top < vh && r.bottom > 0 && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
  };
  const leaves = [...document.querySelectorAll('body *')].filter((e) =>
    vis(e) && (e.textContent || '').trim().length > 0 && e.children.length === 0);
  const allText = leaves.map((e) => e.textContent.trim()).join(' | ');
  const words = leaves.reduce((n, e) => n + e.textContent.trim().split(/\s+/).filter(Boolean).length, 0);
  const hasCountdown = !!document.querySelector('.bm-hero .bm-countdown, .bm-hero [class*="countdown" i]') &&
    [...document.querySelectorAll('.bm-hero .bm-countdown, .bm-hero [class*="countdown" i]')].some(vis);
  const hasPhoto = [...document.querySelectorAll('.bm-hero img')].some((e) => vis(e));
  const hasCTA = [...document.querySelectorAll('.bm-hero button, .bm-hero a')].filter(vis).some((e) => {
    const t = (e.textContent || '').trim().toLowerCase();
    return /view event|replay|details|rsvp|celebrat|scroll|explore|calendar/.test(t) && !/music|play|pause|share/.test(t);
  });
  const musicError = /could not play/i.test(allText);
  const dateVenue = /20\d\d|january|february|march|april|may|june|july|august|september|october|november|december/i.test(allText);
  // Bloom stage renders?
  const bloom = document.querySelector('.bm-bloom-stage, .bm-bloom-frame');
  const bloomBox = bloom ? (() => { const r = bloom.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; })() : null;
  const bloomPetals = document.querySelectorAll('.bm-bloom-petals-svg, [data-bm-bloom-frame] svg').length;
  // Title + eyebrow + sub present?
  const title = document.querySelector('#invite-title')?.textContent?.trim() || null;
  const eyebrow = document.querySelector('.bm-hero-eyebrow')?.textContent?.trim() || null;
  const sub = document.querySelector('.bm-hero-sub')?.textContent?.trim() || null;
  return { words, heroText: allText.slice(0, 300), hasCountdown, hasPhoto, hasCTA, musicError, dateVenue, bloomBox, bloomPetals, title, eyebrow, sub };
});
note('hero', hero);

// 4. Countdown in section 2: read, wait 5s, read again (must tick, no "--").
const cd1 = await page.evaluate(() => {
  const sec = document.querySelector('.bm-save-date');
  if (!sec) return null;
  const r = sec.getBoundingClientRect();
  const days = document.querySelector('[data-cd-days]')?.textContent;
  const hours = document.querySelector('[data-cd-hours]')?.textContent;
  const mins = document.querySelector('[data-cd-mins]')?.textContent;
  const secs = document.querySelector('[data-cd-secs]')?.textContent;
  return { days, hours, mins, secs, sectionTop: Math.round(r.top) };
});
await page.waitForTimeout(5000);
const cd2 = await page.evaluate(() => ({
  days: document.querySelector('[data-cd-days]')?.textContent,
  hours: document.querySelector('[data-cd-hours]')?.textContent,
  mins: document.querySelector('[data-cd-mins]')?.textContent,
  secs: document.querySelector('[data-cd-secs]')?.textContent,
}));
note('countdownT1', cd1);
note('countdownT2', cd2);
const cdTicks = cd1 && cd2 && (cd1.secs !== cd2.secs || cd1.mins !== cd2.mins) && cd2.secs !== '--' && cd2.days !== '--';
note('countdownTicks', !!cdTicks);

// 5. Save the Date section screenshot (scroll to it).
await page.evaluate(() => document.querySelector('.bm-save-date')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(800);
await page.screenshot({ path: join(outDir, 'blush-savedate-390.png') });
note('saveDateScreenshot', 'blush-savedate-390.png');

// 6. Music: no error line anywhere; FAB toggles.
const musicBefore = await page.evaluate(() => {
  const audio = document.querySelector('audio[data-audio]');
  const fab = document.querySelector('[data-music]');
  const statusText = document.querySelector('[data-status]')?.textContent || '';
  const anyError = /could not play/i.test(document.body.innerText || '');
  return {
    audioSrc: audio?.getAttribute('src') || null,
    audioPaused: audio ? audio.paused : null,
    audioReadyState: audio ? audio.readyState : null,
    audioError: audio?.error ? audio.error.code : null,
    fabExists: !!fab,
    fabPressed: fab?.getAttribute('aria-pressed') || null,
    fabLabel: fab?.getAttribute('aria-label') || fab?.textContent?.trim() || null,
    statusText,
    anyError,
  };
});
note('musicBefore', musicBefore);
// Tap the FAB once (should start playing).
await page.evaluate(() => { document.querySelector('[data-music]')?.click(); });
await page.waitForTimeout(1500);
const musicAfterTap1 = await page.evaluate(() => {
  const audio = document.querySelector('audio[data-audio]');
  const fab = document.querySelector('[data-music]');
  return {
    audioPaused: audio ? audio.paused : null,
    fabPressed: fab?.getAttribute('aria-pressed') || null,
    fabClassPlaying: fab?.classList.contains('playing') || false,
    statusText: document.querySelector('[data-status]')?.textContent || '',
    anyError: /could not play/i.test(document.body.innerText || ''),
  };
});
note('musicAfterTap1', musicAfterTap1);
// Tap again (should pause).
await page.evaluate(() => { document.querySelector('[data-music]')?.click(); });
await page.waitForTimeout(800);
const musicAfterTap2 = await page.evaluate(() => {
  const audio = document.querySelector('audio[data-audio]');
  const fab = document.querySelector('[data-music]');
  return { audioPaused: audio ? audio.paused : null, fabPressed: fab?.getAttribute('aria-pressed') || null };
});
note('musicAfterTap2', musicAfterTap2);

// 7. RSVP envelope: click summary, form must appear.
const rsvpBefore = await page.evaluate(() => {
  const d = document.querySelector('details.bm-rsvp-envelope');
  const form = document.querySelector('form[data-rsvp]');
  const r = form?.getBoundingClientRect();
  return { detailsExists: !!d, detailsOpen: d?.open || false, formVisible: r ? r.width > 0 && r.height > 0 : false, formH: r ? Math.round(r.height) : 0 };
});
note('rsvpBefore', rsvpBefore);
await page.evaluate(() => { document.querySelector('details.bm-rsvp-envelope summary')?.click(); });
await page.waitForTimeout(800);
const rsvpAfter = await page.evaluate(() => {
  const d = document.querySelector('details.bm-rsvp-envelope');
  const form = document.querySelector('form[data-rsvp]');
  const r = form?.getBoundingClientRect();
  const inputs = form ? [...form.querySelectorAll('input, select, textarea, button')].length : 0;
  return { detailsOpen: d?.open || false, formVisible: r ? r.width > 0 && r.height > 0 : false, formH: r ? Math.round(r.height) : 0, inputs };
});
note('rsvpAfter', rsvpAfter);
await page.evaluate(() => document.querySelector('.bm-save-date')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(500);

// 8. Motion: hero-viewport pixel change over 2s (two screenshots, compare bytes).
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
const shot1 = await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 844 } });
await page.waitForTimeout(2000);
const shot2 = await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 844 } });
note('motionBytesDiffer', !shot1.equals(shot2));
note('motionShot1Bytes', shot1.length);
note('motionShot2Bytes', shot2.length);

await page.close();

// 9. Desktop 1440px: hero must be a single centred column (no split hero).
const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page2.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
await page2.waitForTimeout(2000);
await page2.evaluate(() => {
  const btns = [...document.querySelectorAll('button, [role="button"], a')].filter((e) => {
    const r = e.getBoundingClientRect();
    const t = (e.textContent || '').toLowerCase();
    return r.top < 900 && r.bottom > 0 && r.width > 0 && /tap|open|enter|begin|start|reveal|lift|break|ring/.test(t);
  });
  if (btns.length) btns[0].click();
});
await page2.waitForTimeout(3000);
await page2.screenshot({ path: join(outDir, 'blush-hero-1440.png') });
const desktop = await page2.evaluate(() => {
  const hero = document.querySelector('.bm-hero');
  const title = document.querySelector('#invite-title');
  const hr = hero?.getBoundingClientRect();
  const tr = title?.getBoundingClientRect();
  // Title centre vs viewport centre (single centred column => title centre near 720).
  const titleCentreX = tr ? Math.round(tr.left + tr.width / 2) : null;
  const heroCols = hero ? getComputedStyle(hero).gridTemplateColumns : null;
  return { heroW: hr ? Math.round(hr.width) : null, titleCentreX, viewportCentre: 720, heroCols };
});
note('desktop1440', desktop);
note('desktopScreenshot', 'blush-hero-1440.png');
await page2.close();

await browser.close();
writeFileSync(join(outDir, 'blush-verify.json'), JSON.stringify(results, null, 2));
console.log('Wrote blush-verify.json');
