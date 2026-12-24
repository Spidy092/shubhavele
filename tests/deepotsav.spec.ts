import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function pixelFraction(a: string, b: string): number {
  return Number(execFileSync('python3', ['-c', 'from PIL import Image, ImageChops\nimport sys\na=Image.open(sys.argv[1]).convert("RGB"); b=Image.open(sys.argv[2]).convert("RGB"); d=ImageChops.difference(a,b); print(sum(1 for p in d.getdata() if max(p)>15)/(a.width*a.height))', a, b], { encoding: 'utf8' }).trim());
}

test('diyas light in sequence without input, then respond to drag and scroll', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/invitations/deepotsav/');
  const sky = page.locator('[data-sky-diya]');
  expect(await sky.count()).toBeGreaterThanOrEqual(20);
  const skyInitiallyLit = await page.locator('[data-sky-diya].lit').count();
  const states: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (i) await page.waitForTimeout(5000);
    states.push(await page.locator('[data-diya].lit').count());
  }
  expect(await page.locator('[data-sky-diya].lit').count()).toBeGreaterThan(skyInitiallyLit);
  expect(await sky.evaluateAll(dots => dots.every(dot => {
    const r = dot.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  }))).toBeTruthy();
  expect(states[0]).toBeLessThan(states[1]);
  expect(states[1]).toBeLessThan(states[2]);
  expect(states[2]).toBeLessThan(states[3]);
  expect(states[3]).toBe(18);
  expect(await page.locator('[data-diya]').count()).toBeGreaterThanOrEqual(5);
  expect(errors).toEqual([]);
  await expect(page.locator('.deep-mono')).toBeInViewport();
  await expect(page.locator('.deep-countdown')).toBeInViewport();
  const seconds = await page.locator('[data-deep-cd-secs]').textContent();
  await page.waitForTimeout(1200);
  expect(await page.locator('[data-deep-cd-secs]').textContent()).not.toBe(seconds);
  await expect(page.locator('[data-event-date]')).toContainText('Sunday, 14 February 2027');
  await expect(page.locator('.deep-events')).toContainText('Sat, 13 Feb 2027');
  await expect(page.locator('.deep-events')).toContainText('Sun, 14 Feb 2027');
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.reload();
  await page.addStyleTag({ content: '.deep *, .deep *::before, .deep *::after { animation-play-state: paused !important; } .deep-sparks { visibility: hidden !important; }' });
  const scene = page.locator('[data-deep-scene]');
  const box = (await scene.boundingBox())!;
  const dir = mkdtempSync(join(tmpdir(), 'deepotsav-drag-'));
  await page.screenshot({ path: join(dir, 'before.png') });
  const before = await page.locator('[data-diya].lit').count();
  await page.mouse.move(box.x + box.width * .1, box.y + box.height * .6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .9, box.y + box.height * .6, { steps: 20 });
  await page.mouse.up();
  expect(await page.locator('[data-diya].lit').count()).toBeGreaterThan(before);
  await page.screenshot({ path: join(dir, 'after.png') });
  const dragFraction = pixelFraction(join(dir, 'before.png'), join(dir, 'after.png'));
  console.log(`Deepotsav drag pixel change: ${(dragFraction * 100).toFixed(3)}%`);
  rmSync(dir, { recursive: true, force: true });
  expect(dragFraction).toBeGreaterThan(0.005);
  await page.evaluate(() => window.scrollTo(0, window.innerHeight));
  await expect(page.locator('.deep')).toHaveCSS('--scroll', '1');
});

test('responsive captures and overflow', async ({ page }) => {
  for (const width of [320, 360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/invitations/deepotsav/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width !== 320) await page.screenshot({ path: `design/review/deepotsav-${width}.png`, fullPage: true });
  }
});

test('ambient motion changes more than one percent of the viewport over two seconds', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'deepotsav-motion-'));
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/invitations/deepotsav/');
    await page.waitForTimeout(15000);
    await page.screenshot({ path: join(dir, 'a.png') });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: join(dir, 'b.png') });
    const fraction = pixelFraction(join(dir, 'a.png'), join(dir, 'b.png'));
    console.log(`Deepotsav ambient pixel change: ${(fraction * 100).toFixed(3)}%`);
    expect(fraction).toBeGreaterThan(0.01);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
