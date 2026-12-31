import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { parseDemo } from '../src/templates/bengaluru-in-bloom/parse';

const demo = JSON.parse(readFileSync('src/templates/bengaluru-in-bloom/demo.json', 'utf8'));
const route = '/invitations/bengaluru-in-bloom/';

test('the ceremony supplies catalogue data and each event uses its own time zone', () => {
  const record = structuredClone(demo);
  record.partners = ['Akshara', 'Madhav'];
  record.events.reverse();
  record.events[0].timeZone = 'America/New_York';
  record.gallery = [{src: '/art/wedding.webp', alt: 'Example photograph'}];
  const template = parseDemo(record);
  expect(template.title).toBe('Akshara & Madhav');
  expect(template.date).toBe(demo.events[2].startsAt);
  expect(template.events.at(-1)?.time).toBe('01:30');
  expect(template.events.map(event => event.illustration)).toEqual(['lanterns','coffee','flowers','leaf']);
  expect(template.gallery).toEqual(record.gallery);
  expect(parseDemo({...record, gallery:[]}).gallery).toEqual([]);
  delete record.gallery;
  expect(parseDemo(record).gallery).toBeUndefined();
  expect(() => parseDemo({...record, ceremonyId:'missing'})).toThrow(/ceremonyId/);
  expect(() => parseDemo({...record, events:[...record.events,record.events[0]]})).toThrow(/unique/);
  expect(() => parseDemo({...record, gallery:[{src:'https://example.com/photo.jpg',alt:'Invalid'}]})).toThrow();
});

for (const [width,height] of [[320,568],[360,780],[390,844],[420,740],[768,1024],[1440,900],[844,390]]) {
  test(`guest journey fits ${width}x${height} with reduced motion`, async ({page}) => {
    await page.setViewportSize({width,height});
    await page.emulateMedia({reducedMotion:'reduce'});
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.url().startsWith('http') && new URL(request.url()).hostname !== '127.0.0.1') errors.push(request.url());
    });
    await page.goto(route);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => {img.loading='eager'; return img.decode()}));
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('h1')).toHaveText('Ira & Karthik');
    await expect(page.locator('.bloom-cover .bloom-medal')).toHaveText('IK');
    if (height > width || height >= 700) await expect(page.locator('[data-bloom-skip]')).toBeInViewport({ratio:.98});
    await expect(page.locator('[data-bloom-photo]')).toHaveCount(demo.gallery.length);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    await page.getByRole('link',{name:'Open invitation'}).press('Enter');
    await expect(page.locator('#details')).toBeFocused();
    await expect(page.locator('.bloom-paper time')).toContainText('9:15 am IST');
    await expect(page.locator('.bloom-wing').first()).toHaveCSS('transform','none');
    if (height >= 568) await expect(page.locator('.bloom-paper .bloom-action')).toBeInViewport({ratio:.99});
    expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    await page.getByRole('link',{name:'View the programme'}).click();
    await expect(page.locator('#programme')).toBeInViewport();
    await expect(page.locator('.bloom-event')).toHaveCount(demo.events.length);
    await expect(page.getByText('Get directions')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('keyboard opens the invitation, skips the cover and navigates the programme', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto(route);
  const open = page.locator('[data-bloom-open]');
  await open.press('Space');
  await expect(page.locator('#details')).toBeFocused();
  await expect(page.locator('.bloom-paper .bloom-action')).toBeInViewport();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('[data-bloom-skip]')).toBeFocused();
  await expect(page.locator('[data-bloom-skip]')).toHaveCSS('opacity','1');
  await page.keyboard.press('Tab');
  await expect(page.locator('.bloom-paper .bloom-action')).toBeFocused();
  await expect(page.locator('#garden')).toHaveClass(/is-day/);
  await page.locator('[data-bloom-return]').click();
  await expect(open).toBeFocused();
  await page.locator('[data-bloom-skip]').press('Enter');
  await expect(page.locator('#programme')).toBeFocused();
  await expect(page.locator('#bloom-programme-title')).toHaveClass(/bloom-writing/);
  await expect(page.locator('#bloom-programme-title span')).toHaveCSS('clip-path','none');
  const index = page.getByRole('navigation', {name:'Jump to a function'});
  await index.getByRole('link', {name:/Wedding ceremony/}).press('Enter');
  await expect(page.locator('#function-wedding')).toBeFocused();
  await expect(page.locator('#function-wedding')).toBeInViewport();
  await expect.poll(() => page.locator('#function-wedding h3').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41)).toBe(0);
});

test('switching to reduced motion during the opening goes directly to the letter', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto(route);
  await page.locator('[data-bloom-open]').click();
  await expect(page.locator('.bloom-day')).toHaveCSS('clip-path', /round [1-9]/);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('#details')).toBeFocused();
  await expect(page.locator('.bloom-day')).toHaveCSS('clip-path','none');
  await expect(page.locator('.bloom-paper .bloom-action')).toBeInViewport();
  await expect(page.locator('.bloom-sparks i')).toHaveCount(0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(page.locator('#garden')).toHaveClass(/is-day/);
  await expect(page.locator('.bloom-paper .bloom-action')).toBeInViewport();
});

test('native scrolling swings the gates in both directions and carries one painting through the story', async ({page}) => {
  await page.setViewportSize({width:1920,height:963});
  await page.goto(route);
  await page.evaluate(() => document.fonts.ready);
  const scroll = (y:number) => page.evaluate(top => scrollTo({top,behavior:'instant'}),y);
  const gate = page.locator('.bloom-wing').first();
  const closed = await gate.evaluate(el => getComputedStyle(el).transform);
  await page.mouse.move(1000,480);
  await page.mouse.wheel(0,195);
  await expect(gate).not.toHaveCSS('transform',closed);
  expect((await page.locator('.bloom-cover').boundingBox())?.y).toBeCloseTo(0);
  await scroll(0);
  await expect(gate).toHaveCSS('transform',closed);
  const landscape = page.locator('.bloom-day > img');
  const geometry = async () => landscape.evaluate(el => ({
    start: el.getBoundingClientRect().top,
    end: el.getBoundingClientRect().bottom,
    ceremonyTop: document.querySelector('#details')!.getBoundingClientRect().top,
    storyBottom: document.querySelector('.bloom-story')!.getBoundingClientRect().bottom,
  }));
  await expect(landscape).toHaveCount(1);
  const travel = await page.locator('.bloom-cover').evaluate((el:HTMLElement) => el.offsetHeight);
  await scroll(travel * .59);
  const day = page.locator('.bloom-day');
  await expect(day).toHaveCSS('clip-path',/round [1-9]/);
  expect((await geometry()).start).toBeCloseTo(0);
  await scroll(travel);
  await expect(page.locator('#garden')).toHaveClass(/is-day/);
  const first = await geometry();
  expect(first.start).toBeCloseTo(first.ceremonyTop);
  expect(first.end).toBeCloseTo(first.storyBottom);
  await scroll(travel + 1200);
  const next = await geometry();
  expect(Math.abs(next.start + 1200)).toBeLessThan(1);
  expect(next.end - next.start).toBeCloseTo(first.end - first.start);
});

test('phone scroll reverses the arch and the programme illustrations, and Escape finishes the opening', async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await page.goto(route);
  const garden = page.locator('#garden');
  await expect(garden).toHaveClass(/bloom-staged/);
  const scroll = (top:number) => page.evaluate(y => scrollTo({top:y,behavior:'instant'}),top);
  const travel = await page.locator('.bloom-cover').evaluate((el:HTMLElement) => el.offsetHeight);
  const day = page.locator('.bloom-day');
  const closed = await day.evaluate(el => getComputedStyle(el).clipPath);
  await scroll(travel * .59);
  await expect(day).toHaveCSS('clip-path', /round [1-9]/);
  await scroll(travel * .8);
  const letter = page.locator('.bloom-letter');
  await expect(letter).toHaveCSS('opacity','1');
  await scroll(0);
  await expect(day).toHaveCSS('clip-path',closed);
  await page.locator('[data-bloom-open]').click();
  await expect(day).toHaveCSS('clip-path', /round [1-9]/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#details')).toBeFocused();
  await expect(garden).toHaveClass(/is-day/);
  const breakfast = page.locator('#function-breakfast');
  const y = await breakfast.evaluate(el => scrollY + el.getBoundingClientRect().top);
  const thread = breakfast.locator('.bloom-thread');
  const scale = () => thread.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m22);
  await scroll(y - 540);
  await expect.poll(scale).toBeLessThan(.05);
  await scroll(y - 80);
  await expect.poll(scale).toBeGreaterThan(.5);
  await scroll(y - 540);
  await expect.poll(scale).toBeLessThan(.05);
});

test('guest photos appear throughout the invitation and retain keyboard and swipe viewing', async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(route);
  const requests: string[] = [];
  page.on('request', request=>{if(request.method()!=='GET') requests.push(request.url())});
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  const photos = page.locator('[data-bloom-photo]');
  await expect(photos).toHaveCount(demo.gallery.length);
  for (const [index,photo] of demo.gallery.entries()) {
    await expect(photos.nth(index)).toHaveAttribute('href',photo.src);
    await expect(photos.nth(index).locator('img')).toHaveAttribute('alt',photo.alt);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.locator('.bloom-story [data-bloom-photo]')).toHaveCount(1);
  await expect(page.locator('.bloom-summary [data-bloom-photo]')).toHaveCount(1);
  await expect(page.locator('.bloom-finale [data-bloom-photo]')).toHaveCount(1);
  await expect(page.getByRole('heading', {name:'Our photographs'})).toHaveCount(0);
  await photos.first().press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('dialog img')).toHaveAttribute('alt',demo.gallery[1].alt);
  await page.getByRole('button',{name:'Previous photograph'}).click();
  await expect(page.locator('.bloom-paging')).toContainText('1 of 3');
  const frame = (await page.locator('dialog img').boundingBox())!;
  await page.mouse.move(frame.x + 100,frame.y + frame.height/2);
  await page.mouse.down();
  await page.mouse.move(frame.x + 18,frame.y + frame.height/2);
  await page.mouse.up();
  await expect(page.locator('.bloom-paging')).toContainText('2 of 3');
  await page.keyboard.press('Escape');
  await expect(photos.first()).toBeFocused();
  expect(requests).toEqual([]);
});

test('visible calendar link names preserve event context and match their label', async ({page,baseURL}) => {
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  const origin=new URL(baseURL!).origin;
  const unexpected:string[]=[];
  // Test only the local sample DOM; no media, downloads or external service.
  await page.route('**/*', async intercepted=>{
    const request=intercepted.request();
    if (new URL(request.url()).origin!==origin || request.method()!=='GET') {
      unexpected.push(request.method()+' '+request.url());
      return intercepted.abort();
    }
    if (['image','media'].includes(request.resourceType())) return intercepted.abort();
    return intercepted.continue();
  });
  await page.goto(route);
  const links=page.locator('.bloom-tools a[download]');
  await expect(links).toHaveCount(demo.events.length);
  const result=await new AxeBuilder({page}).include('.bloom-tools').withRules(['label-content-name-mismatch']).analyze();
  expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
  for (const event of demo.events) {
    const link=page.getByRole('link',{name:`Add to calendar: ${event.label}`,exact:true});
    await expect(link).toHaveText('Add to calendar');
    await expect(link).toHaveAttribute('download','');
  }
  expect(unexpected).toEqual([]);
});

test('details and calendar downloads work with scripts disabled', async ({browser,baseURL,request})=>{
  const page=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:568}});
  try {
    await page.goto(new URL(route,baseURL).href);
    await page.locator('[data-bloom-skip]').click();
    await expect(page.locator('#programme')).toBeInViewport();
    await expect(page.locator('[data-bloom-photo]').first()).toHaveAttribute('href',demo.gallery[0].src);
    await expect(page.locator('.bloom-compose')).toBeHidden();
    for (const event of demo.events) {
      await expect(page.getByRole('heading',{name:event.label})).toBeVisible();
      const link=page.getByRole('link',{name:`Add to calendar: ${event.label}`,exact:true});
      const response=await request.get((await link.getAttribute('href'))!);
      expect(response.ok()).toBeTruthy();
      const utc=new Date(event.startsAt).toISOString().replace(/[-:]/g,'').replace('.000Z','Z');
      expect(await response.text()).toContain(`DTSTART:${utc}`);
    }
  } finally { await page.close() }
});

test('optional music, safe wishes and accessible controls',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(route);
  await page.getByRole('button',{name:'Play music'}).click();
  await page.getByRole('button',{name:'Pause music'}).click();
  await page.getByText('Leave a wish').click();
  await page.getByLabel('Your name').fill('Guest');
  await page.getByLabel('Your wish').fill('<b>Congratulations</b>');
  await page.getByRole('button',{name:'Add my wish'}).click();
  await expect(page.locator('[data-wishes-list]')).toContainText('<b>Congratulations</b>');
  await expect(page.locator('[data-wishes-list] b')).toHaveCount(0);
  await expect(page.getByText('Leave a wish')).toBeFocused();
  await expect(page.locator('.bloom-wishes li')).toBeInViewport();
  await page.getByText('Leave a wish').click();
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([]);
});
