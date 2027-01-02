import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Existing actual compiled /app, with intercepted fictional GET/POST DTOs.
// Actual native current owner/CAS/config adapter is covered separately.
const dist=resolve(process.env.CUSTOMER_PLANNING_DIST||'dist'),oldDist=process.env.CUSTOMER_PLANNING_LEGACY_DIST&&resolve(process.env.CUSTOMER_PLANNING_LEGACY_DIST);
const origin='http://127.0.0.1:19996',owner='fictional-planning-owner';
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const config='a'.repeat(64),otherConfig='b'.repeat(64);
const taskLimits={entryLimit:2,labelLimit:30},budgetLimits={entryLimit:2,labelLimit:40,currency:'INR',minorUnitPrecision:2,amountLimitMinor:12345};
const configured=limits=>({available:true,state:'configured',configRef:config,limits});
const offer={modules:{tasks:configured(taskLimits),seating:{available:false,state:'disabled'},accommodation:{available:false,state:'incomplete'},budgets:configured(budgetLimits)}};
const template='classic-ivory',dto=i=>({id:ids[i],templateId:template,version:1,draft:{templateId:template,title:i?'Other invitation':'Planning invitation',sections:[]}});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>browser?.close());

async function fixture(t,{marker=true,cached=false,width=390}={}){
 const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 assert.ok(!cached||oldDist,'exact previous shell required');
 const page=await ctx.newPage(),calls=[],unexpected=[],pageErrors=[],rows={tasks:{selected:true,version:1,items:[],configRef:config,limits:taskLimits},budgets:{selected:false,version:0,items:[],configRef:config,limits:budgetLimits}};
 let failNext=false,hold=null,heldPost=null;const detailReads=[];
 const response=m=>{const r=rows[m];return {available:true,state:'configured',module:m,configRef:r.configRef,limits:r.limits,version:r.version,selected:r.selected,hasSavedItems:r.items.length>0,withinCurrentLimits:true,items:r.selected?r.items:[],...(m==='budgets'&&r.selected?{totalAmountMinor:r.items.reduce((v,i)=>v+i.amountMinor,0)}:{})};};
 page.on('pageerror',error=>pageErrors.push(error.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,method=req.method();
  const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(u.origin!==origin){unexpected.push(method+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/'))return route.abort();
  if(p.startsWith('/api/')){
   if(method==='GET'){
    if(p==='/api/auth/capabilities')return reply({password:true,google:false});
    if(p==='/api/auth/get-session')return reply({user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return reply({},404);
    if(p==='/api/templates')return reply({templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
    if(p==='/api/invitations')return reply({ownerId:owner,invitations:[dto(0),dto(1)]});
    for(let i=0;i<2;i++){
     const base='/api/invitations/'+ids[i];
     if(p===base){detailReads.push(i);return reply({...dto(i),...(i===0&&marker?{planning:offer}:{})});}
     if(p===base+'/orders')return reply({order:null});
     if(p===base+'/publication')return reply({state:'not-published',entitled:false});
     if(p===base+'/previews')return reply({previews:[]});
    }
   }
   const match=p.match(new RegExp('^/api/invitations/'+ids[0]+'/planning/(tasks|budgets)$'));
   if(match){
    const m=match[1],r=rows[m];assert.equal(u.search,'');
    if(method==='GET'){
     calls.push({method,module:m});
     const v=response(m);if(hold){const h=hold;hold=null;h.started.resolve();await h.release.promise;}
     return reply(v);
    }
    if(method==='POST'){
     const body=req.postDataJSON();calls.push({method,module:m,body});
     if(heldPost){const h=heldPost;heldPost=null;h.started.resolve();await h.release.promise;if(!h.commit)return reply({error:'fictional_unconfirmed_transport'},503);}
     assert.equal(body.expectedOwnerId,owner);assert.deepEqual(Object.keys(body).sort(),(body.action==='select'?['action','configRef','expectedOwnerId','selected','version']:['action','configRef','expectedOwnerId','items','version']).sort());
     if(body.version!==r.version||body.configRef!==r.configRef)return reply({error:'planning_version_changed'},409);
     if(body.action==='select')r.selected=body.selected;else{assert.equal(r.selected,true);r.items=body.items;}
     r.version++;
     if(failNext){failNext=false;return reply({error:'fictional_lost_ack'},503);}
     return reply(response(m));
    }
   }
   unexpected.push(method+' '+p);return reply({},404);
  }
  if(method!=='GET'||(p!=='/app/'&&!/^\/app\/(?:invitation-list-cards\.js|studio\.(?:js|css)|formal-invitation-editor\.js|razorpay-test-checkout\.js|design-copy\.js|customer-planning\.js|customer-registration-drafts\.js|customer-registration-presentation\.js|customer-hosting-presentation\.js|customer-payment-presentation\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p)))return route.abort();
  const base=cached&&p==='/app/'?oldDist:dist;let file=resolve(base,'.'+p);
  if(!file.startsWith(base+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});}catch{return route.abort();}
 });
 await page.goto(origin+'/app/?invitation='+ids[0]);
 await expect(page.locator('#editor-title')).toBeVisible();
 const panel=page.locator('#customer-planning-panel');
 return {page,panel,calls,detailReads,unexpected,pageErrors,rows,choose:()=>page.locator('#customer-planning-select'),open:m=>panel.locator('[data-planning-module="'+m+'"]').click(),
  add:()=>page.locator('#customer-planning-add'),save:()=>page.locator('#customer-planning-save'),check:()=>page.locator('#customer-planning-check'),status:()=>page.locator('#customer-planning-status'),
  holdPost:({commit=false}={})=>{const h={started:deferred(),release:deferred(),commit};heldPost=h;t.after(()=>h.release.resolve());return h;},fail:()=>{failNext=true;},hold:()=>{const h={started:deferred(),release:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}};
}

test('held planning POST must offer explicit recovery rather than trap ordinary navigation',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});
 await f.open('tasks');await expect(f.add()).toBeVisible();
 await f.add().click();await f.panel.getByLabel('Task 1').fill('Fictional unsaved task');
 const h=f.holdPost();await f.save().click();await h.started.promise;
 let observation,dialog=0;
 try{
  // Bounded causal observation; request remains intercepted and uncommitted.
  await f.page.waitForTimeout(12000);
  observation={status:await f.status().textContent(),checkEnabled:await f.check().isEnabled(),saveEnabled:await f.save().isEnabled(),posts:f.calls.filter(c=>c.method==='POST').length};
  if(process.env.CUSTOMER_PLANNING_CAPTURES){await f.status().scrollIntoViewIfNeeded();await f.page.screenshot({path:resolve(process.env.CUSTOMER_PLANNING_CAPTURES,'held-390.png')});}
  // A deliberate user chooses to leave an uncertain operation, if offered.
  f.page.on('dialog',async d=>{dialog++;await d.accept();});
  await f.page.getByRole('button',{name:'Other invitation',exact:true}).click();
  await f.page.waitForTimeout(800);
  observation={...observation,navigationReached:f.detailReads.includes(1),dialog};
  t.diagnostic(JSON.stringify(observation));
 }finally{h.release.resolve();}
 assert.equal(f.rows.tasks.version,1);assert.deepEqual(f.rows.tasks.items,[]);
 assert.equal(observation.posts,1);assert.equal(observation.saveEnabled,false);
 assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
 assert.equal(observation.checkEnabled,true,'held planning must offer Check saved planning');
 assert.match(observation.status,/confirm|uncertain/i);
 assert.equal(observation.navigationReached,true,'explicit choice must allow ordinary navigation after bounded wait');
 assert.equal(observation.dialog,1,'leaving an uncertain/staged planning attempt requires explicit confirmation');
});

test('same pending scope cannot resubmit after checking old version; late success needs fresh explicit readback',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});await f.open('tasks');await expect(f.add()).toBeVisible();
 await f.add().click();await f.panel.getByLabel('Task 1').fill('Fictional exact delayed task');
 const h=f.holdPost({commit:true});await f.save().click();await h.started.promise;
 try{
  await expect(f.status()).toContainText('Could not confirm',{timeout:15000});
  await expect(f.check()).toBeEnabled();await f.check().click();
  await expect(f.status()).toContainText('still pending');
  await expect(f.panel.getByLabel('Task 1')).toHaveValue('Fictional exact delayed task');
  await expect(f.save()).toBeDisabled();await expect(f.choose()).toBeDisabled();await expect(f.add()).toBeDisabled();
  // Even a dispatched event on these disabled controls cannot send a new POST.
  await f.save().dispatchEvent('click');await f.choose().dispatchEvent('click');
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  assert.equal(f.rows.tasks.version,1);assert.deepEqual(f.rows.tasks.items,[]);
 }finally{h.release.resolve();}
 await expect(f.status()).toContainText('has settled. Check saved planning again');
 await expect(f.save()).toBeHidden();
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 await f.check().click();await expect(f.panel.getByLabel('Task 1')).toHaveValue('Fictional exact delayed task');
 await expect(f.save()).toBeDisabled();
 assert.equal(f.rows.tasks.version,2);assert.equal(f.rows.tasks.items[0].label,'Fictional exact delayed task');
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
});

test('pending lease survives deliberate leave and reopen, late failure cannot repaint old staged data',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});await f.open('tasks');await expect(f.add()).toBeVisible();
 await f.add().click();await f.panel.getByLabel('Task 1').fill('Fictional discarded staged task');
 const h=f.holdPost();await f.save().click();await h.started.promise;
 try{
  await expect(f.check()).toBeEnabled({timeout:15000});
  f.page.once('dialog',d=>d.accept());
  await f.page.getByRole('button',{name:'Other invitation',exact:true}).click();await expect(f.panel).toBeHidden();
  await f.page.getByRole('button',{name:'Planning invitation',exact:true}).click();await expect(f.panel).toBeVisible();
  await f.open('tasks');await expect(f.status()).toContainText('still pending');
  await expect(f.panel.getByLabel('Task 1')).toHaveCount(0);
  await expect(f.choose()).toBeDisabled();await expect(f.add()).toBeDisabled();
  await f.choose().dispatchEvent('click');assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 }finally{h.release.resolve();}
 await expect(f.status()).toContainText('has settled. Check saved planning again');
 await f.check().click();await expect(f.add()).toBeEnabled();
 await expect(f.panel.getByLabel('Task 1')).toHaveCount(0);
 assert.equal(f.rows.tasks.version,1);assert.deepEqual(f.rows.tasks.items,[]);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
});
