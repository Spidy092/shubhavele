import {expect,test} from '@playwright/test';
for(const [width,motion] of [[320,'reduce'],[360,'no-preference'],[390,'no-preference'],[768,'reduce'],[1440,'no-preference']] as const){
  test('Naadu sample enlarged gallery keeps keyboard focus and returns it at '+width,async({page})=>{
    await page.setViewportSize({width,height:width===1440?900:740});await page.emulateMedia({reducedMotion:motion});
    // Existing source, no music playback, remote provider or data request.
    await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'||u.pathname.startsWith('/audio/')?route.abort():route.continue()});
    await page.goto('/invitations/naadu/');const trigger=page.locator('[data-na-gallery-item]').nth(1), dialog=page.locator('[data-na-lightbox]'), close=page.locator('[data-na-lb-close]'),prev=page.locator('[data-na-lb-prev]'),next=page.locator('[data-na-lb-next]'),count=page.locator('[data-na-lb-count]');
    await page.evaluate(()=>{document.documentElement.style.overflow='auto'});await trigger.scrollIntoViewIfNeeded();await trigger.focus();await page.keyboard.press('Enter');await expect(dialog).toBeVisible();await expect(close).toBeFocused();await expect(count).toHaveText('2 / 3');
    await expect(dialog).toHaveJSProperty('open',true);expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('hidden');
    const focused=()=>page.evaluate(()=>({inside:document.querySelector('[data-na-lightbox]')?.contains(document.activeElement),active:document.activeElement?.outerHTML.slice(0,160)}));
    await page.evaluate(()=>document.querySelector<HTMLElement>('[data-na-gallery-item]')?.focus());expect(await focused()).toMatchObject({inside:true});
    // Both forward and backward traversal must stay inside the full-screen modal.
    for(let i=0;i<5;i++){await page.keyboard.press('Tab');expect(await focused()).toMatchObject({inside:true})}
    for(let i=0;i<5;i++){await page.keyboard.press('Shift+Tab');expect(await focused()).toMatchObject({inside:true})}
    await page.keyboard.press('ArrowRight');await expect(count).toHaveText('3 / 3');await page.keyboard.press('ArrowLeft');await expect(count).toHaveText('2 / 3');
    for(const action of [close,prev,next]){const box=await action.boundingBox();expect(box?.width).toBeGreaterThanOrEqual(44);expect(box?.height).toBeGreaterThanOrEqual(44);expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width+.5)}
    const scroll=await page.evaluate(()=>window.scrollY);await page.mouse.wheel(0,500);await page.waitForTimeout(200);expect(await page.evaluate(()=>window.scrollY)).toBe(scroll);
    await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('auto');
    // Pointer close & backdrop: return exactly to the activating control every time.
    await trigger.click();await expect(dialog).toBeVisible();await close.click();await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();
    await trigger.click();await expect(dialog).toBeVisible();await page.mouse.click(5,5);await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();
  })
}

test.describe('touchscreen',()=>{
  test.use({hasTouch:true,viewport:{width:390,height:740}});
  test('Naadu modal can navigate and close via touch without exposing background',async({page})=>{
    await page.emulateMedia({reducedMotion:'reduce'});await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'||u.pathname.startsWith('/audio/')?route.abort():route.continue()});
    await page.goto('/invitations/naadu/');const trigger=page.locator('[data-na-gallery-item]').nth(1),dialog=page.locator('[data-na-lightbox]'),count=page.locator('[data-na-lb-count]');await trigger.scrollIntoViewIfNeeded();await trigger.tap();await expect(dialog).toBeVisible();await expect(count).toHaveText('2 / 3');await page.locator('[data-na-lb-next]').tap();await expect(count).toHaveText('3 / 3');await page.locator('[data-na-lb-prev]').tap();await expect(count).toHaveText('2 / 3');await page.locator('[data-na-lb-close]').tap();await expect(dialog).toBeHidden();await expect(trigger).toBeFocused();expect(await page.evaluate(()=>document.documentElement.style.overflow)).toBe('');
  });
});
