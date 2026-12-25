import {expect, test, type Page} from '@playwright/test';

const routes = ['/', '/invitations/mysuru-royal/', '/invitations/woodland-birthday/', '/invitations/nam-mane/', '/invitations/little-moon/'];
const widths = [1440, 768, 390, 360, 320];
const navigationLabels = ['Collection', 'Save the Date', 'How it works', 'Sign in'];

async function assertHeaderNavigation(page: Page, expectedLabels = navigationLabels) {
  const header = page.locator('header.site-header');
  const nav = header.getByRole('navigation', {name: 'Main navigation'});
  const logo = header.getByRole('link', {name: 'Shubhavele home'});
  const navLinks = nav.getByRole('link');
  await expect(nav).toHaveCount(1);
  await expect(nav).toBeVisible();
  await expect(navLinks).toHaveCount(expectedLabels.length);
  await expect(navLinks).toHaveText(expectedLabels);
  const navBox = await nav.boundingBox();
  const logoBox = await logo.boundingBox();
  expect(navBox, 'navigation has a real layout box').not.toBeNull();
  expect(logoBox).not.toBeNull();
  expect(logoBox!.x + logoBox!.width).toBeLessThan(navBox!.x);

  const boxes: Array<{x:number; y:number; width:number; height:number}> = [];
  for (const link of await navLinks.all()) {
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual((await page.viewportSize())!.width);
    expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    boxes.push(box!);
  }
  for (let i = 0; i < boxes.length; i++) {
    const current = boxes[i];
    // No nav target can crowd the logo or another target.
    for (const other of [logoBox!, ...boxes.slice(0, i)]) {
      const overlapX = Math.min(current.x + current.width, other.x + other.width) - Math.max(current.x, other.x);
      const overlapY = Math.min(current.y + current.height, other.y + other.height) - Math.max(current.y, other.y);
      expect(overlapX <= 0.5 || overlapY <= 0.5).toBeTruthy();
    }
    if (i > 0) {
      const previous = boxes[i - 1];
      const currentMid = current.y + current.height / 2, previousMid = previous.y + previous.height / 2;
      expect(currentMid).toBeGreaterThanOrEqual(previousMid - 1);
      if (Math.abs(currentMid - previousMid) <= 1) expect(current.x).toBeGreaterThanOrEqual(previous.x + previous.width - 1);
    }
  }
  await logo.focus();
  for (const link of await navLinks.all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    expect(await link.evaluate(el => {
      const style = getComputedStyle(el);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    })).toBeTruthy();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', {name:'Explore invitations', exact:true})).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(navLinks.last()).toBeFocused();
}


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
      if (path === '/') {
        await expect(links).toHaveCount(2);
        await assertHeaderNavigation(page);
      } else {
        await expect(links).toHaveCount(1);
        await expect(page.locator('header')).toHaveCount(0);
        await expect(page.getByRole('link', {name:'Made with Shubhavele', exact:true})).toHaveAttribute('href', '/');
        await expect(page.getByRole('link', {name:'Browse more invitations', exact:true})).toHaveAttribute('href', '/#collection');
      }
      for (const link of await links.all()) {
        await expect(link).toHaveAttribute('href','/');
        const art = await link.getByRole('img', {name:'Shubhavele'}).evaluate(async img => {
          const image = img as HTMLImageElement;
          await image.decode();
          const rect = image.getBoundingClientRect();
          return {src: new URL(image.currentSrc).pathname, natural: image.naturalWidth / image.naturalHeight, rendered: rect.width / rect.height};
        });
        expect(art.src).toBe('/brand/logo-transparent.webp');
        expect(art.rendered).toBeCloseTo(art.natural, 2);
      }
      const {scrollWidth, clientWidth} = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBe(clientWidth);
    }
  }
  expect(errors).toEqual([]);
});


for (const width of [320, 360, 390, 768, 1440]) test(`main navigation reflows synthetic mixed-script labels at 200% text size, ${width}px`, async ({page}) => {
  await page.setViewportSize({width, height:844});
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const nav = page.getByRole('navigation', {name:'Main navigation'});
  const links = nav.getByRole('link');
  const originalDestinations = await links.evaluateAll(items => items.map(item => (item as HTMLAnchorElement).href));
  // Synthetic long script samples only; these are not approved UI translations.
  const labels = ['ಕನ್ನಡ ಕನ್ನಡ ಕನ್ನಡ', 'हिन्दी हिन्दी हिन्दी', 'Long fixture navigation label', 'Account access fixture'];
  await links.evaluateAll((items, labels) => {
    for (let i = 0; i < items.length; i++) {
      const link = items[i] as HTMLAnchorElement;
      link.style.fontSize = 2 * parseFloat(getComputedStyle(link).fontSize) + 'px';
      link.lang = ['kn', 'hi', 'en', 'en'][i];
      link.textContent = labels[i];
    }
  }, labels);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await assertHeaderNavigation(page, labels);
  expect(await links.evaluateAll(items => items.map(item => (item as HTMLAnchorElement).href))).toEqual(originalDestinations);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('mobile direct navigation reaches catalogue, occasion recovery and footer without a menu', async ({page}) => {
  await page.setViewportSize({width:320, height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/', async route => {
    const response = await route.fetch();
    const html = await response.text();
    const article = /<article data-category="birthday">[\s\S]*?<\/article>/g;
    expect(html.match(article)).toHaveLength(1);
    // Explicit inconsistent-inventory fixture: the existing Birthday option has no available card.
    return route.fulfill({response, body:html.replace(article,'')});
  });
  await page.goto('/');
  await assertHeaderNavigation(page);
  const nav = page.getByRole('navigation',{name:'Main navigation'});
  const collectionLink = nav.getByRole('link',{name:'Collection',exact:true});
  await expect(collectionLink).toHaveAttribute('href','#collection');
  await expect(nav.getByRole('link',{name:'Save the Date',exact:true})).toHaveAttribute('href','/save-the-date/');
  const accountUrl = new URL(await nav.getByRole('link',{name:'Sign in',exact:true}).evaluate(el => (el as HTMLAnchorElement).href));
  const editorUrl = new URL(await page.getByRole('link',{name:'Try Naadu editor',exact:true}).evaluate(el => (el as HTMLAnchorElement).href));
  const permittedOrigins = [new URL(page.url()).origin, 'https://shubhavele.life', 'https://live.shubhavele.life'];
  expect(accountUrl.pathname).toBe('/app/');
  expect(editorUrl.pathname).toBe('/app/');
  expect(editorUrl.searchParams.get('template')).toBe('naadu');
  expect(permittedOrigins).toContain(accountUrl.origin);
  expect(permittedOrigins).toContain(editorUrl.origin);
  await collectionLink.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#collection$/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  const collection = page.locator('#collection');
  const all = collection.getByRole('button',{name:'All occasions',exact:true});
  await expect(all).toBeVisible();
  const cards = collection.locator('.invite-grid > article:visible');
  const total = await cards.count();
  expect(total).toBeGreaterThan(0);
  const available = collection.locator('[data-filter]:not([data-filter="all"]):not([data-filter="birthday"])').first();
  const category = await available.getAttribute('data-filter');
  await available.press('Enter');
  await expect(available).toHaveAttribute('aria-pressed','true');
  expect(await cards.count()).toBeGreaterThan(0);
  expect(await cards.evaluateAll((items, expected) => items.every(item => (item as HTMLElement).dataset.category === expected), category)).toBeTruthy();
  const birthday = collection.getByRole('button',{name:'Birthday',exact:true});
  await birthday.press('Enter');
  await expect(birthday).toHaveAttribute('aria-pressed','true');
  await expect(cards).toHaveCount(0);
  await expect(collection.locator('[data-filter-result]')).toHaveText('No designs match this occasion.');
  const reset = collection.getByRole('button',{name:'Show all designs',exact:true});
  await reset.press('Enter');
  await expect(all).toBeFocused();
  await expect(cards).toHaveCount(total);
  await nav.getByRole('link',{name:'How it works',exact:true}).press('Enter');
  await expect(page).toHaveURL(/#how$/);
  await page.locator('footer.site-footer').getByRole('link',{name:'The collection',exact:true}).press('Enter');
  await expect(page).toHaveURL(/#collection$/);
  await expect(page.locator('footer.site-footer').getByRole('link',{name:'Made with Shubhavele',exact:true})).toHaveAttribute('href','/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('scriptless touch navigation retains direct links, logo and visible catalogue', async ({browser, baseURL}) => {
  const context = await browser.newContext({javaScriptEnabled:false, hasTouch:true, reducedMotion:'reduce', viewport:{width:390,height:844}});
  try {
    const page = await context.newPage();
    await page.goto(new URL('/',baseURL!).href);
    const nav = page.getByRole('navigation',{name:'Main navigation'});
    await expect(nav.getByRole('link')).toHaveCount(4);
    for (const link of await nav.getByRole('link').all()) await expect(link).toBeVisible();
    await expect(page.locator('header.site-header').getByRole('link',{name:'Shubhavele home'})).toBeVisible();
    await nav.getByRole('link',{name:'Collection',exact:true}).tap();
    await expect(page).toHaveURL(/#collection$/);
    const collection = page.locator('#collection');
    await expect(collection.locator('[data-filters-wrap]')).toBeHidden();
    expect(await collection.locator('.invite-grid > article:visible').count()).toBeGreaterThan(0);
    await nav.getByRole('link',{name:'How it works',exact:true}).tap();
    await expect(page).toHaveURL(/#how$/);
    await page.locator('footer.site-footer').getByRole('link',{name:'The collection',exact:true}).tap();
    await expect(page).toHaveURL(/#collection$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  } finally {
    await context.close();
  }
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
