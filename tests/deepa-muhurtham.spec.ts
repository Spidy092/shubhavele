import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const path = '/invitations/deepa-muhurtham/';

test('opens with the keyboard and keeps guest controls working', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(path);
  const gate = page.getByRole('dialog');
  const starter = page.getByRole('button', {name:'Tap to light the lamp'});
  await expect(gate).toBeVisible();
  await expect(starter).toBeFocused();
  await starter.press('Enter');
  await expect(gate).toHaveAttribute('data-lit', '');
  const enter = page.getByRole('button', {name:'Enter the invitation'});
  await expect(enter).toBeFocused();
  await enter.press('Enter');
  await expect(gate).toBeHidden();
  await expect(page.getByRole('heading', {level:1, name:'Nandini & Aditya'})).toBeFocused();
  const wedding = page.getByRole('article').filter({ has:page.getByRole('heading',{name:'Muhurtham',exact:true}) });
  await wedding.getByRole('button',{name:'Event details'}).click();
  const eventDetails = page.getByRole('dialog',{name:'Muhurtham'});
  await expect(eventDetails.getByText('Please arrive before the ceremony.')).toBeVisible();
  await eventDetails.getByRole('button',{name:'Close event details'}).click();
  await expect(eventDetails).toBeHidden();
  await expect(wedding.getByRole('link',{name:'Calendar'})).toHaveAttribute('href', /20270314T021500Z/);
  const ics = await page.request.get('/invitations/deepa-muhurtham.ics');
  expect(ics.ok()).toBe(true);
  expect(await ics.text()).toContain('DTSTART:20270314T021500Z');
  await page.getByRole('button',{name:'Couple',exact:true}).click();
  await expect(page.getByText('Together for the celebration')).toBeVisible();
  await expect(page.getByRole('button',{name:'Play music'})).toHaveAttribute('aria-pressed','false');
  await page.getByRole('button',{name:'Play music'}).click();
  await expect(page.getByRole('button',{name:'Pause music'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Pause music'}).click();
  await page.getByRole('button',{name:'Offer a blessing'}).click();
  await expect(page.getByText('A little light and a lifetime of joy.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('validates RSVP and renders wishes as text only', async ({ page }) => {
  await page.goto(path + '#aa-rsvp');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByLabel('Sample guest name').fill('Demo Guest');
  for (const box of await page.getByRole('checkbox').all()) await box.uncheck();
  await page.getByRole('button', { name: 'Preview RSVP' }).click();
  await expect(page.getByText('Choose at least one celebration.')).toBeVisible();
  await page.getByRole('radio',{name:'Regretfully decline'}).check();
  await expect(page.getByLabel('Party size')).toBeHidden();
  await page.getByRole('button',{name:'Preview RSVP'}).click();
  await expect(page.getByText('Sample response previewed for Demo Guest. Nothing was sent.')).toBeVisible();
  await page.getByLabel('Sample wish',{exact:true}).fill('<b>Good wishes</b>');
  await page.getByRole('button',{name:'Add sample wish'}).click();
  await expect(page.getByText('<b>Good wishes</b>')).toBeVisible();
  await expect(page.locator('.aa-wishes blockquote b')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('<b>Good wishes</b>')).toHaveCount(0);
});

test('the lamp can be dragged and invalid drops leave it unlit', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto(path);
  const lamp = page.locator('[data-aa-target]');
  const flame = page.getByRole('button',{name:'Light the lamp with the flame'});
  const rect = (await flame.boundingBox())!;
  const bowl = (await lamp.boundingBox())!;
  const x = rect.x + rect.width/2, y = rect.y + rect.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x + 35,y + 44,{steps:6});
  await page.mouse.up();
  await expect(page.getByRole('dialog')).not.toHaveAttribute('data-lit','');
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(bowl.x + bowl.width/2,bowl.y + bowl.height*.41,{steps:8});
  await page.mouse.up();
  await expect(page.getByRole('button',{name:'Enter the invitation'})).toBeFocused();
});

test('fits six viewports and can skip the gate', async ({ page }) => {
  for (const [width,height] of [[320,568],[360,720],[390,844],[768,1024],[1024,768],[1440,900]]) {
    await page.setViewportSize({width,height});
    await page.goto(path);
    await expect(page.getByRole('button',{name:'Skip opening'})).toBeInViewport();
    await expect(page.getByRole('button',{name:'Tap to light the lamp'})).toBeInViewport();
    await page.getByRole('button',{name:'Skip opening'}).click();
    await expect(page.getByRole('heading',{level:1})).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('date and directions work without scripts and reduced motion bypasses the gate', async ({ browser, page }) => {
  const noJs = await browser.newContext({javaScriptEnabled:false});
  try {
    const offlineScript = await noJs.newPage();
    await offlineScript.goto(path);
    await expect(offlineScript.getByRole('heading',{level:1})).toBeVisible();
    await expect(offlineScript.locator('[data-aa-gate]')).toBeHidden();
    await expect(offlineScript.getByRole('link',{name:'Open in Maps'})).toHaveAttribute('href', /^https:\/\/www.google.com\/maps/);
    await expect(offlineScript.getByRole('heading',{name:'How the day unfolds'})).toBeVisible();
  } finally { await noJs.close(); }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(path);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading',{level:1})).toBeVisible();
  const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(audit.violations.map(v => ({id:v.id, nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
});

test('touch opens the invitation without needing a drag', async ({ browser }) => {
  const phone = await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:360,height:720}});
  try {
    const page = await phone.newPage();
    await page.goto(path);
    await page.getByRole('button',{name:'Tap to light the lamp'}).tap();
    await page.getByRole('button',{name:'Enter the invitation'}).tap();
    await expect(page.getByRole('heading',{level:1})).toBeFocused();
  } finally { await phone.close(); }
});
