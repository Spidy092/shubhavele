import {expect, test} from '@playwright/test';

const routes = ['/', '/invitations/mysuru-royal/', '/invitations/woodland-birthday/', '/invitations/nam-mane/', '/invitations/little-moon/'];
const widths = [1440, 768, 390, 360, 320];

test('approved branding loads at its original aspect ratio without crowding navigation', async ({page}) => {
  // 25 page loads with image decoding; needs headroom under full-suite load.
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', response => {
    if (response.url().includes('/brand/') && response.status() >= 400) errors.push(response.url());
  });
  for (const path of routes) {
    for (const width of widths) {
      await page.setViewportSize({width, height: 860});
      await page.goto(path);
      const links = page.getByRole('link', {name:'Shubhavele home'});
      await expect(links).toHaveCount(2);
      for (const [position, link] of (await links.all()).entries()) {
        await expect(link).toHaveAttribute('href','/');
        const art = await link.getByRole('img', {name:'Shubhavele'}).evaluate(async img => {
          const image = img as HTMLImageElement;
          await image.decode();
          const rect = image.getBoundingClientRect();
          return {src: new URL(image.currentSrc).pathname, natural: image.naturalWidth / image.naturalHeight, rendered: rect.width / rect.height};
        });
        const compact = path !== '/' && position === 0 && width <= 480;
        expect(art.src).toBe(compact ? '/brand/brand-symbol.webp' : '/brand/logo-transparent.webp');
        expect(art.rendered).toBeCloseTo(art.natural, 2);
      }
      const logo = await links.first().boundingBox();
      const nav = await (path === '/'
        ? page.getByRole('navigation', {name:'Main navigation'})
        : page.getByRole('link', {name:'All invitations',exact:true})).boundingBox();
      expect(logo!.x + logo!.width).toBeLessThan(nav!.x);
      const {scrollWidth, clientWidth} = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBe(clientWidth);
    }
  }
  expect(errors).toEqual([]);
});

test('the browser, Apple and manifest icons use valid approved assets', async ({page, request}) => {
  for (const path of ['/', '/invitations/mysuru-royal/']) {
    await page.goto(path);
    const icons = await page.locator('link[rel=icon]').evaluateAll(links => links.map(link => link.getAttribute('href')));
    expect(icons).toEqual(['/brand/favicon.ico','/brand/favicon-16.png','/brand/favicon-32.png','/brand/favicon-48.png','/brand/favicon-96.png']);
    await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href','/brand/apple-touch-icon.png');
    await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','/site.webmanifest');
  }
  const manifest = await request.get('/site.webmanifest');
  expect(manifest.ok()).toBe(true);
  const {name, icons} = await manifest.json();
  expect(name).toBe('Shubhavele');
  expect(icons).toEqual([
    {src:'/brand/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
    {src:'/brand/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
  ]);
  for (const icon of ['/brand/favicon.ico','/brand/favicon-16.png','/brand/favicon-32.png','/brand/favicon-48.png','/brand/favicon-96.png','/brand/apple-touch-icon.png', ...icons.map((icon: {src:string})=>icon.src)]) {
    const response = await request.get(icon);
    expect(response.ok(), icon).toBe(true);
    expect(response.headers()['content-type'], icon).toMatch(/^image\//);
    expect((await response.body()).length).toBeGreaterThan(0);
  }
});
