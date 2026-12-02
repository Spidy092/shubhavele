// Tiny check: is the bellTop jump in verify2 a page-scroll artifact? Record scrollY alongside.
import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:4323/invitations/naadu/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(BASE);
await page.getByRole('button', { name: 'PUNCH THE TICKET' }).click();
await page.waitForTimeout(1400);
await page.evaluate(() => { const el = document.querySelector('[data-tap-reveal]'); const r = el.getBoundingClientRect(); window.scrollTo({ top: window.scrollY + r.top + r.height / 2 - window.innerHeight / 2, behavior: 'instant' }); });
await page.waitForTimeout(400);
const geo = async () => page.evaluate(() => ({
  scrollY: Math.round(window.scrollY),
  bellTop: Math.round(document.querySelector('[data-na-bell]').getBoundingClientRect().top * 10) / 10,
  bellTransform: getComputedStyle(document.querySelector('[data-na-bell]')).transform,
  cordH: Math.round(document.querySelector('[data-na-cord]').getBoundingClientRect().height * 10) / 10,
}));
console.log('before_click', JSON.stringify(await geo()));
await page.locator('[data-tap-reveal]').click();
await page.waitForTimeout(290);
console.log('mid_pull_290ms', JSON.stringify(await geo()));
await page.waitForTimeout(400);
console.log('after_reveal_690ms', JSON.stringify(await geo()));
await browser.close();
