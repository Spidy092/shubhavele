import {expect,test} from '@playwright/test';
for(const [width,motion] of [[320,'reduce'],[360,'no-preference'],[390,'no-preference'],[768,'reduce'],[1440,'no-preference']] as const){
 test('Mysuru Royal sample enlarged photo stays keyboard accessible at '+width,async({page})=>{
  await page.setViewportSize({width,height:width===1440?900:740});await page.emulateMedia({reducedMotion:motion});
  await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'||u.pathname.startsWith('/audio/')?route.abort():route.continue()});
  await page.goto('/invitations/mysuru-royal/');const trigger=page.locator('[data-mr-gallery-item]').nth(1),dialog=page.locator('[data-mr-lightbox]'),close=page.locator('[data-mr-lb-close]'),caption=page.locator('[data-mr-lb-caption]'),photo=page.locator('[data-mr-lb-img]');
  const expectedCaption=await trigger.getAttribute('data-caption'),expectedSrc=await trigger.getAttribute('data-full'),expectedAlt=await trigger.locator('img').getAttribute('alt');
  await page.evaluate(()=>{document.documentElement.style.overflow='auto'});await trigger.scrollIntoViewIfNeeded();await trigger.focus();await page.keyboard.press('Enter');await expect(dialog).toBeVisible();await expect(close).toBeFocused();await expect(caption).toHaveText(expectedCaption!);await expect(photo).toHaveAttribute('src',expectedSrc!);await expect(photo).toHaveAttribute('alt',expectedAlt!);
  for(const key of ['Tab','Tab','Shift+Tab','Shift+Tab']){await page.keyboard.press(key);await expect(close).toBeFocused()}
  await page.evaluate(()=>document.querySelector<HTMLElement>('[data-mr-gallery-item]')?.focus());await expect(close).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('hidden');
  const box=await close.boundingBox();expect(box?.width).toBeGreaterThanOrEqual(44);expect(box?.height).toBeGreaterThanOrEqual(44);expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width+.5);
  const scroll=await page.evaluate(()=>window.scrollY);await page.mouse.wheel(0,500);await page.waitForTimeout(200);expect(await page.evaluate(()=>window.scrollY)).toBe(scroll);
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('auto');
  await trigger.click();await expect(dialog).toBeVisible();await close.click();await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();
  await trigger.click();await expect(dialog).toBeVisible();await page.mouse.click(5,5);await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();
 })
}
test.describe('touchscreen',()=>{test.use({hasTouch:true,viewport:{width:390,height:740}});test('Mysuru Royal sample gallery touch close restores the exact thumbnail',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'||u.pathname.startsWith('/audio/')?route.abort():route.continue()});await page.goto('/invitations/mysuru-royal/');const trigger=page.locator('[data-mr-gallery-item]').nth(1),dialog=page.locator('[data-mr-lightbox]');await trigger.scrollIntoViewIfNeeded();await trigger.tap();await expect(dialog).toBeVisible();await page.locator('[data-mr-lb-close]').tap();await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('');
})});

// The shared controller accepts multiple explicit controls for future reviewed
// samples; verify it without altering any other template or adding assets.
test('native gallery controller cycles only available controls and handles immediate reopen',async({page})=>{
 const {build}=await import('esbuild');const {fileURLToPath}=await import('node:url');
 const result=await build({entryPoints:[fileURLToPath(new URL('../src/templates/shared/gallery-dialog.ts',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'GalleryModalFixture'});
 await page.setContent('<button id="from-a">Photo A</button><button id="from-b">Photo B</button><dialog hidden><button id="close">Close</button><button id="prev">Previous</button><button id="next">Next</button></dialog>');
 await page.addScriptTag({content:result.outputFiles[0].text});
 await page.evaluate(()=>{
   const dialog=document.querySelector('dialog')!,close=document.querySelector<HTMLButtonElement>('#close')!,prev=document.querySelector<HTMLButtonElement>('#prev')!,next=document.querySelector<HTMLButtonElement>('#next')!;
   const fixture=(window as unknown as {GalleryModalFixture:{bindGalleryDialog:(d:HTMLDialogElement,c:HTMLButtonElement,a:HTMLButtonElement[])=>{open:(s:HTMLElement)=>boolean,close:()=>void}}}).GalleryModalFixture;
   const modal=fixture.bindGalleryDialog(dialog,close,[prev,next]);
   document.querySelector<HTMLElement>('#from-a')!.addEventListener('click',event=>modal.open(event.currentTarget as HTMLElement));
   document.querySelector<HTMLElement>('#from-b')!.addEventListener('click',event=>modal.open(event.currentTarget as HTMLElement));
   (window as unknown as {fixtureModal:typeof modal}).fixtureModal=modal;
 });
 const dialog=page.locator('dialog'),close=page.locator('#close'),prev=page.locator('#prev'),next=page.locator('#next'),a=page.locator('#from-a'),b=page.locator('#from-b');
 await a.click();await expect(close).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(next).toBeFocused();await page.keyboard.press('Tab');await expect(close).toBeFocused();await page.keyboard.press('Tab');await expect(prev).toBeFocused();await page.keyboard.press('Tab');await expect(next).toBeFocused();
 await prev.evaluate((button:HTMLButtonElement)=>button.disabled=true);await page.keyboard.press('Tab');await expect(close).toBeFocused();await page.keyboard.press('Tab');await expect(next).toBeFocused();
 // Native close event is asynchronous. A close+reopen in one UI tick must not
 // hide the new modal or restore the previous source's focus/scroll.
 await page.evaluate(()=>{const modal=(window as unknown as {fixtureModal:{close:()=>void,open:(s:HTMLElement)=>boolean}}).fixtureModal;modal.close();modal.open(document.querySelector<HTMLElement>('#from-b')!);});
 await page.waitForTimeout(100);await expect(dialog).toHaveJSProperty('open',true);await expect(close).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('hidden');
 await dialog.evaluate((element:HTMLDialogElement)=>element.close());await expect(dialog).toBeHidden();await expect(b).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('');
});
