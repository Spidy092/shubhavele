import assert from 'node:assert/strict';
import {test,expect} from '@playwright/test';
import {stat,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';

// Existing actual compiled ordinary dashboard. Synthetic own read DTOs only;
// no actual session/auth/backend, data, creation or editor mutation.
assert.ok(process.env.CUSTOMER_NATIVE_DIST,'Use exact compiled current fixture');
const origin='http://127.0.0.1:4322',dist=resolve(process.env.CUSTOMER_NATIVE_DIST);
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const owner={id:'fictional-chooser-required-owner',email:'chooser-required@example.invalid',emailVerified:true};
const records=[{id:'a1111111-1111-4111-8111-111111111111',version:3,draft:{templateId:'classic-ivory',title:'Fictional family celebration',sections:[]}}];
const catalogue=[];
const before=JSON.stringify(records);
for(const width of [320,390])test('Ordinary ready-empty catalogue gives an honest next step without changing saved drafts at native default32 '+width,async ()=>{
 test.setTimeout(60000);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'00ffdc73847baad5b1334bbd7af289aecc6e7097');
 assert.equal(blobHash(await readFile(resolve(dist,'app/index.html'))),'48b5c2d7aec97ef0136a5abec9b65c6cca6cac0c');
 assert.equal(blobHash(await readFile(resolve(dist,'app/customer-registration-drafts.js'))),'d30a6251ed08478a76ea4a6c7e4f01b09dee4361');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 let ctx;const outside=[],writes=[],unexpected=[],errors=[],reads=[];
 try {
 ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/api/')){reads.push(p+u.search);if(u.search){unexpected.push('GET '+p+u.search);return route.abort();}}
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:catalogue,checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{unexpected.push('missing '+p);return route.abort();}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/');
 const rows=page.locator('#invite-list button[data-id]'),workspace=page.locator('#workspace'),chooser=page.locator('#templates'),native=page.locator('#template-select'),create=page.locator('#create-submit'),editor=page.locator('#editor');
 const newInvitation=page.getByRole('link',{name:'New invitation',exact:true}),back=page.getByRole('link',{name:'Back to saved drafts',exact:true}),savedHeading=page.locator('#invite-list-title'),chooserHeading=page.locator('#template-title'),note=page.locator('#create-intent-feedback'),retry=page.locator('#catalogue-retry'),shelf=page.locator('#customer-designs');
 const preserved=async()=>{await expect(rows).toHaveCount(1);assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.id)),records.map(r=>r.id));await expect(rows.first()).toHaveAccessibleName(records[0].draft.title);await expect(editor).toBeHidden();assert.equal(JSON.stringify(records),before);assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('shv:invitation-create-intent:v1:'))),false);};
 await expect(workspace).toBeVisible();await preserved();
 await newInvitation.focus();await expect(newInvitation).toBeFocused();await page.keyboard.press('Enter');await expect(page).toHaveURL(origin+'/app/#template-title');await expect(chooserHeading).toBeFocused();await expect(chooser).toBeVisible();
 await expect(native).toBeVisible();await expect(native).toHaveAccessibleName('Selected design');await expect(native).toHaveValue('');
 await expect(native.locator('option')).toHaveCount(1);await expect(native.locator('option')).toHaveText('No designs available');
 await expect(create).toBeDisabled();await expect(retry).toBeHidden();await expect(shelf).toBeHidden();await expect(back).toBeVisible();
 // Record exact current empty presentation before returning; standalone note
 // absence or selector enablement alone is not a product failure.
 const state=await page.evaluate(()=>{const el=document.querySelector('#template-select'),n=document.getElementById('create-intent-feedback'),b=document.getElementById('create-submit');const r=el.getBoundingClientRect();return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,selector:{disabled:el.disabled,value:el.value,options:[...el.options].map(o=>({text:o.text,value:o.value})),left:r.left,right:r.right},status:{text:n.textContent,visible:n.getClientRects().length>0},create:{text:b.textContent,disabled:b.disabled}};});
 console.log('READY_EMPTY_CATALOGUE '+JSON.stringify({width,state,reads,writes:writes.length}));
 assert.equal(state.root,32);assert.equal(state.viewport,width);assert.ok(state.documentWidth<=width+1&&state.selector.left>=-1&&state.selector.right<=width+1);
 // Follow actual reciprocal link via keyboard without opening or writing a draft.
 await expect(chooserHeading).toBeFocused();await page.keyboard.press('Tab');
 if(await native.isEnabled()){await expect(native).toBeFocused();await page.keyboard.press('Tab');}
 await expect(back).toBeFocused();await page.keyboard.press('Enter');await expect(page).toHaveURL(origin+'/app/#invite-list-title');await expect(savedHeading).toBeFocused();await preserved();
 const final=await savedHeading.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:innerHeight};});assert.ok(final.top>=-1&&final.bottom<=final.viewport+1);
 for(const p of ['/api/auth/capabilities','/api/templates','/api/auth/get-session','/api/invitations'])assert.equal(reads.filter(x=>x===p).length,1);
 console.log('READY_EMPTY_RETURN '+JSON.stringify({width,final,reads,writes:writes.length,recordUnchanged:JSON.stringify(records)===before}));
 } finally {try{if(ctx)await ctx.close();}finally{await browser.close();assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);}}
});
