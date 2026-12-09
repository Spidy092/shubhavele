import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const url='/invitations/mallige-morning/';
test('Mallige opens with a jasmine bloom and exposes the Morning Dial, galleries and existing RSVP',async({page,request})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto(url);
  await expect(page.locator('.bloom-shape').first()).toHaveCSS('opacity','0');
  await page.getByRole('button',{name:'Pull the jasmine strand'}).click();
  await expect(page.locator('.bloom-shape').first()).toHaveCSS('opacity','1');
  await expect(page.locator('#details-title')).toBeFocused();
  await page.getByRole('radio',{name:/Coffee & welcome/}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.dial-events h3:visible')).toHaveText('Wedding ceremony');
  const href=await page.getByRole('link',{name:'Add to calendar: Wedding ceremony'}).getAttribute('href');
  expect(await (await request.get(href!)).text()).toContain('SUMMARY:Kavya & Rohan · Wedding ceremony');
  await page.getByRole('button',{name:'View photo: couple portrait'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.mm-milestone')).toHaveCount(3);
  await expect(page.locator('[data-mm-progress]')).toBeVisible();
  await expect(page.locator('[data-countdown]')).toContainText(/to go|has passed/);
  await page.getByText('Open RSVP',{exact:true}).click();
  await expect(page.getByRole('checkbox',{name:/Wedding ceremony/})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:/Sangeet/})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Wishes wall'})).toBeVisible();
  await page.getByText('Optional event example: Sangeet').click();
  await expect(page.locator('.extra-event')).toContainText('Not scheduled');
});

test('Mallige keeps a reachable static schedule and a still for reduced motion',async({page,browser})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(url);
  await page.getByRole('button',{name:'Pull the jasmine strand'}).press('Enter');
  await expect(page.locator('#details-title')).toBeFocused();
  await expect(page.locator('.bloom-shape').first()).toHaveCSS('transform','none');
  const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(scan.violations.map(item=>({id:item.id,targets:item.nodes.map(node=>node.target)}))).toEqual([]);
  const context=await browser.newContext({javaScriptEnabled:false});
  try{const still=await context.newPage();await still.goto(url);await still.getByRole('link',{name:'Skip to event details'}).click();await expect(still.locator('.dial-events li:visible')).toHaveCount(3);}
  finally{await context.close();}
});
