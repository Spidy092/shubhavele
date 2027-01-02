import {matchesPreviewRelease} from './planning-studio-release.fixture.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary private planning presentation, fictional GET DTOs
// only. No identity/auth backend, policy producer, actual writes or real data.
// Native Chromium default font preference changes rem media thresholds.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-planning-multirow',email:'planning-multirow@example.invalid',emailVerified:true};
const id='a1111111-1111-4111-8111-111111111111',template='classic-ivory';
const invite={id,templateId:template,version:1,draft:{templateId:template,title:'Fictional planning invitation',sections:[]}};
const config='a'.repeat(64);
const taskLimits={entryLimit:3,labelLimit:80};
const budgetLimits={entryLimit:3,labelLimit:80,currency:'INR',minorUnitPrecision:2,amountLimitMinor:12345};
const configured=limits=>({available:true,state:'configured',configRef:config,limits});
const marker={modules:{tasks:configured(taskLimits),seating:{available:false,state:'disabled'},accommodation:{available:false,state:'incomplete'},budgets:configured(budgetLimits)}};
const taskLabel='Fictional ಕುಟುಂಬ celebration planning label with a very long description';
const budgetLabel='Fictional venue ಸಾಮಗ್ರಿ — a long but valid planning note';
const taskItems=[{id:'a2222222-2222-4222-8222-222222222222',label:taskLabel,done:false},{id:'a4444444-4444-4444-8444-444444444444',label:'Fictional second task',done:true}];
const budgetItems=[{id:'b3333333-3333-4333-8333-333333333333',label:budgetLabel,amountMinor:1234},{id:'b5555555-5555-4555-8555-555555555555',label:'Fictional second budget',amountMinor:567}];
const records={
 tasks:{...configured(taskLimits),module:'tasks',version:2,selected:true,hasSavedItems:true,withinCurrentLimits:true,items:taskItems},
 budgets:{...configured(budgetLimits),module:'budgets',version:2,selected:true,hasSavedItems:true,withinCurrentLimits:true,items:budgetItems,totalAmountMinor:1801}
};
assert.ok(process.env.CUSTOMER_NATIVE_DIST,'Exact compiled current fixture required');
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST);
const blobHash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
for(const width of [320,390])test('Private budget total limit gets actionable guidance at native default32 width '+width,{timeout:90000},async t=>{
 if(!await matchesPreviewRelease(dist,blobHash)){
  assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'4291246a645bf5a4b4866e2066152f8833a38496');
  assert.equal(blobHash(await readFile(resolve(dist,'app/customer-planning.js'))),'e80f9c625b3dab01d8a54536e8f600f10d21b31c');
  assert.match(process.env.CUSTOMER_NATIVE_APP_HTML_BLOB||'',/^[a-f0-9]{40}$/,'Independent exact compiled app shell blob required');
  assert.equal(blobHash(await readFile(resolve(dist,'app/index.html'))),process.env.CUSTOMER_NATIVE_APP_HTML_BLOB);
 }
 const before=JSON.stringify(records);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});t.after(()=>ctx.close());
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];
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
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[invite],pageCursor:null,nextCursor:null});
  const base='/api/invitations/'+id;
  if(p===base)return json({...invite,planning:marker});
  if(p===base+'/orders')return json({order:null});
  if(p===base+'/publication')return json({state:'not-published',entitled:false});
  if(p===base+'/previews')return json({previews:[]});
  for(const m of ['tasks','budgets'])if(p===base+'/planning/'+m){assert.equal(u.search,'');reads.push(m);return json(records[m]);}
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/?invitation='+id);

 const panel=page.locator('#customer-planning-panel'),heading=page.locator('#customer-planning-tool-heading');
 await expect(panel).toBeVisible();
 await expect(panel.getByText('Seating — Disabled',{exact:true})).toBeVisible();
 await expect(panel.getByText('Accommodation — Configuration incomplete',{exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'Seating',exact:true})).toHaveCount(0);
 await expect(panel.getByRole('button',{name:'Accommodation',exact:true})).toHaveCount(0);
 const choose=panel.getByRole('button',{name:'Budget',exact:true});await choose.focus();await choose.press('Enter');
 await expect(heading).toHaveText('Budget');await expect(heading).toBeFocused();
 const row=panel.locator('#customer-planning-items > li[data-planning-item]');await expect(row).toHaveCount(2);
 const first=row.nth(0).getByRole('textbox',{name:'Amount (INR) — Budget item 1',exact:true});
 const second=row.nth(1).getByRole('textbox',{name:'Amount (INR) — Budget item 2',exact:true});
 const save=panel.locator('#customer-planning-save'),total=panel.locator('#customer-planning-total'),status=panel.locator('#customer-planning-status');
 const guidance=input=>input.evaluate(e=>{
  const refs=(e.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  return {invalid:e.getAttribute('aria-invalid'),associated:refs.map(id=>document.getElementById(id)).filter(Boolean).map(n=>({visible:n.getClientRects().length>0,text:n.textContent||''}))};
 });
 const precisionMessage=g=>g.associated.some(n=>n.visible&&/\b(?:2|two)\b/i.test(n.text)&&/decimal|fraction/i.test(n.text));
 const geometry=()=>panel.evaluate(e=>{
  const root=parseFloat(getComputedStyle(document.documentElement).fontSize),viewport=innerWidth,documentWidth=document.documentElement.scrollWidth;
  const controls=[...e.querySelectorAll('#customer-planning-items input')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right};});
  return {root,viewport,documentWidth,controls};
 });
 const assertGeometry=g=>{assert.equal(g.root,32);assert.equal(g.viewport,width);assert.ok(g.documentWidth<=width+1);for(const c of g.controls)assert.ok(c.left>=-1&&c.right<=width+1);};
 await expect(first).toHaveValue('12.34');await expect(second).toHaveValue('5.67');await expect(total).toHaveText('Total: INR 18.01');
 await expect(save).toBeDisabled();await expect(status).toHaveText('Saved planning is current.');assert.deepEqual(reads,['budgets']);
 // Existing aggregate cap; valid amounts individually exceed the configured total.
 await first.fill('120.00');await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(total).toHaveText('Total: INR 125.67. Reduce the total to INR 123.45 or less to save.');await expect(status).toHaveText('Unsaved planning changes.');await expect(second).toHaveValue('5.67');
 const over={first:await guidance(first),second:await guidance(second),geometry:await geometry()};
 t.diagnostic('BUDGET_TOTAL_OVER '+JSON.stringify({width,...over}));
 await first.fill('117.78');await expect(first).toBeFocused();await expect(save).toBeEnabled();
 await expect(total).toHaveText('Total: INR 123.45');await expect(status).toHaveText('Unsaved planning changes.');await expect(second).toHaveValue('5.67');
 const boundary={first:await guidance(first),second:await guidance(second),geometry:await geometry()};
 t.diagnostic('BUDGET_TOTAL_BOUNDARY '+JSON.stringify({width,...boundary}));
 for(const stage of [over,boundary]){assertGeometry(stage.geometry);assert.notEqual(stage.first.invalid,'true');assert.notEqual(stage.second.invalid,'true');assert.equal(precisionMessage(stage.first),false);assert.equal(precisionMessage(stage.second),false);}
 await first.fill('12.34');await expect(first).toBeFocused();await expect(save).toBeDisabled();await expect(total).toHaveText('Total: INR 18.01');await expect(status).toHaveText('Saved planning is current.');await expect(second).toHaveValue('5.67');
 assert.deepEqual(reads,['budgets']);assert.deepEqual(writes,[]);
 // User changes only local amount text; no save or backend mutation. Precision
 // is from the existing checked fictional descriptor, never a guessed value.
 await first.fill('12.345');await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(total).toHaveText('Enter valid amounts to calculate the total.');await expect(status).toHaveText('Unsaved planning changes.');await expect(second).toHaveValue('5.67');
 const invalid={first:await guidance(first),second:await guidance(second),geometry:await geometry()};
 t.diagnostic('BUDGET_PRECISION_INVALID '+JSON.stringify({width,...invalid}));
 await first.fill('12.35');await expect(first).toBeFocused();await expect(save).toBeEnabled();
 await expect(total).toHaveText('Total: INR 18.02');await expect(status).toHaveText('Unsaved planning changes.');await expect(second).toHaveValue('5.67');
 const corrected={first:await guidance(first),second:await guidance(second),geometry:await geometry()};
 t.diagnostic('BUDGET_PRECISION_CORRECTED '+JSON.stringify({width,...corrected}));
 await first.fill('12.34');await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(total).toHaveText('Total: INR 18.01');await expect(status).toHaveText('Saved planning is current.');await expect(second).toHaveValue('5.67');
 const restored={first:await guidance(first),second:await guidance(second),geometry:await geometry()};
 t.diagnostic('BUDGET_PRECISION_RESTORED '+JSON.stringify({width,...restored,reads,writes: writes.length,recordUnchanged:JSON.stringify(records)===before}));
 for(const stage of [invalid,corrected,restored])assertGeometry(stage.geometry);
 assert.deepEqual(reads,['budgets']);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(records),before);
 // Retain all actual local correction/restore diagnostics before testing
 // the narrowly intended field association. No stale valid-field error.
 for(const stage of [invalid,corrected,restored]){assert.notEqual(stage.second.invalid,'true');assert.equal(precisionMessage(stage.second),false);}
 for(const stage of [corrected,restored]){assert.notEqual(stage.first.invalid,'true');assert.equal(precisionMessage(stage.first),false);}
 assert.equal(invalid.first.invalid,'true','Invalid local amount precision must mark the affected input, not the other row');
 assert.equal(precisionMessage(invalid.first),true,'Affected amount needs visible associated guidance about configured 2-decimal precision');

});
