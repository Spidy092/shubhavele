import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const designs = ['rose-post','first-flame','monsoon-plume','blossom-passage','wingbeat','silver-tide','golden-coordinates'];
const widths = [320,360,390,768,1440];
const capture = async (page: Page,name: string) => {
  if (!process.env.SVT_CAPTURE_DIR) return;
  await mkdir(process.env.SVT_CAPTURE_DIR,{recursive:true});
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:join(process.env.SVT_CAPTURE_DIR,name+'.png'),fullPage:true});
};
for(const id of designs){
  test(id+' retains original artwork and reveals personalised names and date without sign-in',async ({page,context})=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:390,height:844});
    const external:string[]=[], writes:string[]=[], errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await context.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url());
      if (u.hostname!=='127.0.0.1'){external.push(req.url());return route.abort();}
      if(!['GET','HEAD'].includes(req.method()))writes.push(req.method());
      return route.continue();
    });
    await page.goto('/save-the-date/'+id+'/');
    const opener=page.getByRole('button',{name:'Personalise sample'});
    const scene=page.locator('[data-save-date-scene]');
    const art=scene.locator('img').first();
    const src=await art.getAttribute('src');
    expect(src).toContain('/art/save-date-');
    await art.evaluate((image: HTMLImageElement)=>image.decode());
    await expect(scene).not.toHaveClass(/revealed/);
    await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
    await opener.focus();await page.keyboard.press('Enter');
    const dialog=page.getByRole('dialog',{name:'Make it yours'});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("First person's name")).toBeFocused();
    await dialog.getByLabel("First person's name").fill('Mira');
    await dialog.getByLabel("Second person's name").fill('Arun');
    await dialog.getByLabel('Wedding date').fill('2028-02-29');
    await dialog.getByLabel('City or location (optional)').fill('Bengaluru');
    await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
    await dialog.getByRole('button',{name:'Update preview'}).click();
    await expect(dialog).not.toBeVisible();await expect(opener).toBeFocused();
    await expect(page.locator('#wedding-date')).toHaveText('Mira & Arun');
    await expect(scene.locator('time')).toHaveAttribute('datetime','2028-02-29');
    await expect(scene.locator('time')).toHaveText('29 February 2028');
    await expect(scene.locator('[data-svt-art-names]')).toHaveText('Mira & Arun');
    await expect(scene.locator('[data-svt-art-date]')).toHaveText('29 February 2028');
    await expect(scene.locator('[data-svt-preview-city]')).toHaveText('Bengaluru');
    await expect(art).toHaveAttribute('src',src!);
    await page.locator('[data-svt-play]').click();
    await expect(scene).toHaveClass(/revealed/);await expect(scene).toHaveClass(/instant/);
    await expect(scene.locator('[data-svt-art-names]')).toBeVisible();
    await expect(scene.locator('[data-svt-art-date]')).toBeVisible();
    await expect(page.locator('[data-svt-edit-status]')).toHaveText('Preview updated · not saved');
    for (const width of widths) {
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>{
        const title=document.querySelector<HTMLElement>('#wedding-date')!,rect=title.getBoundingClientRect();
        const art=document.querySelector<HTMLElement>('[data-svt-art-names]')!;
        return document.documentElement.scrollWidth<=innerWidth+1&&rect.left>=0&&rect.right<=innerWidth+1&&title.scrollWidth<=title.clientWidth+1&&getComputedStyle(art).display!=='none';
      })).toBe(true);
    }
    await page.setViewportSize({width:390,height:844});
    if(id==='rose-post'||id==='first-flame'){
      await capture(page,id+'-short-personalised-390');
      await page.setViewportSize({width:1440,height:900});await capture(page,id+'-short-personalised-1440');
    }
    await page.locator('[data-svt-skip]').click();await expect(page.locator('#wedding-date')).toBeFocused();
    expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length,search:location.search}))).toEqual({local:0,session:0,search:''});
    await page.getByRole('button',{name:'Reset sample'}).click();
    await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
    await expect(scene.locator('[data-svt-art-date]')).toHaveText('14 February 2027');
    await expect(scene.locator('[data-svt-preview-city]')).toBeHidden();
    expect(writes).toEqual([]);expect(external).toEqual([]);expect(errors).toEqual([]);
  });
}
test('keyboard modal, atomic invalid values, literal text, long Kannada and Latin names at five widths, privacy/reset/reload',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:320,height:800});
  await page.goto('/save-the-date/rose-post/');
  const opener=page.getByRole('button',{name:'Personalise sample'}),dialog=page.getByRole('dialog',{name:'Make it yours'});
  await opener.click();await expect(dialog).toBeVisible();
  const axe=await new AxeBuilder({page}).include('[data-svt-edit-dialog]').analyze();
  expect(axe.violations.map(x=>({id:x.id,impact:x.impact}))).toEqual([]);
  await expect(dialog.getByRole('button',{name:'Update preview'})).toBeInViewport();
  await expect(dialog.getByRole('button',{name:'Cancel'})).toBeInViewport();
  await capture(page,'dialog-320');
  await dialog.getByLabel("First person's name").fill(' ');
  await dialog.getByRole('button',{name:'Update preview'}).click();
  await expect(dialog.locator('[data-svt-edit-error]')).toBeVisible();
  await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
  await dialog.getByLabel("First person's name").fill('Cancelled name');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();await expect(opener).toBeFocused();
  await opener.click();await expect(dialog.getByLabel("First person's name")).toHaveValue('Anika');
  const first='ಶ್ರೀಲಕ್ಷ್ಮಿ ವೆಂಕಟಸುಬ್ರಹ್ಮಣ್ಯ ಚಂದ್ರಶೇಖರ್';
  const second='Veerabhadrappa Mohan Anandashankar';
  const location='<img src=x onerror=alert(1)> Fictional city';
  await dialog.getByLabel("First person's name").fill(first);
  await dialog.getByLabel("Second person's name").fill(second);
  await dialog.getByLabel('Wedding date').fill('2028-02-29');
  await dialog.getByLabel('City or location (optional)').fill(location);
  await dialog.getByRole('button',{name:'Update preview'}).click();
  await page.locator('[data-svt-play]').click();
  await expect(page.locator('#wedding-date')).toHaveText(first+' & '+second);
  await expect(page.locator('[data-svt-preview-city]')).toHaveText(location);
  await expect(page.locator('[data-svt-preview-city] img')).toHaveCount(0);
  const city='Bengaluru · Fictional city';
  await opener.click();await dialog.getByLabel('City or location (optional)').fill(city);
  await dialog.getByRole('button',{name:'Update preview'}).click();
  for(const width of widths){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    await expect.poll(()=>page.evaluate(()=>{
      const title=document.querySelector<HTMLElement>('#wedding-date')!;
      const scene=document.querySelector<HTMLElement>('[data-save-date-scene]')!;
      const artTitle=document.querySelector<HTMLElement>('.svt-sky-title')!;
      const artNames=document.querySelector<HTMLElement>('[data-svt-art-names]')!;
      const motion=document.querySelector<SVGElement>('.svt-rose-letter')!;
      const t=title.getBoundingClientRect(),a=artTitle.getBoundingClientRect(),m=motion.getBoundingClientRect();
      const within=t.left>=0&&t.right<=innerWidth&&title.scrollWidth<=title.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;
      const artworkClear=scene.hasAttribute('data-svt-art-compact')?getComputedStyle(artNames).display==='none':a.bottom<=m.top+1;
      return within&&artworkClear;
    })).toBe(true);
    await capture(page,'rose-personalised-'+width);
  }
  await opener.click();await dialog.getByLabel('City or location (optional)').fill('Discarded city');
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await expect(page.locator('[data-svt-preview-city]')).toHaveText(city);
  await page.reload();await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
  await expect(page.locator('[data-svt-preview-city]')).toBeHidden();
});
test('original motion is user-triggered and still readable without JavaScript',async({page,browser})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/save-the-date/first-flame/');
  const scene=page.locator('[data-save-date-scene]');
  await expect(scene).not.toHaveClass(/revealed/);
  await page.locator('[data-svt-play]').click();await expect(scene).toHaveClass(/revealed/);
  await expect(scene).not.toHaveClass(/instant/);
  await expect(scene).toHaveClass(/instant/,{timeout:5000});
  const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:800}});
  try{
    const nojs=await context.newPage();
    for(const id of designs){
      await nojs.goto(new URL('/save-the-date/'+id+'/',page.url()).href);
      await expect(nojs.locator('#wedding-date')).toHaveText('Anika & Neel');
      await expect(nojs.locator('[data-svt-preview-date]')).toHaveText('14 February 2027');
      await expect(nojs.locator('[data-svt-personalize]')).toBeHidden();
      await expect(nojs.getByRole('link',{name:'Skip to date'})).toHaveAttribute('href','#wedding-date');
    }
  }finally{await context.close();}
});


test('invalid sample fields stay associated, visible and focused across unrelated edits and retry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/save-the-date/rose-post/');
  const opener = page.getByRole('button', { name: 'Personalise sample' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Make it yours' });
  const first = dialog.getByLabel("First person's name");
  const second = dialog.getByLabel("Second person's name");
  const date = dialog.getByLabel('Wedding date');
  const city = dialog.getByLabel('City or location (optional)');
  const update = dialog.getByRole('button', { name: 'Update preview' });
  const summary = dialog.locator('[data-svt-edit-error]');
  await first.fill(' ');
  await second.fill('');
  await date.fill('');
  await update.click();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(first).toHaveAttribute('aria-invalid', 'true');
  await expect(first).toHaveAccessibleDescription("Enter the first person's name.");
  await expect(second).toHaveAccessibleDescription("Enter the second person's name.");
  await expect(date).toHaveAccessibleDescription('Enter a valid calendar date.');
  await expect(summary).toContainText('3 highlighted fields');
  await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');

  await city.fill('Fictional city');
  await expect(summary).toBeVisible();
  await expect(first).toHaveAttribute('aria-invalid', 'true');
  await expect(second).toHaveAttribute('aria-invalid', 'true');
  await first.fill('Mira');
  await expect(first).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.locator('#svt-first-error')).toBeHidden();
  await expect(summary).toContainText('2 highlighted fields');
  await update.click();
  await expect(second).toBeFocused();
  await expect(second).toBeInViewport({ ratio: 1 });
  await expect(city).toHaveValue('Fictional city');
  await expect(page.locator('#wedding-date')).toHaveText('Anika & Neel');
  await second.fill('Arun');
  await date.fill('2028-02-29');
  await expect(summary).toBeHidden();
  await update.click();
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await expect(page.locator('#wedding-date')).toHaveText('Mira & Arun');
  await expect(page.locator('[data-svt-preview-city]')).toHaveText('Fictional city');
  await opener.click();
  await expect(first).toHaveValue('Mira');
  await expect(dialog.locator('[data-svt-field-error]:visible')).toHaveCount(0);
  await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(0);
});
