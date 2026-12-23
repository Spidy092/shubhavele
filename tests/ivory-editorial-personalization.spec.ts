import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('sample editor is keyboard reachable and updates the original magazine, with explicit independent ceremonies', async ({page, context}) => {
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
  await page.goto('/invitations/ivory-editorial/');
  const opener = page.getByRole('button', {name:'Personalise sample'});
  await opener.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', {name:'Set the type'});
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("First person's name")).toBeFocused();
  await expect(panel).toContainText('Only this tab changes');
  await expect(panel.getByRole('button',{name:'Update preview'})).toBeInViewport();
  await expect(panel.getByRole('button',{name:'Cancel',exact:true})).toBeInViewport();
  const accessibility = await new AxeBuilder({page}).include('[data-iv-dialog]').analyze();
  expect(accessibility.violations.map(violation => ({id:violation.id,impact:violation.impact}))).toEqual([]);
  await panel.getByLabel("First person's name").fill('Shreelakshmi Venkatasubramaniam Chandrashekhar');
  await panel.getByLabel("Second person's name").fill('Veerabhadrappa Mohan Anandashankar');
  const wedding = panel.getByRole('group',{name:'Wedding',exact:true});
  await wedding.getByLabel('Date',{exact:true}).fill('2028-02-29');
  await wedding.getByLabel('Time (IST)').fill('17:45');
  await wedding.getByLabel('Venue').fill('The Long Fictional Courtyard, Upper Illustration Lane, Bengaluru');
  await wedding.getByLabel('Dress code').fill('Gold & midnight green');
  const mehendi = panel.getByRole('group',{name:'Mehendi',exact:true});
  await mehendi.getByLabel('Date',{exact:true}).fill('2028-02-28');
  await mehendi.getByLabel('Time (IST)').fill('12:20');
  await mehendi.getByLabel('Venue').fill('Different fictional terrace');
  await expect(page.locator('#iv-title')).toHaveText('Aryan Khanna & Myra Kapoor');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.locator('#iv-title')).toHaveText('Shreelakshmi Venkatasubramaniam Chandrashekhar & Veerabhadrappa Mohan Anandashankar');
  await expect(page.locator('[data-iv-monogram]').first()).toHaveText('S & V');
  await expect(page.locator('[data-iv-monogram]').last()).toHaveText('S & V');
  await expect(page.locator('[data-event-date]')).toHaveAttribute('datetime','2028-02-29T17:45:00+05:30');
  await expect(page.locator('[data-event-date]')).toHaveText('Tuesday, 29 February 2028, 5:45 PM IST');
  await expect(page.locator('[data-event-venue]')).toHaveText('The Long Fictional Courtyard, Upper Illustration Lane, Bengaluru');
  await expect(page.locator('[data-iv-event="0"]')).toContainText('Different fictional terrace');
  await expect(page.locator('[data-iv-event="0"] time')).toHaveAttribute('datetime','2028-02-28T12:20:00+05:30');
  await expect(page.locator('[data-iv-event="1"] time')).toHaveAttribute('datetime','2028-02-29T17:45:00+05:30');
  await expect(page.locator('[data-iv-event="2"] time')).toHaveAttribute('datetime','2027-03-07T19:30:00+05:30');
  await expect(page.locator('[data-iv-dress="1"]')).toHaveText('Gold & midnight green');
  const countdown = Math.floor((Date.parse('2028-02-29T17:45:00+05:30') - Date.parse('2026-12-25T10:00:00Z')) / 86400000);
  await expect(page.locator('[data-iv-cd-days]')).toHaveText(String(countdown).padStart(2,'0'));
  await expect(page.locator('[data-ticker]')).toContainText('29 February 2028');
  await expect(page.locator('[data-iv-details-intro]')).toContainText('Upper Illustration Lane');
  await expect(page.locator('[data-iv-directions]')).not.toHaveAttribute('href',/./);
  await expect(page.locator('[data-share]')).toBeHidden();
  await expect(page.getByText('Illustrative story and artwork from the original sample')).toBeVisible();
  await expect(page.locator('[data-iv-editor-status]')).toHaveText('Preview updated · not saved');
  for (const width of [320,360,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    const layout = await page.evaluate(() => {
      const title = document.querySelector('#iv-title')!.getBoundingClientRect();
      const hero = document.querySelector('.iv-hero')!.getBoundingClientRect();
      const content = document.querySelector('.iv-cover-content')!.getBoundingClientRect();
      const art = document.querySelector('.iv-art')!.getBoundingClientRect();
      return {
        within: title.left >= 0 && title.right <= innerWidth,
        fullyVisible: title.top >= hero.top && title.bottom <= hero.bottom && content.bottom <= hero.bottom,
        artHeight: art.height, horizontal: document.documentElement.scrollWidth <= innerWidth,
        titleScroll: document.querySelector('#iv-title')!.scrollWidth <= document.querySelector('#iv-title')!.clientWidth,
      };
    });
    expect(layout).toMatchObject({within:true,fullyVisible:true,horizontal:true,titleScroll:true});
    expect(layout.artHeight).toBeGreaterThan(270);
    await opener.click();
    await expect(panel.getByLabel("First person's name")).toHaveValue('Shreelakshmi Venkatasubramaniam Chandrashekhar');
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
    await panel.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  await opener.click();
  await panel.getByLabel("First person's name").fill('<img src=x onerror=alert(1)>');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(page.locator('#iv-title')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#iv-title img')).toHaveCount(0);
  const preserved = await page.evaluate(async () => ({ local:localStorage.length, session:sessionStorage.length, cookies:document.cookie, databases:(await indexedDB.databases()).length }));
  expect(preserved).toEqual({local:0,session:0,cookies:'',databases:0});
  expect(errors).toEqual([]); expect(external).toEqual([]); expect(mutations).toEqual([]);
  await page.reload();
  await expect(page.locator('#iv-title')).toHaveText('Aryan Khanna & Myra Kapoor');
});

test('invalid input cannot change the preview; escape cancels, original sample reset is exact', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/invitations/ivory-editorial/');
  const opener = page.getByRole('button', {name:'Personalise sample'});
  await opener.click();
  const panel = page.getByRole('dialog');
  const first = panel.getByLabel("First person's name");
  await first.fill('  ');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('alert')).toContainText('current preview has not changed');
  await expect(page.locator('#iv-title')).toHaveText('Aryan Khanna & Myra Kapoor');
  await first.fill('Unapplied');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(first).toHaveValue('Aryan Khanna');
  const sample = await page.locator('[data-ticker]').textContent();
  const maps = await page.locator('[data-iv-directions]').getAttribute('href');
  await first.fill('Sample changed');
  await panel.getByRole('button',{name:'Update preview'}).click();
  await expect(page.locator('#iv-title')).toContainText('Sample changed');
  await opener.click();
  await panel.getByRole('button',{name:'Restore original sample'}).click();
  await expect(page.locator('#iv-title')).toHaveText('Aryan Khanna & Myra Kapoor');
  await expect(page.locator('[data-event-date]')).toHaveText('Sunday, 7 March 2027, 5:00 PM IST');
  expect(await page.locator('[data-ticker]').textContent()).toBe(sample);
  expect(await page.locator('[data-iv-directions]').getAttribute('href')).toBe(maps);
  await expect(page.locator('[data-share]')).toBeVisible();
  await expect(page.locator('[data-iv-fiction]').first()).toBeHidden();
  await expect(page.locator('[data-iv-editor-status]')).toHaveText('Original sample restored · not saved');
  await opener.click();
  await expect(first).toHaveValue('Aryan Khanna');
});

test('unchanged invitation still opens page, turns page and retains every navigation anchor; scriptless still shows original', async ({page, browser, baseURL}) => {
  await page.goto('/invitations/ivory-editorial/');
  await page.locator('[data-leaf]').click();
  await expect(page.locator('[data-leaf]')).toHaveClass(/open/);
  await page.locator('[data-page]').focus();
  await expect(page.locator('[data-page]')).toHaveAttribute('style',/rotateY\(-150deg\)/);
  for (const href of ['#details','#couple','#dress']) {
    await page.locator(`.iv-index a[href="${href}"]`).click();
    await expect(page.locator(href)).toBeInViewport();
  }
  const plain = await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:820}});
  try {
    const guest = await plain.newPage();
    await guest.goto(new URL('/invitations/ivory-editorial/',baseURL).href);
    await expect(guest.getByRole('button',{name:'Personalise sample'})).toHaveCount(0);
    await expect(guest.locator('#iv-title')).toHaveText('Aryan Khanna & Myra Kapoor');
    await expect(guest.locator('[data-event-date]')).toContainText('7 March 2027');
    await expect(guest.locator('.iv-events article')).toHaveCount(3);
    await guest.locator('.iv-index a[href="#dress"]').click();
    await expect(guest.locator('#dress')).toBeInViewport();
  } finally { await plain.close(); }
});
