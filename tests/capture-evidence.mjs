import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const local = process.argv[2] === 'local';
const folder = local ? 'docs/screenshots' : 'research/competitors/screenshots';
const origin = 'http://127.0.0.1:4321';
const targets = local ? {
  home: origin + '/',
  'mysuru-royal': origin + '/invitations/mysuru-royal/',
  'woodland-birthday': origin + '/invitations/woodland-birthday/',
  'nam-mane': origin + '/invitations/nam-mane/',
  'little-moon': origin + '/invitations/little-moon/',
} : {
  'invitara-chandan-baag': 'https://invitara.co.in/demo/chandan-baag/',
  'dil-se-invite-arjun-meera': 'https://dilseinvite.in/demo/arjun-meera/',
  'utsavelle-ever-after': 'https://www.utsavelle.com/i/ever-after/common',
  'azhaippu': 'https://www.azhaippu.com/',
  'invity': 'https://invity.com/',
  'wedsites': 'https://wedsites.com/',
};

await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
const observations = await Promise.all(Object.entries(targets).map(async ([name, source]) => {
  const series = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => {
        let lcp = null;
        let cls = 0;
        let lastShift = 0;
        let sessionStart = 0;
        let shiftTotal = 0;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput) continue;
            if (entry.startTime - lastShift >= 1000 || entry.startTime - sessionStart >= 5000) {
              shiftTotal = 0;
              sessionStart = entry.startTime;
            }
            lastShift = entry.startTime;
            shiftTotal += entry.value;
            cls = Math.max(cls, shiftTotal);
          }
        }).observe({ type: 'layout-shift', buffered: true });
        window.snapshotMetrics = () => ({ lcp, cls, overflow: document.documentElement.scrollWidth - innerWidth });
      });
      if (viewport.width === 390) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750 });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      }
      const result = await page.goto(source, { timeout: 24000, waitUntil: 'domcontentloaded' });
      if (!result?.ok()) throw new Error('HTTP ' + result?.status());
      await page.waitForTimeout(2500);
      const metrics = await page.evaluate(() => window.snapshotMetrics());
      const screenshot = name + '-' + viewport.width + '.jpg';
      await page.screenshot({ path: folder + '/' + screenshot, animations: 'disabled', quality: 83, timeout: 12000 });
      series.push({ viewport, url: page.url(), title: await page.title(), ...metrics, screenshot });
    } catch (error) {
      series.push({ viewport, error: String(error).split('\n')[0] });
    } finally {
      await context.close();
    }
  }
  return { name, source, series };
}));
await browser.close();
await writeFile(folder + '/measurements.json', JSON.stringify({
  verifiedOn: '2026-11-30',
  method: 'Chromium cold contexts. One observation per viewport. Reduced motion. Mobile 150ms simulated latency, 1.6 Mbps down, 0.75 Mbps up, 4x CPU slowdown. Desktop unthrottled. Observe 2.5s after DOMContentLoaded. Parallel targets share host. LCP and CLS are limited lab samples; INP was not measured.',
  observations,
}, null, 2) + '\n');
console.log(observations.map(({ name, series }) => [name, ...series.map(item => item.error ?? item.screenshot)].join(' ')).join('\n'));
