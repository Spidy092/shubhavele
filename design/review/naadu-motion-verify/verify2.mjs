// Follow-up verification: re-measure gap 1 + gap 2 with instant scrolling,
// investigate gap 5 touch swipe, gap 6 cord geometry, gap 8 stub motion.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:4323/invitations/naadu/';
const OUT = new URL('./results2.json', import.meta.url).pathname;
const results = {};
const log = (gap, key, value) => {
  (results[gap] ??= {})[key] = value;
  console.log(`[${gap}] ${key}: ${JSON.stringify(value)}`);
};
const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};
// Scroll instantly to an element's centre and wait until scrollY is stable.
const scrollToElInstant = async (page, sel) => {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const r = el.getBoundingClientRect();
    const y = window.scrollY + r.top + r.height / 2 - window.innerHeight / 2;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  }, sel);
  await page.waitForFunction(() => {
    const y = window.scrollY;
    return new Promise((res) => setTimeout(() => res(window.scrollY === y), 250));
  });
  await page.waitForTimeout(150);
};

/* ---------- GAP 1 (redo) + GAP 2 (redo) ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(1400);
  const probe = async (sel) => page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { cp: cs.getPropertyValue('--na-cp'), focus: cs.getPropertyValue('--na-focus'), transform: cs.transform, topInViewport: Math.round(r.top) };
  }, sel);
  const sels = ['[data-na-scroll="hero"]', '[data-na-scroll="street"]', '[data-na-scroll="board"]', '[data-na-scroll="card"]', '[data-na-scroll="countdown"]', '[data-na-scroll="chai"]', '[data-na-scroll="closing"]'];
  // top of page
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  const atTop = {};
  for (const s of sels) atTop[s] = await probe(s);
  log('gap1-redo', 'scrollY0', atTop);
  // each element centred in turn
  const centred = {};
  for (const s of sels.slice(1)) {
    await scrollToElInstant(page, s);
    centred[s] = await probe(s);
  }
  log('gap1-redo', 'each_centred', centred);
  // gap 2: bus scale/board at top vs centred (same page)
  const busState = async () => page.evaluate(() => {
    const fig = document.querySelector('[data-na-bus]');
    const board = document.querySelector('[data-na-bus-board]');
    const cs = getComputedStyle(fig);
    const br = board.getBoundingClientRect();
    return { scale: cs.getPropertyValue('--na-bus-scale'), y: cs.getPropertyValue('--na-bus-y'), arrived: fig.classList.contains('na-bus-arrived'), boardVisible: br.width > 0 && br.height > 0 && getComputedStyle(board).opacity !== '0', boardOpacity: getComputedStyle(board).opacity };
  });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  log('gap2-redo', 'at_top', await busState());
  await scrollToElInstant(page, '[data-na-bus]');
  log('gap2-redo', 'bus_centred_instant', await busState());
  // also: bus just entering viewport (figure top at 90% viewport height) vs centred
  await page.evaluate(() => { const el = document.querySelector('[data-na-bus]'); const r = el.getBoundingClientRect(); window.scrollTo({ top: window.scrollY + r.top - window.innerHeight * 0.9, behavior: 'instant' }); });
  await page.waitForTimeout(300);
  log('gap2-redo', 'bus_top_at_90pct_viewport', await busState());
  await scrollToElInstant(page, '[data-na-bus]');
  log('gap2-redo', 'bus_centred_again', await busState());
  await page.close();
}

/* ---------- GAP 4 (redo, longer settle) ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(1400);
  await scrollToElInstant(page, '.na-families');
  await page.waitForTimeout(2500); // let reveals/transitions fully settle
  const shot = async () => (await page.screenshot({ type: 'png' })).toString('base64');
  const a = await shot();
  await page.waitForTimeout(2000);
  const b = await shot();
  const pct = await page.evaluate(async ([aB64, bB64]) => {
    const load = (b64) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + b64; });
    const [ia, ib] = await Promise.all([load(aB64), load(bB64)]);
    const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height;
    const x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const dA = x.getImageData(0, 0, c.width, c.height).data;
    x.clearRect(0, 0, c.width, c.height); x.drawImage(ib, 0, 0);
    const dB = x.getImageData(0, 0, c.width, c.height).data;
    let ch = 0; const total = c.width * c.height;
    for (let i = 0; i < dA.length; i += 4) if (Math.abs(dA[i] - dB[i]) + Math.abs(dA[i + 1] - dB[i + 1]) + Math.abs(dA[i + 2] - dB[i + 2]) > 18) ch++;
    return +(((ch / total) * 100).toFixed(2));
  }, [a, b]);
  log('gap4-redo', 'pixel_diff_pct_2s_after_2.5s_settle', pct);
  await page.close();
}

/* ---------- GAP 5 swipe investigation ---------- */
{
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(1400);
  await scrollToElInstant(page, '[data-na-carousel]');
  await page.waitForTimeout(400);
  const trackInfo = await page.evaluate(() => {
    const t = document.querySelector('[data-na-carousel-track]');
    const cs = getComputedStyle(t);
    return { overflowX: cs.overflowX, touchAction: cs.touchAction, scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, scrollLeft: t.scrollLeft, snapType: cs.scrollSnapType };
  });
  log('gap5-invest', 'track_css', trackInfo);
  const state = async () => page.evaluate(() => ({
    count: document.querySelector('[data-na-carousel-count]')?.textContent,
    active: [...document.querySelectorAll('[data-na-slide]')].findIndex((s) => s.dataset.active === 'true'),
    scrollLeft: Math.round(document.querySelector('[data-na-carousel-track]').scrollLeft),
  }));
  log('gap5-invest', 'before_swipe', await state());
  const cdp = await page.context().newCDPSession(page);
  const track = await page.locator('[data-na-carousel-track]').boundingBox();
  const cy = track.y + track.height / 2;
  // sample scrollLeft DURING a slow leftward swipe
  const samples = [];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: track.x + track.width - 15, y: cy, id: 1 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: track.x + track.width - 15 - ((track.width - 30) * i) / 10, y: cy, id: 1 }] });
    await page.waitForTimeout(50);
    samples.push(await page.evaluate(() => Math.round(document.querySelector('[data-na-carousel-track]').scrollLeft)));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  log('gap5-invest', 'scrollLeft_during_swipe', samples);
  await page.waitForTimeout(1200);
  log('gap5-invest', 'after_swipe_settle_1200ms', await state());
  // second attempt: faster flick, longer distance, from centre of the centre slide
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 260, y: cy, id: 1 }] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 260 - (200 * i) / 6, y: cy, id: 1 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200);
  log('gap5-invest', 'after_second_flick', await state());
  // does a programmatic scroll of the track update the active slide? (isolates snap/scroll handler)
  await page.evaluate(() => { const t = document.querySelector('[data-na-carousel-track]'); t.scrollTo({ left: t.scrollWidth, behavior: 'instant' }); });
  await page.waitForTimeout(400);
  log('gap5-invest', 'after_programmatic_scroll_to_end', await state());
  await page.close();
}

/* ---------- GAP 6 cord geometry during pull ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(1400);
  await scrollToElInstant(page, '[data-tap-reveal]');
  const cordGeo = async () => page.evaluate(() => {
    const cord = document.querySelector('[data-na-cord]');
    const bell = document.querySelector('[data-na-bell]');
    const wrap = document.querySelector('[data-na-cord-wrap]');
    const cr = cord.getBoundingClientRect(); const br = bell.getBoundingClientRect(); const wr = wrap.getBoundingClientRect();
    const cs = getComputedStyle(cord);
    return { cordH: Math.round(cr.height * 10) / 10, cordW: Math.round(cr.width * 10) / 10, cordScaleY: cs.transform, bellTop: Math.round(br.top * 10) / 10, wrapH: Math.round(wr.height * 10) / 10 };
  });
  log('gap6-geo', 'before_pull', await cordGeo());
  await page.locator('[data-tap-reveal]').click();
  await page.waitForTimeout(290);
  log('gap6-geo', 'mid_pull_290ms', await cordGeo());
  await page.waitForTimeout(400);
  log('gap6-geo', 'after_reveal_690ms', await cordGeo());
  await page.close();
}

/* ---------- GAP 8 stub motion sample ---------- */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page);
  await page.goto(BASE);
  const stubGeo = async () => page.evaluate(() => {
    const stub = document.querySelector('[data-na-ticket-stub]');
    const hole = document.querySelector('[data-na-punch-hole]');
    const sr = stub.getBoundingClientRect(); const hr = hole.getBoundingClientRect();
    return { stubTransform: getComputedStyle(stub).transform, stubOpacity: getComputedStyle(stub).opacity, stubX: Math.round(sr.x), stubY: Math.round(sr.y), holeOpacity: getComputedStyle(hole).opacity, holeScale: getComputedStyle(hole).transform };
  });
  await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
  await page.waitForTimeout(350);
  log('gap8-geo', 'mid_punch_350ms', await stubGeo());
  await page.waitForTimeout(400);
  log('gap8-geo', 'at_750ms', await stubGeo());
  await page.close();
}

results.errors = errors;
writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log('ERRORS COLLECTED: ' + JSON.stringify(errors));
console.log('WROTE ' + OUT);
await browser.close();
