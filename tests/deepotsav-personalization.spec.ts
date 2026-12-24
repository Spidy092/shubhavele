import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('sample editor is keyboard reachable and updates the original ghat invitation, with explicit independent ceremonies', async ({page, context}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width:320, height:800 });
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00Z'));
  const errors: string[] = [], external: string[] = [], mutations: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== '127.0.0.1') { external.push(request.url()); return route.abort(); }
    if (request.method() !== 'GET' && request.method() !== 'HEAD') mutations.push(request.method());
    return route.continue();
  });
  await page.goto('/invitations/deepotsav/');
  const opener = page.getByRole('button', {name:'Personalise sample'});
  await opener.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', {name:'Light up your names'});
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("First person's name")).toBeFocused();
  await expect(panel).toContainText('Only this tab changes');
  await expect(panel.getByRole('button',{name:'Update preview'})).toBeInViewport();
  await expect(panel.getByRole('button',{name:'Cancel',exact:true})).toBeInViewport();
  const accessibility = await new AxeBuilder({page}).include('[data-deep-dialog]').analyze();
  expect(accessibility.violations.map(violation => ({id:violation.id,impact:violation.impact}))).toEqual([]);
  await panel.getByLabel("First person's name").fill('Shreelakshmi Venkatasubramaniam Chandrashekhar');
  await panel.getByLabel("Second person's name").fill('Veerabhadrappa Mohan Anandashankar');
  const wedding = panel.getByRole('group',{name:'Wedding',exact:true});
  await wedding.getByLabel('Date',{exact:true}).fill('2028-02-29');
  await wedding.getByLabel('Time (IST)').fill('17:45');
  await wedding.getByLabel('Venue').fill('The Long Fictional Courtyard, Upper Illustration Lane, Bengaluru');
  await wedding.getByLabel('Dress code').fill('Gold & midnight green');
  const sangeet = panel.getByRole('group',{name:'Sangeet',exact:true});
  await sangeet.getByLabel('Date',{exact:true}).fill('2028-02-28');
  await sangeet.getByLabel('Time (IST)').fill('12:20');
  await sangeet.getByLabel('Venue').fill('Different fictional terrace');
  await expect(page.locator('#deep-title')).toHaveText('Yash Thakur & Anika Desai');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.locator('#deep-title')).toHaveText('Shreelakshmi Venkatasubramaniam Chandrashekhar & Veerabhadrappa Mohan Anandashankar');
  await expect(page.locator('[data-deep-monogram]').first()).toHaveText('S & V');
  await expect(page.locator('[data-deep-monogram]').last()).toHaveText('S & V');
  await expect(page.locator('[data-event-date]')).toHaveAttribute('datetime','2028-02-29T17:45:00+05:30');
  await expect(page.locator('[data-event-date]')).toHaveText('Tuesday, 29 February 2028, 5:45 PM IST');
  await expect(page.locator('[data-event-venue]')).toHaveText('The Long Fictional Courtyard, Upper Illustration Lane, Bengaluru');
  await expect(page.locator('[data-deep-event="0"]')).toContainText('Different fictional terrace');
  await expect(page.locator('[data-deep-event="0"] time')).toHaveAttribute('datetime','2028-02-28T12:20:00+05:30');
  await expect(page.locator('[data-deep-event="1"] time')).toHaveAttribute('datetime','2028-02-29T17:45:00+05:30');
  await expect(page.locator('[data-deep-event="2"] time')).toHaveAttribute('datetime','2027-02-14T20:30:00+05:30');
  await expect(page.locator('[data-deep-dress="1"]')).toHaveText('Gold & midnight green');
  const countdown = Math.floor((Date.parse('2028-02-29T17:45:00+05:30') - Date.parse('2026-12-25T10:00:00Z')) / 86400000);
  await expect(page.locator('[data-deep-cd-days]')).toHaveText(String(countdown).padStart(2,'0'));
  await expect(page.locator('[data-deep-sky-monogram]')).toHaveText('S & V');
  await expect(page.locator('[data-deep-sky-monogram]')).toBeVisible();
  await expect(page.locator('[data-sky-diya]:visible')).toHaveCount(0);
  await expect(page.locator('[data-deep-sky-monogram]')).toHaveCSS('animation-name','none');
  await expect(page.locator('[data-sparks]')).toBeHidden();
  await expect(page.locator('[data-deep-directions]')).not.toHaveAttribute('href',/./);
  await expect(page.locator('[data-share]')).toBeHidden();
  await expect(page.getByText('Illustrative story and artwork from the original sample')).toBeVisible();
  await expect(page.locator('[data-deep-editor-status]')).toHaveText('Preview updated · not saved');
  for (const width of [320,360,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    const layout = await page.evaluate(() => {
      const title = document.querySelector('#deep-title')!.getBoundingClientRect();
      const hero = document.querySelector('.deep-hero')!.getBoundingClientRect();
      const content = document.querySelector('.deep-hero-content')!.getBoundingClientRect();
      const sky = document.querySelector('.deep-sky')!.getBoundingClientRect();
      const scene = document.querySelector('[data-deep-scene]')!.getBoundingClientRect();
      return {
        within: title.left >= 0 && title.right <= innerWidth,
        fullyVisible: title.top >= hero.top && title.bottom <= hero.bottom && content.bottom <= hero.bottom,
        skySeparated: content.bottom <= sky.top + 1 && sky.bottom <= scene.top + 1, sceneHeight: scene.height, horizontal: document.documentElement.scrollWidth <= innerWidth,
        titleScroll: document.querySelector('#deep-title')!.scrollWidth <= document.querySelector('#deep-title')!.clientWidth,
      };
    });
    expect(layout).toMatchObject({within:true,fullyVisible:true,horizontal:true,titleScroll:true});
    expect(layout.skySeparated).toBeTruthy();
    expect(layout.sceneHeight).toBeGreaterThanOrEqual(220);
    await opener.click();
    await expect(panel.getByLabel("First person's name")).toHaveValue('Shreelakshmi Venkatasubramaniam Chandrashekhar');
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
    await panel.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  await opener.click();
  await panel.getByLabel("First person's name").fill('<img src=x onerror=alert(1)>');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(page.locator('#deep-title')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#deep-title img')).toHaveCount(0);
  const preserved = await page.evaluate(async () => ({ local:localStorage.length, session:sessionStorage.length, cookies:document.cookie, databases:(await indexedDB.databases()).length }));
  expect(preserved).toEqual({local:0,session:0,cookies:'',databases:0});
  expect(errors).toEqual([]); expect(external).toEqual([]); expect(mutations).toEqual([]);
  await page.reload();
  await expect(page.locator('#deep-title')).toHaveText('Yash Thakur & Anika Desai');
});

test('invalid input cannot change the preview; escape cancels, original sample reset is exact', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/invitations/deepotsav/');
  const opener = page.getByRole('button', {name:'Personalise sample'});
  await opener.click();
  const panel = page.getByRole('dialog');
  const first = panel.getByLabel("First person's name");
  await first.fill('  ');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('alert')).toContainText('current preview has not changed');
  await expect(page.locator('#deep-title')).toHaveText('Yash Thakur & Anika Desai');
  await first.fill('Unapplied');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(first).toHaveValue('Yash Thakur');
  const dots = await page.locator('[data-sky-diya]').count();
  const maps = await page.locator('[data-deep-directions]').getAttribute('href');
  await first.fill('Sample changed');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(page.locator('#deep-title')).toContainText('Sample changed');
  await opener.click();
  await panel.getByRole('button',{name:'Restore original sample'}).click();
  await expect(page.locator('#deep-title')).toHaveText('Yash Thakur & Anika Desai');
  await expect(page.locator('[data-event-date]')).toHaveText('Sunday, 14 February 2027, 7:00 PM IST');
  await expect(page.locator('[data-sky-diya]:visible')).toHaveCount(dots);
  await expect(page.locator('[data-deep-sky-monogram]')).toBeHidden();
  expect(await page.locator('[data-deep-directions]').getAttribute('href')).toBe(maps);
  await expect(page.locator('[data-share]')).toBeVisible();
  await expect(page.locator('[data-deep-fiction]').first()).toBeHidden();
  await expect(page.locator('[data-deep-editor-status]')).toHaveText('Original sample restored · not saved');
  await opener.click();
  await expect(first).toHaveValue('Yash Thakur');
});

test('edited non-Latin initials retain the living diya scene; reduced-motion and scriptless still paths remain usable', async ({page, browser, baseURL}) => {
  await page.goto('/invitations/deepotsav/');
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Personalise sample'}).click();
  const panel = page.getByRole('dialog');
  await panel.getByLabel("First person's name").fill('ಮಾಧವಿ ಶ್ರೀನಿವಾಸ');
  await panel.getByLabel("Second person's name").fill('ಶ್ರೇಯಸ್ ಗೌಡ');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(page.locator('#deep-title')).toHaveText('ಮಾಧವಿ ಶ್ರೀನಿವಾಸ & ಶ್ರೇಯಸ್ ಗೌಡ');
  await expect(page.locator('[data-deep-sky-monogram]')).toHaveText('ಮಾಧವಿ & ಶ್ರೇಯಸ್');
  await expect(page.locator('[data-sky-diya]:visible')).toHaveCount(0);
  await expect(page.locator('[data-deep-sky-monogram]')).toHaveCSS('animation-name','deep-personalised-sky');
  const scene = page.locator('[data-deep-scene]');
  await scene.focus();
  await expect(page.locator('[data-diya].lit')).toHaveCount(18);
  await expect(page.locator('[data-sparks]')).toBeVisible();
  await page.locator('.deep-skip').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#details$/);
  await expect(page.locator('#details')).toBeFocused();
  await expect(page.locator('#details')).toBeInViewport({timeout:15000});
  const plain = await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:820},reducedMotion:'reduce'});
  try {
    const guest = await plain.newPage();
    await guest.goto(new URL('/invitations/deepotsav/',baseURL).href);
    await expect(guest.getByRole('button',{name:'Personalise sample'})).toHaveCount(0);
    await expect(guest.locator('#deep-title')).toHaveText('Yash Thakur & Anika Desai');
    await expect(guest.locator('[data-event-date]')).toContainText('14 February 2027');
    await expect(guest.locator('.deep-events article')).toHaveCount(3);
    await expect(guest.locator('[data-deep-sky-monogram]')).toBeHidden();
    await expect(guest.locator('[data-sky-diya]:visible')).not.toHaveCount(0);
    await guest.locator('.deep-skip').focus();
    await guest.keyboard.press('Enter');
    await expect(guest).toHaveURL(/#details$/);
  await expect(guest.locator('#details')).toBeFocused();
  await expect(guest.locator('#details')).toBeInViewport();
  } finally { await plain.close(); }
});
