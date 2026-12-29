import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat,readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary private planning presentation, fictional GET DTOs
// only. No identity/auth backend, policy producer, actual writes or real data.
// Native Chromium default font preference changes rem media thresholds.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-planning-label-other-modules',email:'planning-multirow@example.invalid',emailVerified:true};
const id='a1111111-1111-4111-8111-111111111111',template='classic-ivory';
const invite={id,templateId:template,version:1,draft:{templateId:template,title:'Fictional planning invitation',sections:[]}};

const config='a'.repeat(64);
const limits={entryLimit:3,labelLimit:80},budgetLimits={...limits,currency:'INR',minorUnitPrecision:2,amountLimitMinor:12345};
const configured=limits=>({available:true,state:'configured',configRef:config,limits});
const marker={modules:{tasks:configured(limits),seating:configured(limits),accommodation:configured(limits),budgets:configured(budgetLimits)}};
const modules={
 tasks:{name:'Tasks',field:'Task',label:'Fictional task label'},
 seating:{name:'Seating',field:'Seat / table note',label:'Fictional table label'},
 accommodation:{name:'Accommodation',field:'Accommodation note',label:'Fictional room label'},
 budgets:{name:'Budget',field:'Budget item',label:'Fictional budget label'}
};
const records=Object.fromEntries(Object.entries(modules).map(([module,details])=>{
 const items=[
  {id:'a2222222-2222-4222-8222-222222222222',label:details.label,...(module==='tasks'?{done:false}:module==='budgets'?{amountMinor:1234}:{})},
  {id:'b5555555-5555-4555-8555-555555555555',label:'Fictional second '+details.field,...(module==='tasks'?{done:true}:module==='budgets'?{amountMinor:567}:{})}
 ];
 return [module,{...configured(module==='budgets'?budgetLimits:limits),module,version:2,selected:true,hasSavedItems:true,withinCurrentLimits:true,items,...(module==='budgets'?{totalAmountMinor:1801}:{})}];
}));
assert.ok(process.env.CUSTOMER_NATIVE_DIST,'Exact compiled current fixture required');
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST);
for(const width of [320,390]) for(const [module,details] of Object.entries(modules)) test('Private planning '+module+' whitespace-label guidance at native default32 width '+width,{timeout:90000},async t=>{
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
  for(const m of Object.keys(modules))if(p===base+'/planning/'+m){assert.equal(u.search,'');reads.push(m);return json(records[m]);}
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/?invitation='+id);


 const panel=page.locator('#customer-planning-panel'),heading=page.locator('#customer-planning-tool-heading');
 await expect(panel).toBeVisible();
 const choose=panel.getByRole('button',{name:details.name,exact:true});await choose.focus();await choose.press('Enter');
 await expect(heading).toHaveText(details.name);await expect(heading).toBeFocused();
 const row=panel.locator('#customer-planning-items > li[data-planning-item]');await expect(row).toHaveCount(2);
 const first=row.nth(0).getByRole('textbox',{name:details.field+' 1',exact:true});
 const second=row.nth(1).getByRole('textbox',{name:details.field+' 2',exact:true});
 const save=panel.locator('#customer-planning-save'),status=panel.locator('#customer-planning-status');
 const guidance=input=>input.evaluate(e=>{
  const refs=(e.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  return {invalid:e.getAttribute('aria-invalid'),associated:refs.map(id=>document.getElementById(id)).filter(Boolean).map(n=>({visible:n.getClientRects().length>0&&getComputedStyle(n).visibility==='visible',text:n.textContent||''}))};
 });
 const message=g=>g.associated.some(n=>n.visible&&/label|task|note|budget/i.test(n.text)&&/enter|blank|empty|space|required/i.test(n.text));
 const snapshot=async()=>({first:await guidance(first),second:await guidance(second),geometry:await panel.evaluate(e=>{
  const controls=[...e.querySelectorAll('#customer-planning-items input')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right};});
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,controls};
 })});
 const untouched=async()=>{
  await expect(second).toHaveValue(records[module].items[1].label);
  await expect(row).toHaveCount(2);
  await expect(panel.locator('#customer-planning-limits')).toContainText('Up to 3 entries, 80 characters per label.');
  if(module==='tasks'){
   await expect(row.nth(0).getByRole('checkbox',{name:'Done — Task 1',exact:true})).not.toBeChecked();
   await expect(row.nth(1).getByRole('checkbox',{name:'Done — Task 2',exact:true})).toBeChecked();
  }
  if(module==='budgets'){
   const amount1=row.nth(0).getByRole('textbox',{name:'Amount (INR) — Budget item 1',exact:true});
   const amount2=row.nth(1).getByRole('textbox',{name:'Amount (INR) — Budget item 2',exact:true});
   await expect(amount1).toHaveValue('12.34');await expect(amount2).toHaveValue('5.67');
   await expect(panel.locator('#customer-planning-total')).toHaveText('Total: INR 18.01');
   assert.notEqual((await guidance(amount1)).invalid,'true');assert.notEqual((await guidance(amount2)).invalid,'true');
  }
 };
 const original=records[module].items[0].label;
 await expect(first).toHaveValue(original);await untouched();await expect(save).toBeDisabled();await expect(status).toHaveText('Saved planning is current.');assert.deepEqual(reads,[module]);
 await first.fill('   ');await expect(first).toHaveValue('   ');await expect(first).toBeFocused();await expect(save).toBeDisabled();
 await expect(status).toHaveText('Unsaved planning changes.');await untouched();
 const invalid=await snapshot();t.diagnostic('PLANNING_LABEL_INVALID '+JSON.stringify({module,width,...invalid,saveDisabled:!(await save.isEnabled())}));
 await first.fill('Fictional corrected label');await expect(first).toHaveValue('Fictional corrected label');await expect(first).toBeFocused();
 await expect(save).toBeEnabled();await expect(status).toHaveText('Unsaved planning changes.');await untouched();
 const corrected=await snapshot();
 await first.fill(original);await expect(first).toHaveValue(original);await expect(first).toBeFocused();
 await expect(save).toBeDisabled();await expect(status).toHaveText('Saved planning is current.');await untouched();
 const restored=await snapshot();t.diagnostic('PLANNING_LABEL_RESTORED '+JSON.stringify({module,width,...restored,reads,writes:writes.length,recordUnchanged:JSON.stringify(records)===before}));
 for(const stage of [invalid,corrected,restored]){
  const g=stage.geometry;assert.equal(g.root,32);assert.equal(g.viewport,width);assert.ok(g.documentWidth<=width+1);for(const c of g.controls)assert.ok(c.left>=-1&&c.right<=width+1);
  assert.notEqual(stage.second.invalid,'true');assert.equal(message(stage.second),false);
 }
 for(const stage of [corrected,restored]){assert.notEqual(stage.first.invalid,'true');assert.equal(message(stage.first),false);}
 assert.deepEqual(reads,[module]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(records),before);
 assert.equal(invalid.first.invalid,'true','Whitespace-only saved '+module+' label needs field-local invalid state');
 assert.equal(message(invalid.first),true,'Affected label needs visible associated nonblank correction');
});
