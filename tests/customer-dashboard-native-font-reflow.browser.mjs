import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Current compiled ordinary Customer presentation only, fictional read receipts.
// A true browser default font preference changes rem media thresholds; no CSS override.
const origin='http://127.0.0.1:4322';
const owner={id:'dashboard-native-font-fictional',email:'dashboard-native@example.invalid',emailVerified:true};
const title='Fictional ಕುಟುಂಬ celebration — a very long saved invitation title';
const records=[
 {id:'a1111111-1111-4111-8111-111111111111',templateId:'mysuru-royal',version:2,updatedAt:1798350000000,draft:{templateId:'mysuru-royal',title,sections:[]}},
 {id:'b2222222-2222-4222-8222-222222222222',templateId:'fictional-design-no-art',version:3,updatedAt:1798350060000,draft:{templateId:'fictional-design-no-art',title,sections:[]}}
];
const catalogue=[{id:'mysuru-royal',name:'Mysuru Royal',category:'wedding'},{id:'fictional-design-no-art',name:'Fictional design without artwork',category:'other'}];
const dist=resolve(process.env.CUSTOMER_DASHBOARD_STATIC_DIST||'dist');
for(const width of [320,390])test('Ordinary saved dashboard at native default32, width '+width+', duplicate titles and missing artwork',{timeout:90_000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 t.after(()=>ctx.close());
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:catalogue,checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[a-zA-Z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/');
 const cards=records.map(row=>page.locator('#invite-list button[data-id="'+row.id+'"]'));
 const descriptors=[];
 for(let i=0;i<records.length;i++){
  const row=records[i],button=cards[i],meta=button.locator('..').locator('.studio-small');
  await expect(button).toBeVisible();await expect(button.locator('.draft-title')).toHaveText(title);
  await expect(button).toHaveAccessibleName(title);await expect(meta).toContainText('Saved draft version '+row.version);
  await expect(button).toHaveAttribute('aria-describedby',await meta.getAttribute('id'));
  const description=(await meta.innerText()).trim();await expect(button).toHaveAccessibleDescription(description);descriptors.push(description);
  await expect(meta).toContainText(catalogue[i].name);
 }
 assert.notEqual(descriptors[0],descriptors[1]);
 await cards[0].focus();await expect(cards[0]).toBeFocused();await page.keyboard.press('Tab');await expect(cards[1]).toBeFocused();
 const known=page.locator('#customer-designs button[value="mysuru-royal"]'),unknown=page.locator('#customer-designs button[value="fictional-design-no-art"]');
 await known.scrollIntoViewIfNeeded(); // Artwork failure is checked when the tile approaches the viewport.
 await expect(known.locator('.design-art-fallback')).toBeVisible();await expect(known.locator('img')).toHaveCount(0);
 await expect(unknown.locator('.design-art-fallback')).toBeVisible();await expect(unknown).toHaveAccessibleName(catalogue[1].name);
 await unknown.focus();await unknown.press('Enter');await expect(page.locator('#template-select')).toHaveValue(catalogue[1].id);
 await expect(unknown).toHaveAttribute('aria-pressed','true');await expect(page.locator('#create-submit')).toBeEnabled();
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const geo=await page.evaluate(()=>{
  const selectors='#invite-list button,#invite-list .draft-title,#invite-list .draft-action,#invite-list .studio-small,#customer-designs .customer-options button,#customer-designs .design-tile-label,#customer-designs .design-art-fallback:not([hidden]),#create-submit';
  const els=[...document.querySelectorAll(selectors)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');
  const identify=e=>({tag:e.tagName,id:e.id,className:e.className,value:e.getAttribute('value'),dataId:e.closest('[data-id]')?.getAttribute('data-id')||null,text:e.textContent?.trim().slice(0,120)});
  const bad=els.flatMap(e=>{const r=e.getBoundingClientRect();return e.scrollWidth>e.clientWidth+1||r.left< -1||r.right>innerWidth+1?[{...identify(e),left:r.left,right:r.right,width:r.width,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}]:[];});
  const small=els.filter(e=>e.matches('button:not(:disabled)')).flatMap(e=>{const r=e.getBoundingClientRect();return r.width<44||r.height<44?[{...identify(e),width:r.width,height:r.height}]:[];});
  const textNodes=[...document.querySelectorAll('#invite-list .draft-title,#invite-list .draft-action,#invite-list .studio-small,#customer-designs .design-tile-label,#customer-designs .design-art-fallback:not([hidden]),#create-submit')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');
  const clipped=textNodes.flatMap(e=>{const box=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].filter(r=>r.width&&r.height&&(r.left<box.left-1||r.right>box.right+1||r.left< -1||r.right>innerWidth+1)).map(r=>({...identify(e),left:r.left,right:r.right,boxLeft:box.left,boxRight:box.right}));});
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,document:document.documentElement.scrollWidth,count:els.length,bad,small,clipped};
 });
 assert.equal(geo.root,32);assert.equal(geo.viewport,width);assert.ok(geo.count>=12);assert.ok(geo.document<=width,JSON.stringify(geo));
 assert.deepEqual(geo.bad,[],JSON.stringify(geo.bad));assert.deepEqual(geo.small,[],JSON.stringify(geo.small));assert.deepEqual(geo.clipped,[],JSON.stringify(geo.clipped));
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({width,root:geo.root,document:geo.document,measured:geo.count,duplicateDescriptions:descriptors,keyboard:'Tab between saved drafts; Enter selects design without creation'}));
});

test('cold dashboard discards verified cards on page hide before studio mounts',async t=>{
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 const errors=[],reads=[];
 let signedIn=true,release;
 const gate=new Promise(done=>{release=done;});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin||req.method()!=='GET'){errors.push(p);return route.abort();}
  if(p==='/api/auth/capabilities')return route.fulfill({json:{password:true}});
  if(p==='/api/auth/get-session')return route.fulfill({json:signedIn?{user:owner}:{}});
  if(p==='/api/templates')return route.fulfill({json:{templates:catalogue,invitationCreateIntentVersion:1}});
  if(p==='/api/invitations'){
   reads.push([req.headers()['x-invitation-context'],req.headers()['x-invitation-list-view']]);
   return route.fulfill({json:{ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null}});
  }
  if(p==='/app/studio.js')await gate;
  if(p==='/app/')return route.fulfill({path:resolve(dist,'app/index.html')});
  if(/^\/(?:app|_astro)\/[\w.-]+\.(?:js|css|woff2?)$/.test(p))return route.fulfill({path:resolve(dist,'.'+p)});
  return route.abort();
 });
 const receipt=page.waitForResponse(origin+'/api/invitations',{timeout:10000});
 await page.goto(origin+'/app/',{waitUntil:'commit'});
 try{
  await receipt;
  signedIn=false;
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 }finally{release();}
 await expect(page.locator('#auth-form')).toBeVisible();
 await expect(page.locator('#invite-list button')).toHaveCount(0);
 assert.deepEqual(reads,[[owner.id,'cards-v1']]);
 assert.deepEqual(errors,[]);
});
