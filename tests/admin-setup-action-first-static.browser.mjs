import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {renderAdminEntry} from '../workers/application/admin-entry.mjs';

// Pure existing presentation renderer for a fictional setup-required state.
// No product Worker, real account, setup key, MFA, permission or actual route.
const origin='http://127.0.0.1:48914',path='/fixture';
const logo=await readFile(new URL('../public/brand/brand-symbol.webp',import.meta.url));
const widths=[320,360,390,768,1440];

test('setup-required Admin entry makes its existing action discoverable while retaining the private key requirement',{timeout:120000},async t=>{
 const response=renderAdminEntry('setup-required');assert.equal(response.status,403);
 assert.deepEqual(Object.fromEntries(response.headers),{
  'cache-control':'private, no-store, max-age=0',
  'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'content-type':'text/html; charset=utf-8','referrer-policy':'no-referrer','vary':'Accept',
  'x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow, noarchive',
 });
 const head=renderAdminEntry('setup-required',{head:true});assert.equal(head.status,403);assert.equal(await head.text(),'');assert.deepEqual([...head.headers],[...response.headers]);
 const html=await response.text();assert.doesNotMatch(html,/<(?:script|form)\b/i);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use existing local Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({reducedMotion:'reduce'});t.after(()=>context.close());
 const outside=[];await context.route('**/*',async route=>{
  const url=route.request().url();
  if(url===origin+path)return route.fulfill({status:403,headers:Object.fromEntries(response.headers),body:html});
  if(url===origin+'/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:logo});
  outside.push(url);return route.abort();
 });
 const page=await context.newPage();const capture=process.env.ADMIN_SETUP_CAPTURE_DIR;if(capture)await mkdir(capture,{recursive:true});const measured=[];
 const cases=widths.flatMap(width=>[100,200].map(scale=>({width,scale,fallback:false})));
 // Additional deliberate wider local fallback-font stress, not a substitute
 // for the original default-font cases or the independent system browser.
 for(const width of [320,390])cases.push({width,scale:200,fallback:true});
 for(const {width,scale,fallback} of cases){
  const height=width>=768?900:844;await page.setViewportSize({width,height});
  const res=await page.goto(origin+path,{waitUntil:'load'});assert.equal(res.status(),403);
  if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
  if(fallback)await page.addStyleTag({content:`html{font-family:'DejaVu Sans',sans-serif !important}.content h1{font-family:'DejaVu Serif',serif !important}`});
  await page.getByRole('heading',{name:'Set up your authenticator.',exact:true}).waitFor();
  const primary=page.getByRole('link',{name:'Open security setup',exact:true});
  assert.equal(await page.locator('.tag').textContent(),'Setup approval required');
  assert.equal(await primary.getAttribute('href'),'/app/operator-mfa/');
  assert.equal(await page.getByRole('link',{name:'Return to account',exact:true}).getAttribute('href'),'/app/');
  assert.equal(await page.locator('.mast-link').getAttribute('href'),'/app/');
  assert.ok(await page.locator('.brand img').evaluate(e=>e.complete&&e.naturalWidth>0));
  const measure=await primary.evaluate(e=>{const r=e.getBoundingClientRect();const p=document.querySelector('.intro').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,bodyBottom:p.bottom,scroll:document.documentElement.scrollWidth,viewport:innerWidth}});
  measured.push({viewportWidth:width,scale,fallback,viewportHeight:height,...measure});
  if(capture)await page.screenshot({path:resolve(capture,`setup-${width}-${scale}${fallback?'-fallback':''}.png`),fullPage:true});
 }
 // Sequential native focus, not navigation into setup, auth or account.
 await page.setViewportSize({width:320,height:844});await page.goto(origin+path);
 const focus=[];for(let i=0;i<5;i++){await page.keyboard.press('Tab');focus.push(await page.evaluate(()=>({href:document.activeElement?.getAttribute('href'),outline:getComputedStyle(document.activeElement).outlineStyle})));}
 assert.deepEqual(focus.map(x=>x.href),['#entry-main','/','/app/','/app/operator-mfa/','/app/']);assert.ok(focus.every(x=>x.outline!=='none'));
 assert.deepEqual(outside,[]);
 // Preserve the prerequisite and security truth; do not imply key issuance,
 // admin access or alternative setup destination. All baseline screenshots
 // are captured before distinguishing assertions.
 for(const r of measured){const label=`${r.viewportWidth}px ${r.scale}% text${r.fallback?' wider fallback':''}`;assert.ok(r.scroll<=r.viewport+1,`no page overflow ${label}`);assert.ok(r.left>=0&&r.right<=r.viewport+1&&r.width>=44&&r.height>=44,`visible action target ${label}`);assert.ok(r.top>=0&&r.bottom<=r.viewportHeight,`existing setup action in first viewport ${label}: ${JSON.stringify(r)}`);assert.ok(r.bodyBottom<=r.top+1,`private key prerequisite precedes action ${label}`);}
 assert.equal(await page.locator('.rail').count(),0,'setup-required state does not repeat the generic explanatory rail');
 assert.match(await page.locator('.intro').textContent(),/Account verified.*private one-time setup key/i);
 const hint=await page.locator('.hint').textContent();assert.match(hint,/authorized operator/i);assert.match(hint,/no admin(?:istrator)? permissions/i);assert.match(hint,/password.*setup key.*authenticator code/i);
});
