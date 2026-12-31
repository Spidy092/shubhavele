import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary private planning read-recheck with held fictional GET DTOs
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
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
for(const mode of ['uninterrupted success','uninterrupted failure','intervening focus','intervening pointer','intervening wheel','intervening PageUp','intervening Home','intervening Space'])test('Planning explicit check focus continuity: '+mode,{timeout:90000},async t=>{
 const width=320,tool='tasks';
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});t.after(()=>ctx.close());
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];
 let held=false,release,start;const gate=new Promise(r=>release=r),entered=new Promise(r=>start=r);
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
  for(const m of ['tasks','budgets'])if(p===base+'/planning/'+m){assert.equal(u.search,'');reads.push(m);if(held){held=false;start();await gate;if(mode==='uninterrupted failure')return json({error:'fictional_read_failure'},503);}return json(records[m]);}
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/?invitation='+id);

 const panel=page.locator('#customer-planning-panel'),heading=page.locator('#customer-planning-tool-heading');
 await expect(panel).toBeVisible();
 const tasks=tool==='tasks',toolName=tasks?'Tasks':'Budget';
 const choose=panel.getByRole('button',{name:toolName,exact:true});
 await choose.focus();await choose.press('Enter');
 await expect(heading).toHaveText(toolName);await expect(heading).toBeFocused();
 const row=panel.locator('#customer-planning-items > li[data-planning-item]');
 await expect(row).toHaveCount(2);

 const check=panel.getByRole('button',{name:'Check saved planning',exact:true});
 const status=panel.locator('#customer-planning-status');
 const position=()=>page.evaluate(()=>({active:document.activeElement.id||document.activeElement.tagName,y:scrollY}));
 try{
  await check.focus();await expect(check).toBeFocused();held=true;
  await check.press('Enter');await entered;await expect(check).toBeDisabled();
  let intervened;
  if(mode==='intervening focus'){
   const account=page.locator('#show-account');await account.focus();await expect(account).toBeFocused();
   intervened=await position();
  }else if(mode==='intervening pointer'||mode==='intervening wheel'){
   if(mode==='intervening wheel'){await page.mouse.wheel(0,-12000);await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);}
   else await page.mouse.click(2,2);
   assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
   intervened=await position();
  }else if(mode.startsWith('intervening ')){
   await expect.poll(()=>page.evaluate(()=>document.activeElement===document.body)).toBe(true);
   const before=await position();
   await page.keyboard.press(mode.slice('intervening '.length));
   await expect.poll(()=>page.evaluate(()=>scrollY)).not.toBe(before.y);
   await page.evaluate(async()=>{let previous=scrollY,stable=0;while(stable<4){await new Promise(requestAnimationFrame);stable=scrollY===previous?stable+1:0;previous=scrollY;}});
   intervened=await position();
   assert.equal(intervened.active,'BODY');
  }
  release();
  await expect(check).toBeEnabled();
  if(mode==='uninterrupted failure')await expect(status).toHaveText('Could not check saved planning. Try Check saved planning again.');
  else await expect(status).toHaveText('Saved planning is current.');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const after=await position();t.diagnostic(JSON.stringify({mode,intervened,after,reads,writes}));
  if(intervened)assert.deepEqual(after,intervened,'completion must not steal focus or scroll after user navigation');
  else assert.equal(after.active,'customer-planning-check','explicit keyboard check retains its focus after settling');
  if(mode==='uninterrupted failure'){
   await check.press('Enter');await expect(status).toHaveText('Saved planning is current.');await expect(check).toBeFocused();
   assert.deepEqual(reads,[tool,tool,tool]);
  }else assert.deepEqual(reads,[tool,tool]);
  assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 }finally{release();}
});
