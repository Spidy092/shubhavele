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
for(const width of [320,390])test('Private saved task label gets contextual guidance at native default32 width '+width,{timeout:90000},async t=>{
 if(!await matchesPreviewRelease(dist,blobHash)){
  assert.equal(blobHash(await readFile(resolve(dist,'app/studio.js'))),'810ffc03df906e939f3a4775accba69bdcd78983');
  assert.equal(blobHash(await readFile(resolve(dist,'app/customer-planning.js'))),'b6b278bb53fe0b2aa35ceb137532f2f020ec0257');
  assert.equal(blobHash(await readFile(resolve(dist,'app/index.html'))),'0c4f48b7a877601bfaf4ed5456d798228965cb44');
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
 const choose=panel.getByRole('button',{name:'Tasks',exact:true});await choose.focus();await choose.press('Enter');
 await expect(heading).toHaveText('Tasks');await expect(heading).toBeFocused();
 const row=panel.locator('#customer-planning-items > li[data-planning-item]');await expect(row).toHaveCount(2);
 const first=row.nth(0).getByRole('textbox',{name:'Task 1',exact:true});
 const second=row.nth(1).getByRole('textbox',{name:'Task 2',exact:true});
 const firstDone=row.nth(0).getByRole('checkbox',{name:'Done — Task 1',exact:true}),secondDone=row.nth(1).getByRole('checkbox',{name:'Done — Task 2',exact:true});
 const save=panel.locator('#customer-planning-save'),status=panel.locator('#customer-planning-status');
 const guidance=input=>input.evaluate(e=>{
  const refs=(e.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  return {invalid:e.getAttribute('aria-invalid'),associated:refs.map(id=>document.getElementById(id)).filter(Boolean).map(n=>({visible:n.getClientRects().length>0&&getComputedStyle(n).visibility==='visible',text:n.textContent||''}))};
 });
 const message=g=>g.associated.some(n=>n.visible&&/label|task|text|name/i.test(n.text)&&/enter|blank|empty|space|required/i.test(n.text));
 const snapshot=async()=>({first:await guidance(first),second:await guidance(second),geometry:await panel.evaluate(e=>{
  const root=parseFloat(getComputedStyle(document.documentElement).fontSize),viewport=innerWidth,documentWidth=document.documentElement.scrollWidth;
  const controls=[...e.querySelectorAll('#customer-planning-items input')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right};});
  return {root,viewport,documentWidth,controls};
 })});
 const untouched=async()=>{
  await expect(second).toHaveValue(taskItems[1].label);await expect(firstDone).not.toBeChecked();await expect(secondDone).toBeChecked();
  await expect(row).toHaveCount(2);await expect(panel.getByText('Up to 3 entries, 80 characters per label.',{exact:true})).toBeVisible();
 };
 await expect(first).toHaveValue(taskLabel);await untouched();await expect(save).toBeDisabled();await expect(status).toHaveText('Saved planning is current.');assert.deepEqual(reads,['tasks']);
 // Existing nonblank saved first label -> whitespace rejected by existing trim predicate.
 // Do not add any new row or submit any edit; all staged input remains local.
 await first.fill('   ');await expect(first).toHaveValue('   ');await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(status).toHaveText('Unsaved planning changes.');await untouched();
 const invalid=await snapshot();t.diagnostic('PLANNING_LABEL_INVALID '+JSON.stringify({width,...invalid,saveDisabled:!(await save.isEnabled())}));
 const valid='Fictional corrected task';await first.fill(valid);await expect(first).toHaveValue(valid);await expect(first).toBeFocused();
 await expect(save).toBeEnabled();await expect(status).toHaveText('Unsaved planning changes.');await untouched();
 const corrected=await snapshot();t.diagnostic('PLANNING_LABEL_CORRECTED '+JSON.stringify({width,...corrected,saveEnabled:await save.isEnabled()}));
 await first.fill(taskLabel);await expect(first).toHaveValue(taskLabel);await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(status).toHaveText('Saved planning is current.');await untouched();
 const restored=await snapshot();t.diagnostic('PLANNING_LABEL_RESTORED '+JSON.stringify({width,...restored,reads,writes:writes.length,recordUnchanged:JSON.stringify(records)===before}));
 for(const stage of [invalid,corrected,restored]){
  const g=stage.geometry;assert.equal(g.root,32);assert.equal(g.viewport,width);assert.ok(g.documentWidth<=width+1);for(const c of g.controls)assert.ok(c.left>=-1&&c.right<=width+1);
  assert.notEqual(stage.second.invalid,'true');assert.equal(message(stage.second),false);
 }
 for(const stage of [corrected,restored]){assert.notEqual(stage.first.invalid,'true');assert.equal(message(stage.first),false);}
 assert.deepEqual(reads,['tasks']);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(records),before);
 // Original rejected/recovered/restored states and second row are observed first.
 assert.equal(invalid.first.invalid,'true','Whitespace-only existing label needs field-local invalid state');
 assert.equal(message(invalid.first),true,'Affected label needs visible associated nonblank correction');
});
