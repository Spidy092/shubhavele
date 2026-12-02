// Naadu screenshot capture: opened (ticket-punched) state at 1440/768/390/360
// plus bus-revealed and lightbox states at 1440/390. Zero console/page
// errors are asserted. Serves dist/ on its own port (4323) so it never
// clashes with the Playwright suite's preview server (4322).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

const outDir = 'design/review/naadu';
const baseURL = 'http://127.0.0.1:4323';
const sizes = [
  [1440, 900],
  [768, 1024],
  [390, 844],
  [360, 780],
];

await mkdir(outDir, { recursive: true });

const server = spawn('npx', ['astro', 'preview', '--host', '127.0.0.1', '--port', '4323'], {
  stdio: 'ignore',
});
const waitForServer = async () => {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(baseURL + '/');
      if (res.ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('preview server did not start');
};

const errors = [];
let failures = 0;

try {
  await waitForServer();
  const browser = await chromium.launch();
  for (const [width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${width}: ${error.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${width}: console: ${msg.text()}`);
    });
    await page.goto(baseURL + '/invitations/naadu/');
    await page.getByRole('button', { name: 'PUNCH THE TICKET' }).press('Enter');
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${outDir}/naadu-${width}.png` });

    if (width === 1440 || width === 390) {
      // Bus date reveal state.
      await page.locator('[data-tap-reveal]').scrollIntoViewIfNeeded();
      await page.locator('[data-tap-reveal]').click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${outDir}/naadu-bus-${width}.png` });
      // Lightbox state.
      await page.locator('[data-na-gallery-item]').first().scrollIntoViewIfNeeded();
      await page.locator('[data-na-gallery-item]').first().click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${outDir}/naadu-lightbox-${width}.png` });
      await page.keyboard.press('Escape');
    }
    await context.close();
  }
  await browser.close();
} finally {
  server.kill();
}

if (errors.length) {
  console.error('ERRORS:', errors);
  failures = 1;
}
console.log(`captured ${sizes.length} viewports + 4 state shots into ${outDir}/`);
process.exit(failures);
