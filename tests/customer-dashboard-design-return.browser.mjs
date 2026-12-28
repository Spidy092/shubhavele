import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing actual compiled ordinary dashboard. Synthetic own read DTOs only;
// no actual session/auth/backend, data, creation or editor mutation.
const origin='http://127.0.0.1:4322',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
const owner={id:'fictional-design-return-owner',email:'design-return@example.invalid',emailVerified:true};
const records=[
 {id:'a1111111-1111-4111-8111-111111111111',version:3,draft:{templateId:'classic-ivory',title:'Fictional family celebration',sections:[]}},
 {id:'b2222222-2222-4222-8222-222222222222',version:2,draft:{templateId:'woodland-birthday',title:'Fictional birthday celebration',sections:[]}},
];
const catalogue=[{id:'classic-ivory',name:'Classic Ivory',category:'wedding'},{id:'mysuru-royal',name:'Mysuru Royal',category:'wedding'},{id:'woodland-birthday',name:'Woodland Birthday',category:'birthday'}];
const before=JSON.stringify(records);
for(const width of [320,390])test('Ordinary New invitation offers a keyboard return to saved drafts without creating at native default32 '+width,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 let ctx;
 t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/api/'))reads.push(p);
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:catalogue,checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/');
 const list=page.locator('#invite-list'),rows=list.locator('button[data-id]'),savedHeading=page.locator('#invite-list-title'),chooser=page.locator('#templates'),chooseHeading=page.locator('#template-title');
 const editor=page.locator('#editor'),search=chooser.getByRole('searchbox',{name:'Search designs by name',exact:true}),native=page.locator('#template-select'),create=page.locator('#create-submit');
 const newInvite=page.getByRole('link',{name:'New invitation',exact:true}),back=chooser.getByRole('link',{name:'Back to saved drafts',exact:true});
 await expect(page.locator('#workspace')).toBeVisible();await expect(rows).toHaveCount(2);
 const rowIds=records.map(r=>r.id),rowNames=records.map(r=>r.draft.title);
 assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.id)),rowIds);
 for(const [i,title] of rowNames.entries())await expect(rows.nth(i)).toHaveAccessibleName(title);
 await expect(editor).toBeHidden();await expect(native).toHaveValue('');await expect(create).toBeEnabled();
 await expect(newInvite).toHaveAttribute('href','#template-title');await newInvite.focus();await expect(newInvite).toBeFocused();await page.keyboard.press('Enter');
 const headingState=await chooseHeading.evaluate(e=>{const b=e.getBoundingClientRect();return {focused:e===document.activeElement,top:b.top,bottom:b.bottom,viewport:innerHeight,hash:location.hash};});
 t.diagnostic('DESIGN_RETURN_NEW '+JSON.stringify({width,...headingState}));
 assert.equal(headingState.hash,'#template-title');assert.equal(headingState.focused,true);assert.ok(headingState.top>=-1&&headingState.bottom<=headingState.viewport+1,'Choose a design heading in visible viewport');
 await page.keyboard.press('Tab');await expect(search).toBeFocused();
 await search.fill('Classic');await expect(search).toHaveValue('Classic');
 const tile=chooser.locator('.customer-options button[value="classic-ivory"]');await expect(tile).toBeVisible();await expect(tile).toHaveAccessibleName('Classic Ivory');
 await expect(chooser.locator('.customer-options button:visible')).toHaveCount(1);
 await expect(chooser.getByRole('status').filter({hasText:'1 design shown'})).toBeVisible();
 let tabSteps=0;
 while(!(await tile.evaluate(e=>e===document.activeElement))&&tabSteps<12){await page.keyboard.press('Tab');tabSteps++;}
 await expect(tile).toBeFocused();assert.ok(tabSteps>0);
 await page.keyboard.press('Enter');await expect(native).toHaveValue('classic-ivory');await expect(tile).toHaveAttribute('aria-pressed','true');await expect(create).toBeEnabled();await expect(editor).toBeHidden();
 // Reach the native selector / Create using sequential Tab, but never submit.
 await page.keyboard.press('Tab');await expect(native).toBeFocused();await page.keyboard.press('Tab');await expect(create).toBeFocused();
 // Diagnose the actual existing reciprocal affordance before assertion. On
 // the baseline it is missing; don't claim the return focus was evaluated.
 const backCount=await back.count(),backVisible=backCount===1&&await back.isVisible();
 const beforeReturn={width,tabSteps,backCount,backVisible,selection:await native.inputValue(),pressed:await tile.getAttribute('aria-pressed'),query:await search.inputValue(),rows:await rows.count(),editorVisible:await editor.isVisible(),reads:[...reads],writes:[...writes]};
 t.diagnostic('DESIGN_RETURN_BEFORE '+JSON.stringify(beforeReturn));
 if(backCount===1&&backVisible){
  await expect(back).toHaveAttribute('href','#invite-list-title');
  await page.keyboard.press('Tab');await expect(back).toBeFocused();
  await page.keyboard.press('Enter');await expect(savedHeading).toBeFocused();
  const afterHeading=await savedHeading.evaluate(e=>{const b=e.getBoundingClientRect();return {focused:e===document.activeElement,top:b.top,bottom:b.bottom,viewport:innerHeight,hash:location.hash};});
  t.diagnostic('DESIGN_RETURN_AFTER '+JSON.stringify({width,...afterHeading}));
  assert.equal(afterHeading.hash,'#invite-list-title');assert.equal(afterHeading.focused,true);assert.ok(afterHeading.top>=-1&&afterHeading.bottom<=afterHeading.viewport+1,'Saved drafts heading in visible viewport');
  await page.keyboard.press('Tab');await expect(newInvite).toBeFocused();
 }
 assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.id)),rowIds);
 for(const [i,title] of rowNames.entries())await expect(rows.nth(i)).toHaveAccessibleName(title);
 await expect(native).toHaveValue('classic-ivory');await expect(tile).toHaveAttribute('aria-pressed','true');await expect(search).toHaveValue('Classic');await expect(editor).toBeHidden();
 const geometry=await page.evaluate(()=>({root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}));
 assert.equal(geometry.root,32);assert.equal(geometry.viewport,width);assert.ok(geometry.documentWidth<=width+1);
 for(const p of ['/api/auth/capabilities','/api/templates','/api/auth/get-session','/api/invitations'])assert.equal(reads.filter(x=>x===p).length,1);
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(records),before);
 assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('shv:invitation-create-intent:v1:'))),false);
 t.diagnostic('DESIGN_RETURN_PRESERVED '+JSON.stringify({width,geometry,reads,writes:writes.length,rows:rowIds.length,recordUnchanged:JSON.stringify(records)===before,selection:await native.inputValue(),query:await search.inputValue()}));
 // Missing reciprocal action, not a claim about focus behavior on any absent link.
 assert.equal(backCount,1,'Design chooser needs one explicit return to saved drafts');
 assert.equal(backVisible,true,'The existing return action must be visible');
});
