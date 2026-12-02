// Independent verification for the Naadu motion-fix round.
// Written fresh by the verifier; does NOT reuse the builder's test assertions.
// Serves the BUILT page from dist via http://127.0.0.1:4323 and drives it with Playwright.
// Usage: node design/review/naadu-motion-verify/verify.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:4323/invitations/naadu/';
const OUT = new URL('./results.json', import.meta.url).pathname;
const results = { gaps: {}, extra: {}, errors: [] };
const log = (gap, key, value) => {
  (results.gaps[gap] ??= {})[key] = value;
  console.log(`[${gap}] ${key}: ${JSON.stringify(value)}`);
};

const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};

const pxDiff = async (page, shotA, shotB) => page.evaluate(
  async ([aB64, bB64]) => {
    const load = (b64) => new Promise((res, rej) => {
      const img = new Image(); img.onload = () => res(img); img.onerror = rej;
      img.src = 'data:image/png;base64,' + b64;
    });
    const [a, b] = await Promise.all([load(aB64), load(bB64)]);
    const c = document.createElement('canvas'); c.width = a.width; c.height = a.height;
    const x = c.getContext('2d');
    x.drawImage(a, 0, 0); const dA = x.getImageData(0, 0, c.width, c.height).data;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0);
    const dB = x.getImageData(0, 0, c.width, c.height).data;
    let changed = 0; const total = c.width * c.height;
    for (let i = 0; i < dA.length; i += 4) {
      if (Math.abs(dA[i] - dB[i]) + Math.abs(dA[i + 1] - dB[i + 1]) + Math.abs(dA[i + 2] - dB[i + 2]) > 18) changed++;
    }
    return +(((changed / total) * 100).toFixed(2));
  },
  [shotA.toString('base64'), shotB.toString('base64')],
);

const punch = async (page) => {
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(1400); // let punch settle
};

const browser = await chromium.launch();

/* ---------- GAP 1: scroll-driven scenes ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await punch(page);
  const probe = async (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { cp: cs.getPropertyValue('--na-cp'), focus: cs.getPropertyValue('--na-focus'), transform: cs.transform };
  }, sel);
  const atTop = {};
  for (const s of ['[data-na-scroll="hero"]', '[data-na-scroll="street"]', '[data-na-scroll="board"]', '[data-na-scroll="countdown"]', '[data-na-scroll="closing"]']) atTop[s] = await probe(s);
  log('gap1', 'at_top_scrollY0', atTop);
  const atCenter = {};
  for (const s of ['[data-na-scroll="street"]', '[data-na-scroll="board"]', '[data-na-scroll="countdown"]', '[data-na-scroll="closing"]']) {
    await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), s);
    await page.waitForTimeout(200);
    atCenter[s] = await probe(s);
  }
  log('gap1', 'scrolled_to_center', atCenter);
  // hero: scroll down 600px and compare its transform with top
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const heroTop = await probe('[data-na-scroll="hero"]');
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(200);
  const heroScrolled = await probe('[data-na-scroll="hero"]');
  log('gap1', 'hero_transform_top_vs_scroll600', { top: heroTop, scrolled600: heroScrolled });
  await page.close();
}

/* ---------- GAP 2: bus drive-in ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await page.goto(BASE);
  const busState = async () => page.evaluate(() => {
    const fig = document.querySelector('[data-na-bus]');
    const board = document.querySelector('[data-na-bus-board]');
    const cs = getComputedStyle(fig);
    const br = board.getBoundingClientRect();
    return {
      scale: cs.getPropertyValue('--na-bus-scale'),
      y: cs.getPropertyValue('--na-bus-y'),
      arrivedClass: fig.classList.contains('na-bus-arrived'),
      boardVisible: br.width > 0 && br.height > 0 && cs.visibility !== 'hidden' && getComputedStyle(board).opacity !== '0' && getComputedStyle(board).display !== 'none',
      boardOpacity: getComputedStyle(board).opacity,
      boardText: board.textContent.trim(),
    };
  });
  log('gap2', 'at_top', await busState());
  await page.evaluate(() => document.querySelector('[data-na-bus]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  log('gap2', 'bus_centered', await busState());
  await page.close();
}

/* ---------- GAP 3: moving train ---------- */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page);
  await page.goto(BASE);
  const xs = async () => page.evaluate(() => [...document.querySelectorAll('[data-na-train]')].map((t) => {
    const r = t.getBoundingClientRect();
    const cs = getComputedStyle(t);
    return { x: Math.round(r.x * 10) / 10, anim: cs.animationName, playState: cs.animationPlayState, dur: cs.animationDuration };
  }));
  const t0 = await xs();
  await page.waitForTimeout(2000);
  const t1 = await xs();
  log('gap3', 'train_count', t0.length);
  log('gap3', 'positions_t0', t0);
  log('gap3', 'positions_t0_plus_2s', t1);
  log('gap3', 'delta_x_px', t0.map((a, i) => Math.round((t1[i].x - a.x) * 10) / 10));
  await page.close();
}

/* ---------- GAP 4: falling petals pixel diff ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await punch(page);
  await page.evaluate(() => document.querySelector('.na-families').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(900);
  const a = await page.screenshot({ type: 'png' });
  await page.waitForTimeout(2000);
  const b = await page.screenshot({ type: 'png' });
  writeFileSync(new URL('./petals-a.png', import.meta.url).pathname, a);
  writeFileSync(new URL('./petals-b.png', import.meta.url).pathname, b);
  log('gap4', 'viewport_pixel_diff_pct_2s', await pxDiff(page, a, b));
  await page.close();
}

/* ---------- GAP 5: carousel (swipe, buttons, keys, centre enlarge, lightbox) ---------- */
{
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  watch(page);
  await punch(page);
  await page.evaluate(() => document.querySelector('[data-na-carousel]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  const state = async () => page.evaluate(() => {
    const slides = [...document.querySelectorAll('[data-na-slide]')];
    const active = slides.findIndex((s) => s.dataset.active === 'true');
    return {
      count: document.querySelector('[data-na-carousel-count]')?.textContent,
      active,
      widths: slides.map((s) => Math.round(s.getBoundingClientRect().width)),
    };
  });
  log('gap5', 'initial_320px', await state());
  // Touch swipe left (CDP touch events) -> should advance to slide 3
  const cdp = await page.context().newCDPSession(page);
  const track = await page.locator('[data-na-carousel-track]').boundingBox();
  const cy = track.y + track.height / 2;
  const swipe = async (fromX, toX) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y: cy, id: 1 }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fromX + ((toX - fromX) * i) / 8, y: cy, id: 1 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(track.x + track.width - 20, track.x + 20);
  await page.waitForTimeout(900);
  log('gap5', 'after_touch_swipe_left', await state());
  // Prev button back
  await page.getByRole('button', { name: 'Previous story photo' }).click();
  await page.waitForTimeout(700);
  log('gap5', 'after_prev_button', await state());
  // Keyboard arrows on the track
  await page.locator('[data-na-carousel-track]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  log('gap5', 'after_keyboard_arrowright', await state());
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(700);
  log('gap5', 'after_keyboard_arrowleft', await state());
  // Lightbox from the carousel's active slide
  await page.locator('[data-na-gallery-item]').nth(1).click();
  await page.waitForTimeout(300);
  const lb = async () => page.evaluate(() => ({
    visible: !document.querySelector('[data-na-lightbox]').hidden,
    caption: document.querySelector('[data-na-lb-caption]')?.textContent,
    count: document.querySelector('[data-na-lb-count]')?.textContent,
  }));
  log('gap5', 'lightbox_opened', await lb());
  await page.getByRole('button', { name: 'Next photo' }).click();
  await page.waitForTimeout(200);
  log('gap5', 'lightbox_after_next_btn', await lb());
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  log('gap5', 'lightbox_after_arrowleft_key', await lb());
  await page.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(200);
  log('gap5', 'lightbox_after_close', await lb());
  await page.close();
}

/* ---------- GAP 6: bell cord (mouse + keyboard, dense sampling) ---------- */
{
  const sample = async (page) => page.evaluate(() => {
    const btn = document.querySelector('[data-tap-reveal]');
    const banner = document.querySelector('#na-bus-banner');
    const reveal = document.querySelector('.na-bus-reveal');
    const cord = document.querySelector('[data-na-cord]');
    const bell = document.querySelector('[data-na-bell]');
    return {
      ariaExpanded: btn.getAttribute('aria-expanded'),
      label: btn.textContent,
      bannerHidden: banner.hidden,
      pulling: reveal.classList.contains('na-cord-pulling'),
      cordTransform: getComputedStyle(cord).transform,
      bellTransform: getComputedStyle(bell).transform,
    };
  });
  for (const mode of ['mouse', 'keyboard']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    watch(page);
    await punch(page);
    await page.evaluate(() => document.querySelector('[data-tap-reveal]').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    log('gap6', `${mode}_before`, await sample(page));
    if (mode === 'mouse') await page.locator('[data-tap-reveal]').click();
    else { await page.locator('[data-tap-reveal]').focus(); await page.keyboard.press('Enter'); }
    const timeline = {};
    for (const ms of [100, 300, 500, 700, 1000]) {
      const target = ms - (ms === 100 ? 0 : [100, 300, 500, 700][[100, 300, 500, 700].indexOf(ms) - 1] || 0);
      await page.waitForTimeout(ms === 100 ? 100 : 200);
      timeline[`t+${ms}ms`] = await sample(page);
    }
    log('gap6', `${mode}_timeline`, timeline);
    // toggle back off
    await page.locator('[data-tap-reveal]').click();
    await page.waitForTimeout(800);
    log('gap6', `${mode}_after_toggle_off`, await sample(page));
    await page.close();
  }
}

/* ---------- GAP 7: chai sip ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await punch(page);
  await page.evaluate(() => document.querySelector('[data-na-chai]').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const chaiState = async () => page.evaluate(() => {
    const scene = document.querySelector('[data-na-chai]');
    const liq = document.querySelector('[data-na-chai-liquid]');
    const sr = scene.getBoundingClientRect();
    const lr = liq.getBoundingClientRect();
    return {
      level: scene.dataset.sipLevel,
      liquidTransform: liq.style.transform || getComputedStyle(liq).transform,
      liquidTopMinusSceneTop: Math.round((lr.top - sr.top) * 10) / 10,
      sippingClass: scene.classList.contains('na-sipping'),
      status: document.querySelector('[data-na-sip-status]')?.textContent,
    };
  });
  log('gap7', 'level3_initial', await chaiState());
  for (let i = 1; i <= 4; i++) {
    await page.getByRole('button', { name: 'Sip the chai' }).click();
    await page.waitForTimeout(150);
    const s = await chaiState();
    log('gap7', `after_sip_${i}`, s);
    await page.waitForTimeout(700);
  }
  await page.close();
}

/* ---------- GAP 8: ticket punch + music ---------- */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page);
  await page.goto(BASE);
  const punchState = async () => page.evaluate(() => {
    const vis = (sel) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };
    const audio = document.querySelector('[data-audio]');
    const fab = document.querySelector('[data-na-music-fab]');
    return {
      punching: document.querySelector('[data-na-ticket-stage]').classList.contains('na-punching'),
      punched: document.querySelector('.na').classList.contains('na-punched'),
      holeVisible: vis('[data-na-punch-hole]'),
      stubVisible: vis('[data-na-ticket-stub]'),
      ticketLabel: document.querySelector('[data-open]')?.textContent.trim(),
      audioPaused: audio.paused,
      audioTime: Math.round(audio.currentTime * 100) / 100,
      fabPressed: fab.getAttribute('aria-pressed'),
      fabHidden: fab.hidden,
    };
  });
  log('gap8', 'before_punch', await punchState());
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  for (const ms of [200, 500, 900]) {
    await page.waitForTimeout(ms === 200 ? 200 : ms === 500 ? 300 : 400);
    log('gap8', `t+${ms}ms_after_punch`, await punchState());
  }
  await page.waitForTimeout(600);
  log('gap8', 'settled_1500ms', await punchState());
  // pause toggle via the floating music button
  const fab = page.locator('[data-na-music-fab]');
  await fab.click();
  await page.waitForTimeout(300);
  log('gap8', 'after_music_fab_pause_click', await punchState());
  await fab.click();
  await page.waitForTimeout(300);
  log('gap8', 'after_music_fab_resume_click', await punchState());
  await page.close();
}

/* ---------- EXTRA: reduced motion ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(400);
  const rm = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const allVisible = [...document.querySelectorAll('h1, h2')].every((h) => {
      const r = h.getBoundingClientRect(); return r.width > 0 && getComputedStyle(h).visibility !== 'hidden';
    });
    const trainAnim = getComputedStyle(q('[data-na-train]')).animationName;
    return {
      allHeadingsVisible: allVisible,
      busScale: getComputedStyle(q('[data-na-bus]')).getPropertyValue('--na-bus-scale'),
      busArrived: q('[data-na-bus]').classList.contains('na-bus-arrived'),
      boardVisible: getComputedStyle(q('[data-na-bus-board]')).opacity,
      bannerVisible: !q('#na-bus-banner').hidden,
      scratchDone: q('[data-scratch-canvas]').classList.contains('done'),
      trainAnimation: trainAnim,
      revealInCount: document.querySelectorAll('.na-rv.in').length,
      revealTotal: document.querySelectorAll('.na-rv').length,
    };
  });
  log('extra', 'reduced_motion', rm);
  // petals should be static: two screenshots 2s apart (countdown seconds tick, so expect small nonzero)
  await page.evaluate(() => document.querySelector('.na-families').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(500);
  const a = await page.screenshot({ type: 'png' });
  await page.waitForTimeout(2000);
  const b = await page.screenshot({ type: 'png' });
  log('extra', 'reduced_motion_pixel_diff_pct_2s', await pxDiff(page, a, b));
  await ctx.close();
}

/* ---------- EXTRA: no-JS readability ---------- */
{
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE);
  const nojs = await page.evaluate(() => {
    const txt = (s) => document.querySelector(s)?.textContent.trim() ?? null;
    const vis = (s) => { const el = document.querySelector(s); if (!el) return 'missing'; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return {
      ticketButtons: document.querySelectorAll('[data-open]').length,
      coupleHeading: txt('h1'),
      dateText: txt('[data-event-date]'),
      scheduleVisible: vis('.na-schedule-list'),
      busBoardVisible: vis('[data-na-bus-board]'),
      busBoardText: txt('[data-na-bus-board]'),
      bannerVisible: vis('#na-bus-banner'),
      bannerText: txt('#na-bus-banner'),
      scratchUnderVisible: vis('[data-scratch-under]'),
      scratchCanvasHidden: document.querySelector('[data-scratch-canvas]')?.offsetParent === null,
      eventsVisible: [...document.querySelectorAll('.na-signcard h3')].map((h) => h.textContent),
      beforeBoardVisible: vis('.na-before-board'),
      hashtag: txt('.na-hashtag'),
      carouselSlidesVisible: [...document.querySelectorAll('[data-na-slide]')].map((s) => { const r = s.getBoundingClientRect(); return r.width > 0; }),
    };
  });
  log('extra', 'no_js', nojs);
  await ctx.close();
}

/* ---------- EXTRA: horizontal overflow at all widths ---------- */
{
  const overflow = {};
  for (const w of [320, 360, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: 800 } });
    watch(page);
    await page.goto(BASE);
    await page.waitForTimeout(600);
    const top = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    // scroll through the whole page, tracking max overflow
    const max = await page.evaluate(async () => {
      let m = document.documentElement.scrollWidth - window.innerWidth;
      const h = document.documentElement.scrollHeight;
      for (let y = 0; y < h; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
        m = Math.max(m, document.documentElement.scrollWidth - window.innerWidth);
      }
      window.scrollTo(0, 0);
      return m;
    });
    overflow[`${w}px`] = { atTop: top, maxWhileScrolling: max };
    await page.close();
  }
  log('extra', 'horizontal_overflow_px', overflow);
}

results.errors = errors;
writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log('ERRORS COLLECTED: ' + JSON.stringify(errors));
console.log('WROTE ' + OUT);
await browser.close();
