import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';

// Actual compiled apex-primary public UI only. The exact absolute published
// CTA destination is fulfilled entirely from a disposable local fixture by
// an intercept registered before navigation. No request reaches the website.
const origin='https://shubhavele.life', draftUrl=origin+'/app/?template=naadu';
const key='shubhavele:guest:naadu:v1';
const title='Fictional sample family celebration', venue='Fictional sample courtyard';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST,'Exact current local apex-primary compiled artifact required');
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST);
const blob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
for(const width of [320,390])test('Public Naadu trial links preserve the fictional on-device draft at native32 '+width,{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 // Verifier supplies exact emitted hashes from its immutable source-pinned build.
 const pins=JSON.parse(process.env.CUSTOMER_PUBLIC_TRIAL_PINS||'null');
 assert.deepEqual(Object.keys(pins??{}).sort(),['app/index.html','app/studio.js','index.html']);
 for(const [path,hash] of Object.entries(pins)){assert.match(hash,/^[a-f0-9]{40}$/);assert.equal(blob(await readFile(resolve(dist,path))),hash);}
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 let ctx;
 t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage(),reads=[],navigations=[],unexpected=[],writes=[],outside=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(req.url());return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/api/')){
   reads.push(p+u.search);
   if(!u.search&&p==='/api/auth/capabilities')return json({password:true,google:true});
   if(!u.search&&p==='/api/templates')return json({templates:[{id:'naadu',name:'Naadu',category:'wedding'}],invitationCreateIntentVersion:1,checkoutEnabled:false,sharedPreviewsEnabled:false,paymentCheckEnabled:false});
   if(!u.search&&p==='/api/auth/get-session')return json({user:null,session:null});
   unexpected.push('GET '+p+u.search);return route.abort();
  }
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music|media)\//.test(p))return route.abort();
  if(req.isNavigationRequest()&&(p==='/'&&!u.search||p==='/app/'&&u.search==='?template=naadu'))navigations.push(p+u.search);
  if(!(p==='/'&&!u.search||p==='/app/'&&u.search==='?template=naadu'||!u.search&&(/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)))){unexpected.push('static '+p+u.search);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f===dist||f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f,contentType:mime[extname(f)]});}
  catch{unexpected.push('missing '+p);return route.abort();}
 });
 const geometry=()=>page.evaluate(()=>({root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}));
 const headings=[];
 await page.goto('about:blank');assert.equal((await geometry()).root,32);
 await page.goto(origin+'/');
 await expect(page.getByRole('heading',{name:'Every celebration starts with an invitation.',exact:true})).toBeVisible();
 const hero=page.getByRole('link',{name:'Try Naadu editor',exact:true});await expect(hero).toHaveAttribute('href',draftUrl);
 await hero.focus();await expect(hero).toBeFocused();await hero.press('Enter');await expect(page).toHaveURL(draftUrl);
 const guest=page.locator('#guest-workspace'), status=page.locator('#guest-save-status'), titleInput=page.locator('#guest-title'), venueInput=guest.locator('#guest-fields').getByLabel('Venue',{exact:true});
 await expect(guest).toBeVisible();await expect(guest).toHaveAttribute('data-session-state','signed-out');
 await expect(page.getByRole('heading',{name:'Create your invitation',exact:true})).toBeVisible();
 await expect(page.locator('#guest-sign-in')).toBeVisible();await expect(page.locator('#editor')).toBeHidden();
 await titleInput.fill(title);await venueInput.fill(venue);
 await page.waitForFunction(({key,title,venue})=>{const d=JSON.parse(localStorage.getItem(key)||'null')?.draft;return d?.title===title&&d?.venue===venue;},{key,title,venue});
 await expect(status).toHaveText('Saved on this device');
 const snapshot=await page.evaluate(k=>localStorage.getItem(k),key);assert.ok(snapshot);
 const local=JSON.parse(snapshot);assert.equal(local.draft.title,title);assert.equal(local.draft.venue,venue);
 const editGeometry=await geometry();
 const open=page.locator('#guest-open-preview');await open.focus();await open.press('Enter');
 const previewHeading=page.locator('#guest-preview-heading'), preview=page.locator('#guest-preview');
 await expect(previewHeading).toBeVisible();await expect(previewHeading).toBeFocused();await expect(preview).toBeVisible();
 await expect(page.frameLocator('#guest-preview').locator('body')).toContainText(title);
 await expect(page.frameLocator('#guest-preview').locator('body')).toContainText(venue);
 headings.push(await previewHeading.evaluate(e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:innerHeight,focused:e===document.activeElement};}));
 await page.keyboard.press('Tab');const back=page.locator('#guest-back-to-edit');await expect(back).toBeFocused();await page.keyboard.press('Enter');await expect(titleInput).toBeFocused();
 await expect(titleInput).toHaveValue(title);await expect(venueInput).toHaveValue(venue);
 const logo=page.locator('a.studio-wordmark');await expect(logo).toHaveAttribute('href','/');await logo.focus();await logo.press('Enter');await expect(page).toHaveURL(origin+'/');
 const customize=page.getByRole('link',{name:'Customize Naadu',exact:true});await expect(customize).toHaveAttribute('href',draftUrl);await customize.focus();await expect(customize).toBeFocused();await customize.press('Enter');await expect(page).toHaveURL(draftUrl);
 await expect(guest).toBeVisible();await expect(guest).toHaveAttribute('data-session-state','signed-out');
 await expect(titleInput).toHaveValue(title);await expect(venueInput).toHaveValue(venue);await expect(status).toHaveText('Saved on this device');
 const restored=await page.evaluate(k=>localStorage.getItem(k),key);assert.equal(restored,snapshot);
 const returnGeometry=await geometry();
 t.diagnostic('PUBLIC_NAADU_TRIAL '+JSON.stringify({width,editGeometry,returnGeometry,headings,navigations,reads,recordUnchanged:restored===snapshot,writes:writes.length,unexpected:unexpected.length,outside:outside.length,errors:errors.length}));
 assert.deepEqual(navigations,['/','/app/?template=naadu','/','/app/?template=naadu']);
 const startup=['/api/auth/capabilities','/api/templates','/api/auth/get-session'];
 assert.deepEqual(reads,[...startup,...startup]);assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 for(const g of [editGeometry,returnGeometry]){assert.equal(g.root,32);assert.equal(g.viewport,width);assert.equal(g.documentWidth,width);}
 assert.ok(headings.every(h=>h.focused&&h.top>=-1&&h.bottom<=h.height+1),'Actual preview heading is in the visible viewport');
});
