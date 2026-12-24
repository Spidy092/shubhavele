import {expect,test,type Page} from '@playwright/test';
const routeSilent=async(page:Page)=>page.route('**/*',r=>{const u=new URL(r.request().url());return u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'||u.pathname.startsWith('/audio/')?r.abort():r.continue()});
for(const [width,height,motion] of [[320,568,'reduce'],[360,640,'no-preference'],[390,844,'no-preference'],[768,900,'reduce'],[1440,900,'no-preference']] as const){
 test('Kankotri opens or skips immediately on '+width+' × '+height,async({page})=>{
  await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:motion});await routeSilent(page);await page.goto('/invitations/kankotri/');const open=page.locator('[data-kan-open]'),skip=page.locator('[data-kan-skip]'),cover=page.locator('[data-kan-cover]'),letter=page.locator('#kan-letter'),title=page.locator('#kan-title');
  await expect(cover).toBeVisible();await expect(letter).toHaveJSProperty('inert',true);await page.evaluate(()=>document.fonts.ready);
  const geometry=await page.evaluate(()=>{const r=(q:string)=>{const a=document.querySelector(q)!.getBoundingClientRect();return {x:a.x,y:a.y,width:a.width,height:a.height,bottom:a.bottom}};return {screen:{width:innerWidth,height:innerHeight},open:r('[data-kan-open]'),skip:r('[data-kan-skip]'),postcard:r('.kan-postcard'),envelope:r('[data-kan-cover]'),scrollWidth:document.documentElement.scrollWidth};});console.log(JSON.stringify(geometry));if(width<=760)expect(geometry.envelope.y).toBeLessThan(geometry.postcard.y);
  await expect(open).toBeInViewport({ratio:1});await expect(skip).toBeInViewport({ratio:1});
  expect(geometry.open.height).toBeGreaterThanOrEqual(44);expect(geometry.skip.height).toBeGreaterThanOrEqual(44);expect(geometry.scrollWidth).toBe(width);
  await page.waitForTimeout(1000);await expect(cover).toBeVisible();
  await open.focus();await page.keyboard.press('Enter');await expect(title).toBeFocused();await expect(cover).toBeHidden();await expect(letter).toHaveJSProperty('inert',false);await expect(title).toBeInViewport();await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Read the programme'})).toBeFocused();
  await page.reload();await expect(skip).toBeVisible();await skip.focus();await page.keyboard.press('Enter');await expect(page.locator('#kan-programme-title')).toBeFocused();await expect(page.locator('#kan-programme-title')).toBeInViewport();await expect(page).toHaveURL(/#details$/);
 });
}
test('Kankotri without script keeps the printed letter and programme usable',async({browser,baseURL})=>{
 const ctx=await browser.newContext({viewport:{width:320,height:568},javaScriptEnabled:false});const page=await ctx.newPage();try{await routeSilent(page);await page.goto(new URL('/invitations/kankotri/',baseURL!).href);await expect(page.locator('#kan-title')).toBeVisible();await expect(page.locator('[data-kan-cover]')).toBeHidden();const link=page.getByRole('link',{name:'Read the programme'});await link.scrollIntoViewIfNeeded();await link.focus();await page.keyboard.press('Enter');await expect(page).toHaveURL(/#details$/);await expect(page.locator('#kan-programme-title')).toBeInViewport();}finally{await ctx.close()}
});
test('Kankotri touch opening remains reachable and skips directly to the programme',async({browser,baseURL,browserName})=>{
 test.skip(browserName==='firefox','Playwright Firefox does not support mobile emulation');
 const ctx=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:'reduce'});const page=await ctx.newPage();try{
  await routeSilent(page);await page.goto(new URL('/invitations/kankotri/',baseURL!).href);const open=page.locator('[data-kan-open]'),skip=page.locator('[data-kan-skip]'),cover=page.locator('[data-kan-cover]');
  await expect(open).toBeInViewport({ratio:1});await expect(skip).toBeInViewport({ratio:1});await open.tap();await expect(cover).toBeHidden();await expect(page.locator('#kan-title')).toBeFocused();await page.reload();await skip.tap();await expect(page.locator('#kan-programme-title')).toBeFocused();await expect(page).toHaveURL(/#details$/);
 }finally{await ctx.close()}
});
test('Kankotri existing pointer fold gesture still opens the letter',async({page})=>{
 await page.setViewportSize({width:390,height:844});await routeSilent(page);await page.goto('/invitations/kankotri/');const open=page.locator('[data-kan-open]'),cover=page.locator('[data-kan-cover]');
 const box=await open.boundingBox();expect(box).not.toBeNull();await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);await page.mouse.down();await page.mouse.move(box!.x+box!.width/2+65,box!.y+box!.height/2,{steps:6});await page.mouse.up();await expect(cover).toBeHidden();await expect(page.locator('#kan-title')).toBeFocused();
});
