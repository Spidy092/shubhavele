import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {renderAdminEntry} from '../workers/application/admin-entry.mjs';

// Standalone exact presentation renderer. No product Worker, identity, auth,
// MFA, real account or API. Each browser document and logo are intercepted.
const origin='http://127.0.0.1:48911';
const path='/admin/';
const logo=await readFile(new URL('../public/brand/brand-symbol.webp',import.meta.url));
const widths=[320,360,390,768,1440];

test('signed-out Admin entry emphasizes its existing action without changing its document contract',{timeout:120000},async t=>{
 const response=renderAdminEntry('sign-in');
 assert.equal(response.status,401);
 assert.deepEqual(Object.fromEntries(response.headers),{
  'cache-control':'private, no-store, max-age=0',
  'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'content-type':'text/html; charset=utf-8','referrer-policy':'no-referrer','vary':'Accept',
  'x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow, noarchive',
 });
 const head=renderAdminEntry('sign-in',{head:true});assert.equal(head.status,401);assert.equal(await head.text(),'');
 assert.deepEqual([...head.headers],[...response.headers]);
 const html=await response.text();assert.doesNotMatch(html,/<(?:script|form)\b/i);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the existing local Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 t.after(()=>context.close());
 const unexpected=[];
 await context.route('**/*',async route=>{
  const url=route.request().url();
  if(url===origin+path)return route.fulfill({status:401,headers:Object.fromEntries(response.headers),body:html});
  if(url===origin+'/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:logo});
  unexpected.push(url);return route.abort();
 });
 const page=await context.newPage();
 const capture=process.env.ADMIN_ENTRY_CAPTURE_DIR;
 if(capture)await mkdir(capture,{recursive:true});
 const observed=[];
 for(const width of widths){
  for(const scale of [100,200]){
   const height=width>=768?900:844;
   await page.setViewportSize({width,height});
   const res=await page.goto(origin+path);assert.equal(res.status(),401);
   if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
   const title=page.getByRole('heading',{name:'Welcome to Super Admin.',exact:true});
   const action=page.locator('.primary');await title.waitFor();
   assert.equal(await page.locator('.tag').textContent(),'Sign-in required');
   assert.equal(await action.getAttribute('href'),'/app/?entry=admin');
   assert.equal(await page.locator('.secondary').getAttribute('href'),'/');
   assert.equal(await page.locator('.mast-link').getAttribute('href'),'/app/');
   assert.ok(await page.locator('.brand img').evaluate(e=>e.complete&&e.naturalWidth>0));
   const geometry=await action.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,scroll:document.documentElement.scrollWidth,viewport:innerWidth}});
   observed.push({width,scale,...geometry});
   if(capture)await page.screenshot({path:resolve(capture,`admin-${width}-${scale}.png`),fullPage:true});
  }
 }
 // Real sequential keyboard navigation on a fresh document (no forced focus).
 await page.setViewportSize({width:320,height:844});await page.goto(origin+path);
 const focus=[];
 for(let i=0;i<5;i++){await page.keyboard.press('Tab');focus.push(await page.evaluate(()=>({href:document.activeElement?.getAttribute('href'),outline:getComputedStyle(document.activeElement).outlineStyle})));}
 assert.deepEqual(focus.map(x=>x.href),['#entry-main','/','/app/','/app/?entry=admin','/']);
 assert.ok(focus.every(x=>x.outline!=='none'));
 assert.deepEqual(unexpected,[]);
 // Capture all baseline widths before the distinguishing assertions.
 assert.equal(await page.locator('.rail').count(),0,'signed-out page should not render a large explanatory rail');
 assert.equal(await page.locator('.primary').textContent(),'Sign in');
 assert.match(await page.locator('.hint').textContent(),/authoriz|permission/i);
 assert.match(await page.locator('.hint').textContent(),/authenticator/i);
 for(const r of observed){
  const label=`${r.width}px at ${r.scale}% text`;
  assert.ok(r.scroll<=r.viewport+1,`no page overflow: ${label}`);
  assert.ok(r.left>=0&&r.right<=r.viewport+1&&r.width>=44&&r.height>=44,`visible 44px action: ${label}`);
  assert.ok(r.top>=0&&r.bottom<=(r.width>=768?900:844),`primary in first viewport: ${label}`);
 }
});
