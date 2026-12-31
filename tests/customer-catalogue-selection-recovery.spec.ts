import {expect,test} from '@playwright/test';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
// Existing compiled ordinary Customer entry; current actual design IDs and
// fictional intercepted owner/capability reads, no backend or Create submission.
const origin='http://127.0.0.1:4322';
const ownerA={id:'fixture-catalogue-owner-a',email:'catalogue-a@example.invalid',emailVerified:true};
const ownerB={id:'fixture-catalogue-owner-b',email:'catalogue-b@example.invalid',emailVerified:true};
const chosen={id:'classic-ivory',name:'Classic Ivory',category:'wedding'};
const other={id:'woodland-birthday',name:'Woodland Birthday',category:'birthday'};
const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata',viewport:{width:390,height:844},
 browserName:'chromium',channel:'chromium',launchOptions:{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']}});

for(const outcome of ['still-available','retired','different-owner'] as const){
 test('catalogue retry restores only a still-available selection from the same owner: '+outcome,async({page})=>{
  test.setTimeout(30000);expect(process.env.LOCAL_CHROMIUM).toBeTruthy();
  const dist=resolve(process.env.CATALOGUE_SELECTION_DIST||'dist');
  const files=new Set((await readdir(dist,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>resolve(e.parentPath,e.name)));
  let owner=ownerA,catalogueReads=0;const listOwners:string[]=[],unexpected:string[]=[],errors:string[]=[];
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
    if(catalogueReads===1)return route.fulfill({json:{templates:[chosen,other],checkoutEnabled:false,sharedPreviewsEnabled:false}});
    if(catalogueReads===2||(outcome==='different-owner'&&catalogueReads===3))return route.fulfill({status:503,json:{error:'fixture_unavailable'}});
    if(catalogueReads===(outcome==='different-owner'?4:3))return route.fulfill({json:{templates:outcome==='retired'?[other]:[chosen,other],invitationCreateIntentVersion:1,checkoutEnabled:false,sharedPreviewsEnabled:false}});
    unexpected.push('extra catalogue read');return route.fulfill({status:404,json:{}});
   }
   const f=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
   if(!files.has(f)||!mime[extname(f)]||!/^\/(app|_astro)\//.test(p)){unexpected.push('unexpected static/API '+p);return route.abort();}
   return route.fulfill({contentType:mime[extname(f)],body:await readFile(f)});
  });
  await page.goto(origin+'/app/');await expect(page.locator('#workspace')).toBeVisible();
  const select=page.locator('#template-select'),create=page.locator('#create-submit'),retry=page.locator('#catalogue-retry'),note=page.locator('#create-intent-feedback'),shelf=page.locator('#customer-designs');
  const selectedTile=shelf.locator('button[value="classic-ivory"]'),otherTile=shelf.locator('button[value="woodland-birthday"]');
  await expect(note).toContainText('Draft creation can’t be confirmed by this service.');await expect(retry).toBeVisible();await expect(create).toBeDisabled();
  await expect(select).toBeEnabled();await expect(select).toHaveValue('');
  await expect(select.locator('optgroup[label="Wedding"] option[value="classic-ivory"]')).toHaveText(chosen.name);
  await expect(select.locator('optgroup[label="Birthday"] option[value="woodland-birthday"]')).toHaveText(other.name);
  await expect(selectedTile).toHaveAccessibleName(chosen.name);await selectedTile.press('Enter');
  await expect(select).toHaveValue(chosen.id);await expect(selectedTile).toHaveAttribute('aria-pressed','true');await expect(otherTile).toHaveAttribute('aria-pressed','false');
  await expect(create).toBeDisabled();expect(catalogueReads).toBe(1);
  await retry.press('Enter');await expect(note).toContainText('Could not load designs.');await expect(retry).toBeEnabled();await expect(retry).toBeFocused();
  await expect(select).toBeDisabled();await expect(select).toHaveValue('');await expect(shelf).toBeHidden();await expect(create).toBeDisabled();expect(catalogueReads).toBe(2);
  if(outcome==='different-owner'){
   // Existing ordinary dashboard recheck, matching the prior fictional #341
   // focus-triggered account transition. No login, logout or mutation request.
   owner=ownerB;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(page.locator('#account-email')).toHaveText(ownerB.email);await expect(page.locator('#workspace')).toBeVisible();
   await expect(page.locator('#customer-scope-check')).toBeHidden();await expect.poll(()=>listOwners.includes(ownerB.id)).toBe(true);
   // The ordinary owner recheck automatically reads a fresh catalogue. Keep it unavailable until deliberate Retry.
   expect(catalogueReads).toBe(3);await expect(note).toContainText('Could not load designs.');
   await expect(select).toBeDisabled();await expect(select).toHaveValue('');await expect(create).toBeDisabled();await expect(retry).toBeVisible();
  }
  await retry.press('Enter');await expect(retry).toBeHidden();await expect(select).toBeEnabled();await expect(select).toBeFocused();await expect(create).toBeEnabled();
  await expect(otherTile).toBeVisible();await expect(otherTile).toHaveAttribute('aria-pressed','false');
  if(outcome==='retired'){await expect(selectedTile).toHaveCount(0);await expect(select.locator('option[value="classic-ivory"]')).toHaveCount(0);}
  else await expect(selectedTile).toBeVisible();
  await expect(page.locator('#invite-list button')).toHaveCount(0);await expect(page.locator('#editor')).toBeHidden();
  expect(catalogueReads).toBe(outcome==='different-owner'?4:3);expect([...new Set(listOwners)]).toEqual(outcome==='different-owner'?[ownerA.id,ownerB.id]:[ownerA.id]);
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('shv:invitation-create-intent:v1:')))).toEqual([]);
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
  const observed={value:await select.inputValue(),chosenPressed:await selectedTile.count()?await selectedTile.getAttribute('aria-pressed'):null,otherPressed:await otherTile.getAttribute('aria-pressed'),catalogueReads,listOwners,unexpected,errors};
  console.log('CATALOGUE_SELECTION_RECOVERY '+JSON.stringify({outcome,...observed}));
  expect(observed.value).toBe(outcome==='still-available'?chosen.id:'');
  expect(observed.chosenPressed).toBe(outcome==='still-available'?'true':outcome==='retired'?null:'false');
 });
}
