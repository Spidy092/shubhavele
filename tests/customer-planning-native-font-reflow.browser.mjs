import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary private planning presentation, fictional GET DTOs
// only. No identity/auth backend, policy producer, actual writes or real data.
// Native Chromium default font preference changes rem media thresholds.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-planning-font',email:'planning-font@example.invalid',emailVerified:true};
const id='a1111111-1111-4111-8111-111111111111',template='classic-ivory';
const invite={id,templateId:template,version:1,draft:{templateId:template,title:'Fictional planning invitation',sections:[]}};
const config='a'.repeat(64);
const taskLimits={entryLimit:3,labelLimit:80};
const budgetLimits={entryLimit:3,labelLimit:80,currency:'INR',minorUnitPrecision:2,amountLimitMinor:12345};
const configured=limits=>({available:true,state:'configured',configRef:config,limits});
const marker={modules:{tasks:configured(taskLimits),seating:{available:false,state:'disabled'},accommodation:{available:false,state:'incomplete'},budgets:configured(budgetLimits)}};
const taskLabel='Fictional ಕುಟುಂಬ celebration planning label with a very long description';
const budgetLabel='Fictional venue ಸಾಮಗ್ರಿ — a long but valid planning note';
const taskItems=[{id:'a2222222-2222-4222-8222-222222222222',label:taskLabel,done:false}];
const budgetItems=[{id:'b3333333-3333-4333-8333-333333333333',label:budgetLabel,amountMinor:1234}];
const records={
 tasks:{...configured(taskLimits),module:'tasks',version:2,selected:true,hasSavedItems:true,withinCurrentLimits:true,items:taskItems},
 budgets:{...configured(budgetLimits),module:'budgets',version:2,selected:true,hasSavedItems:true,withinCurrentLimits:true,items:budgetItems,totalAmountMinor:1234}
};
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
async function geometry(page,width,tool){
 const geo=await page.evaluate(()=>{
  const panel=document.querySelector('#customer-planning-panel');
  const selectors='h2,h3,p,span,label,li,input,button';
  const els=[...panel.querySelectorAll(selectors)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');
  const identify=e=>({tag:e.tagName,id:e.id,className:e.className,text:e.textContent?.trim().slice(0,100)});
  const bad=els.flatMap(e=>{
   const r=e.getBoundingClientRect();
   // Long one-line input values legitimately scroll within the input. The
   // input box must fit; only non-input internal overflow is checked.
   return (!e.matches('input')&&e.scrollWidth>e.clientWidth+1)||r.left< -1||r.right>innerWidth+1?
    [{...identify(e),left:r.left,right:r.right,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}]:[];
  });
  const small=els.filter(e=>e.matches('button:not(:disabled)')).flatMap(e=>{const r=e.getBoundingClientRect();return r.width<44||r.height<44?[{...identify(e),width:r.width,height:r.height}]:[];});
  const clipped=els.filter(e=>e.matches('h2,h3,p,span,label,button')).flatMap(e=>{
   const box=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);
   return [...range.getClientRects()].filter(r=>r.width&&r.height&&(r.left<box.left-1||r.right>box.right+1||r.left< -1||r.right>innerWidth+1)).map(r=>({...identify(e),left:r.left,right:r.right,boxLeft:box.left,boxRight:box.right}));
  });
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,document:document.documentElement.scrollWidth,count:els.length,bad,small,clipped};
 });
 assert.equal(geo.root,32);assert.equal(geo.viewport,width);assert.ok(geo.count>=12);
 assert.ok(geo.document<=width,JSON.stringify({tool,...geo}));
 assert.deepEqual(geo.bad,[],JSON.stringify({tool,...geo}));assert.deepEqual(geo.small,[],JSON.stringify({tool,...geo}));assert.deepEqual(geo.clipped,[],JSON.stringify({tool,...geo}));
 return {tool,width,root:geo.root,document:geo.document,measured:geo.count};
}
for(const width of [320,390])test('Private planning selected Tasks and Budget at real default32 width '+width,{timeout:90000},async t=>{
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
 const panel=page.locator('#customer-planning-panel'),heading=page.locator('#customer-planning-tool-heading'),choose=page.locator('#customer-planning-select');
 await expect(panel).toBeVisible();
 await expect(panel.getByText('Seating — Disabled',{exact:true})).toBeVisible();
 await expect(panel.getByText('Accommodation — Configuration incomplete',{exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'Seating',exact:true})).toHaveCount(0);await expect(panel.getByRole('button',{name:'Accommodation',exact:true})).toHaveCount(0);
 assert.deepEqual(reads,[]);
 const tasks=panel.getByRole('button',{name:'Tasks',exact:true});
 await tasks.focus();await tasks.press('Enter');
 await expect(heading).toHaveText('Tasks');await expect(heading).toBeFocused();
 await expect(panel.getByLabel('Task 1',{exact:true})).toHaveValue(taskLabel);await expect(choose).toHaveText('Hide this tool');
 await expect(panel.getByText('Up to 3 entries, 80 characters per label.',{exact:true})).toBeVisible();
 await page.keyboard.press('Tab');await expect(choose).toBeFocused();
 await page.keyboard.press('Tab');await expect(panel.getByLabel('Task 1',{exact:true})).toBeFocused();
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const taskGeometry=await geometry(page,width,'Tasks');
 assert.deepEqual(reads,['tasks']);
 const budget=panel.getByRole('button',{name:'Budget',exact:true});
 await budget.focus();await budget.press('Enter');
 await expect(heading).toHaveText('Budget');await expect(heading).toBeFocused();
 await expect(panel.getByLabel('Budget item 1',{exact:true})).toHaveValue(budgetLabel);
 await expect(panel.getByLabel('Amount (INR)',{exact:true})).toHaveValue('12.34');
 await expect(panel.getByText('Up to 3 entries, 80 characters per label. Total limit INR 123.45.',{exact:true})).toBeVisible();
 await expect(panel.getByText('Total: INR 12.34',{exact:true})).toBeVisible();
 await page.keyboard.press('Tab');await expect(choose).toBeFocused();
 await page.keyboard.press('Tab');await expect(panel.getByLabel('Budget item 1',{exact:true})).toBeFocused();
 await page.keyboard.press('Tab');await expect(panel.getByLabel('Amount (INR)',{exact:true})).toBeFocused();
 const budgetGeometry=await geometry(page,width,'Budget');
 assert.deepEqual(reads,['tasks','budgets']);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({taskGeometry,budgetGeometry,keyboard:'explicit module Enter→heading→selected tool and row fields; no writes'}));
});
