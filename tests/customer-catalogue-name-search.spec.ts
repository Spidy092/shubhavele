import {expect,test,type Page} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
// Actual ordinary compiled chooser, three exact existing registry label/ID
// fixtures. Presentation only: no Create, login/logout or real application API.
const origin='http://127.0.0.1:4322';
const ownerA={id:'catalogue-search-fixture-a',email:'search-a@example.invalid',emailVerified:true};
const ownerB={id:'catalogue-search-fixture-b',email:'search-b@example.invalid',emailVerified:true};
const templates=[{id:'classic-ivory',name:'Classic Ivory',category:'wedding'},{id:'mysuru-royal',name:'Mysuru Royal',category:'wedding'},{id:'woodland-birthday',name:'Woodland Birthday',category:'birthday'}];
const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata',browserName:'chromium',channel:'chromium',
 launchOptions:{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']}});
async function fixture(page:Page,recovery=false){
 const dist=resolve(process.env.CATALOGUE_SEARCH_DIST||'dist');
 const files=new Set((await readdir(dist,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>resolve(e.parentPath,e.name)));
 let owner=ownerA,catalogueReads=0;
 const listOwners:string[]=[],unexpected:string[]=[],errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin||m!=='GET'){unexpected.push(m+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return route.fulfill({json:{password:true,google:false}});
  if(p==='/api/auth/get-session')return route.fulfill({json:{user:owner}});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return route.fulfill({status:404,json:{}});
  if(p==='/api/invitations'){listOwners.push(owner.id);return route.fulfill({json:{ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null}});}
  if(p==='/api/templates'){
   catalogueReads++;
   if(recovery&&catalogueReads===2)return route.fulfill({status:503,json:{error:'fixture_unavailable'}});
   if(catalogueReads>(recovery?4:1)){unexpected.push('extra catalogue read');return route.fulfill({status:404,json:{}});}
   return route.fulfill({json:{templates,...(!recovery||catalogueReads>=3?{invitationCreateIntentVersion:1}:{}),checkoutEnabled:false,sharedPreviewsEnabled:false}});
  }
  const f=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
  if(!files.has(f)||!mime[extname(f)]||!/^\/(app|_astro)\//.test(p)){unexpected.push('unexpected static/API '+p);return route.abort();}
  return route.fulfill({contentType:mime[extname(f)],body:await readFile(f)});
 });
 await page.goto(origin+'/app/');await expect(page.locator('#workspace')).toBeVisible();
 const shelf=page.locator('#customer-designs'),search=shelf.getByRole('searchbox',{name:'Search designs by name',exact:true});
 const clear=shelf.getByRole('button',{name:'Clear search',exact:true}),status=shelf.getByRole('status'),select=page.locator('#template-select'),create=page.locator('#create-submit');
 const tiles=shelf.locator('.customer-options button:visible'),tile=(id:string)=>shelf.locator('.customer-options button[value="'+id+'"]');
 const filter=(name:string)=>shelf.locator('.design-filters').getByRole('button',{name,exact:true});
 await expect(search).toBeVisible();await expect(search).toHaveAttribute('aria-controls',await shelf.locator('.customer-options').getAttribute('id')||'__missing__');
 await expect(status).toHaveText('3 designs shown');await expect(tiles).toHaveCount(3);await expect(clear).toBeHidden();
 return {shelf,search,clear,status,select,create,tiles,tile,filter,counts:()=>({catalogueReads,listOwners:[...new Set(listOwners)]}),unexpected,errors,
  switchOwner:async()=>{owner=ownerB;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#account-email')).toHaveText(ownerB.email);await expect(page.locator('#customer-scope-check')).toBeHidden();await expect.poll(()=>listOwners.includes(ownerB.id)).toBe(true);}};
}
async function noWrites(page:Page,f:Awaited<ReturnType<typeof fixture>>){
 await expect(page.locator('#invite-list button')).toHaveCount(0);await expect(page.locator('#editor')).toBeHidden();
 expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('shv:invitation-create-intent:v1:')))).toEqual([]);
 expect(f.unexpected).toEqual([]);expect(f.errors).toEqual([]);
}
async function mobileGeometry(page:Page,width:number){
 const observed=await page.evaluate(()=>{
  const targets=[...document.querySelectorAll<HTMLElement>('#customer-design-search,#customer-designs .studio-form label,#customer-designs .studio-form button,#customer-designs [role="status"],#customer-designs .design-filters button,#customer-designs .customer-options button')].filter(e=>e.getClientRects().length>0);
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),document:document.documentElement.scrollWidth,
   controls:targets.map(e=>({tag:e.tagName,text:e.tagName==='INPUT'?'Search designs by name':e.textContent?.trim(),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width,scroll:e.scrollWidth,client:e.clientWidth}))};
 });
 console.log('CATALOGUE_SEARCH_GEOMETRY '+JSON.stringify({width,...observed}));
 expect(observed.root).toBe(32);expect(observed.document).toBeLessThanOrEqual(width);expect(observed.controls.length).toBeGreaterThan(4);
 for(const e of observed.controls){expect(e.left).toBeGreaterThanOrEqual(0);expect(e.right).toBeLessThanOrEqual(width+1);if(['BUTTON','INPUT'].includes(e.tag)){expect(e.height).toBeGreaterThanOrEqual(44);expect(e.width).toBeGreaterThanOrEqual(44);}if(e.tag!=='INPUT')expect(e.scroll).toBeLessThanOrEqual(e.client+1);}
}
for(const width of [320,390])test('search by offered name combines occasion, clears empty results and preserves selected design at native32 '+width,async({page})=>{
 test.setTimeout(30000);expect(process.env.LOCAL_CHROMIUM).toBeTruthy();await page.setViewportSize({width,height:844});
 expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(32);
 const f=await fixture(page);await expect(f.create).toBeEnabled();await expect(f.select).toHaveValue('');
 const classic=f.tile('classic-ivory'),woodland=f.tile('woodland-birthday');
 await classic.press('Enter');await expect(f.select).toHaveValue('classic-ivory');await expect(classic).toHaveAttribute('aria-pressed','true');
 await f.search.fill('WOODLAND');await expect(f.status).toHaveText('1 design shown');await expect(f.tiles).toHaveCount(1);await expect(woodland).toBeVisible();await expect(classic).toBeHidden();
 await expect(f.select).toHaveValue('classic-ivory');await expect(classic).toHaveAttribute('aria-pressed','true');await expect(f.create).toBeEnabled();
 await f.filter('Birthday').press('Enter');await expect(f.filter('Birthday')).toHaveAttribute('aria-pressed','true');await expect(f.status).toHaveText('1 design shown');
 await f.search.fill('classic');await expect(f.status).toHaveText('No designs match this search. Clear the search to see available designs.');await expect(f.tiles).toHaveCount(0);await expect(f.clear).toBeVisible();
 await mobileGeometry(page,width);
 await f.search.press('Tab');await expect(f.clear).toBeFocused();await f.clear.press('Enter');await expect(f.search).toBeFocused();await expect(f.search).toHaveValue('');await expect(f.clear).toBeHidden();
 await expect(f.filter('Birthday')).toHaveAttribute('aria-pressed','true');await expect(f.status).toHaveText('1 design shown');await expect(woodland).toBeVisible();await expect(f.select).toHaveValue('classic-ivory');
 // The blocked art fallback is not a searchable design name.
 await f.filter('All').press('Enter');await f.search.fill('Artwork unavailable');await expect(f.tiles).toHaveCount(0);await expect(f.clear).toBeVisible();
 await f.clear.press('Enter');await expect(f.status).toHaveText('3 designs shown');await expect(f.tiles).toHaveCount(3);
 await f.filter('Birthday').press('Enter');await f.search.fill('woodland');await expect(f.tiles).toHaveCount(1);
 // Explicit existing native picker change outside filtered view must reveal its
 // real chosen tile, preserving existing All-reset behavior, not change it back.
 await f.select.selectOption('mysuru-royal');await expect(f.select).toHaveValue('mysuru-royal');await expect(f.tile('mysuru-royal')).toBeVisible();await expect(f.tile('mysuru-royal')).toHaveAttribute('aria-pressed','true');
 await expect(classic).toHaveAttribute('aria-pressed','false');await expect(f.filter('All')).toHaveAttribute('aria-pressed','true');await expect(f.search).toHaveValue('');await expect(f.status).toHaveText('3 designs shown');await expect(f.create).toBeEnabled();
 await mobileGeometry(page,width);expect(f.counts()).toEqual({catalogueReads:1,listOwners:[ownerA.id]});await noWrites(page,f);
});
test('search query is transient through existing catalogue teardown and fictional owner recheck',async({page})=>{
 test.setTimeout(30000);await page.setViewportSize({width:390,height:844});const f=await fixture(page,true);
 const retry=page.locator('#catalogue-retry'),note=page.locator('#create-intent-feedback');await expect(f.create).toBeDisabled();await expect(retry).toBeVisible();
 await f.search.fill('woodland');await expect(f.tiles).toHaveCount(1);await expect(f.select).toHaveValue('');
 await retry.press('Enter');await expect(note).toContainText('Could not load designs.');await expect(f.shelf).toBeHidden();await expect(page.locator('#customer-design-search')).toHaveValue('');await expect(f.create).toBeDisabled();await expect(retry).toBeFocused();
 await retry.press('Enter');await expect(f.search).toBeVisible();await expect(f.search).toHaveValue('');await expect(f.status).toHaveText('3 designs shown');await expect(f.select).toBeFocused();await expect(f.create).toBeEnabled();
 await f.search.fill('classic');await expect(f.tiles).toHaveCount(1);
 expect(f.counts()).toEqual({catalogueReads:3,listOwners:[ownerA.id]});await f.switchOwner();
 await expect(f.search).toHaveValue('');await expect(f.status).toHaveText('3 designs shown');await expect(f.tiles).toHaveCount(3);await expect(f.clear).toBeHidden();
 await expect(f.select).toHaveValue('');await expect(f.create).toBeEnabled();
 expect(f.counts()).toEqual({catalogueReads:4,listOwners:[ownerA.id,ownerB.id]});await noWrites(page,f);
});
