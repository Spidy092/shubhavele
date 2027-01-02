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
 const page=await ctx.newPage(),calls=[],unexpected=[],pageErrors=[],rows={tasks:{selected:false,version:0,items:[],configRef:config,limits:taskLimits},budgets:{selected:false,version:0,items:[],configRef:config,limits:budgetLimits}};
 let failNext=false,hold=null,currentOffer=structuredClone(offer),currentDraft=dto(0),draftConflict=false;
 const ownedDetails=[],draftWrites=[];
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
    if(p==='/api/invitations')return reply({ownerId:owner,invitations:[currentDraft,dto(1)]});
    for(let i=0;i<2;i++){
     const base='/api/invitations/'+ids[i];
     if(p===base){const detail={...(i===0?currentDraft:dto(i)),...(i===0&&marker?{planning:currentOffer}:{})};if(i===0)ownedDetails.push(structuredClone(detail));return reply(detail);}
     if(p===base+'/orders')return reply({order:null});
     if(p===base+'/publication')return reply({state:'not-published',entitled:false});
     if(p===base+'/previews')return reply({previews:[]});
    }
   }
   // Only the explicit fixture scenario below creates an independent saved
   // draft revision. The existing browser conflict path must read that owned
   // detail; no synthetic DOM marker and no successful browser draft write.
   if(method==='PUT'&&p==='/api/invitations/'+ids[0]&&draftConflict){
    const body=req.postDataJSON();assert.equal(body.version,currentDraft.version-1);
    draftWrites.push(body);return reply({error:'version_conflict',...currentDraft},409);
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
 return {page,panel,calls,unexpected,pageErrors,rows,ownedDetails,draftWrites,refreshOwnerDetail:()=>{draftConflict=true;currentDraft={...currentDraft,version:currentDraft.version+1,draft:{...currentDraft.draft,title:'Fictional independently saved title'}};currentOffer.modules.tasks={...configured(rows.tasks.limits),configRef:rows.tasks.configRef};},choose:()=>page.locator('#customer-planning-select'),open:m=>panel.locator('[data-planning-module="'+m+'"]').click(),
  add:()=>page.locator('#customer-planning-add'),save:()=>page.locator('#customer-planning-save'),check:()=>page.locator('#customer-planning-check'),status:()=>page.locator('#customer-planning-status'),
  fail:()=>{failNext=true;},hold:()=>{const h={started:deferred(),release:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}};
}
test('default-off and exact cached shell do not probe planning', {timeout:45000},async t=>{
 for(const opts of [{marker:false,width:320},{cached:true,width:1440}]){
  const f=await fixture(t,opts);
  await expect(f.panel).toBeHidden();
  assert.deepEqual(f.calls,[]);assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
 }
});
test('configured private budget uses exact currency/precision, no auto-write, and lost acknowledgement reconciles explicitly', {timeout:60000},async t=>{
 const f=await fixture(t,{width:390});
 await expect(f.panel).toBeVisible();await expect(f.panel.getByRole('button',{name:'Tasks',exact:true})).toBeVisible();
 await expect(f.panel.getByRole('button',{name:'Seating',exact:true})).toHaveCount(0);await expect(f.panel.getByRole('button',{name:'Accommodation',exact:true})).toHaveCount(0);
 assert.deepEqual(f.calls,[]);
 await f.open('budgets');await expect(f.choose()).toHaveText('Choose this tool');assert.deepEqual(f.calls,[{method:'GET',module:'budgets'}]);
 await f.choose().focus();await f.choose().press('Enter');await expect(f.add()).toBeVisible();
 await f.add().click();await f.panel.getByLabel('Budget item 1').fill('Fictional venue budget');const amount=f.panel.getByLabel('Amount (INR)');
 await amount.fill('12.345');await expect(f.save()).toBeDisabled();
 await amount.fill('123.46');await expect(f.save()).toBeDisabled();
 await amount.fill('12.34');await expect(f.save()).toBeEnabled();await expect(f.panel.locator('#customer-planning-total')).toHaveText('Total: INR 12.34');
 assert.equal(f.calls.filter(x=>x.method==='POST').length,1);
 if(process.env.CUSTOMER_PLANNING_CAPTURES){await f.panel.locator('#customer-planning-tool-heading').scrollIntoViewIfNeeded();await f.page.screenshot({path:resolve(process.env.CUSTOMER_PLANNING_CAPTURES,'budget-390.png')});}
 f.fail();await f.save().click();await expect(f.status()).toContainText('Could not confirm');
 await expect(f.save()).toBeHidden();assert.equal(f.calls.filter(x=>x.method==='POST').length,2);
 assert.equal(f.calls.at(-1).body.items[0].amountMinor,1234);
 await f.check().click();await expect(f.panel.getByLabel('Budget item 1')).toHaveValue('Fictional venue budget');
 await expect(f.save()).toBeDisabled();assert.equal(f.calls.filter(x=>x.method==='POST').length,2);
 await f.choose().click();await expect(f.choose()).toHaveText('Choose this tool');await expect(f.panel.getByLabel('Budget item 1')).toHaveCount(0);
 assert.equal(f.rows.budgets.items[0].amountMinor,1234);assert.equal(f.calls.at(-1).body.selected,false);
 await f.choose().click();await expect(f.panel.getByLabel('Budget item 1')).toHaveValue('Fictional venue budget');
 assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
});
test('stale CAS never overwrites and delayed read cannot paint another invitation', {timeout:60000},async t=>{
 const f=await fixture(t,{width:320});
 await f.open('tasks');await expect(f.choose()).toHaveText('Choose this tool');await f.choose().click();await expect(f.add()).toBeVisible();
 await f.add().click();await f.panel.getByLabel('Task 1').fill('Fictional staged task');
 // An intervening confirmed version at the fixture server; the first save conflicts.
 f.rows.tasks.version++;f.rows.tasks.configRef=otherConfig;f.rows.tasks.items=[{id:'00000000-0000-4000-8000-000000000009',label:'Fictional saved task',done:true}];
 const stale=f.page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/planning/tasks'));
 await f.save().click();assert.equal((await stale).status(),409);await expect(f.status()).toContainText('Could not confirm');
 const stored=structuredClone(f.rows.tasks);
 const readB=f.page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/planning/tasks'));
 await f.check().click();const b=await readB;assert.equal(b.status(),200);assert.equal((await b.json()).configRef,otherConfig);
 await expect(f.status()).toContainText('Planning configuration differs from this invitation');
 await expect(f.status()).toContainText('Your staged entries are kept in this tab');
 await expect(f.save()).toBeHidden();await expect(f.add()).toBeHidden();await expect(f.panel.getByLabel('Task 1')).toHaveCount(0);
 assert.equal(f.ownedDetails.at(-1).planning.modules.tasks.configRef,config);
 assert.equal(f.calls.filter(x=>x.method==='POST').length,2);assert.deepEqual(f.rows.tasks,stored);

 // Replacing the fixture's server-owned detail alone is not a UI refresh.
 // Use the actual same-object draft conflict recovery path, not ordinary
 // invitation selection (which deliberately discards unsaved planning).
 f.refreshOwnerDetail();
 await f.page.locator('#editor [name="title"]').fill('Fictional conflicting local title');
 await expect(f.page.locator('#conflict')).toBeVisible();assert.equal(f.draftWrites.length,1);
 f.page.once('dialog',d=>d.accept());await f.page.getByRole('button',{name:'Use saved version',exact:true}).click();
 await expect(f.page.locator('#editor [name="title"]')).toHaveValue('Fictional independently saved title');
 await expect(f.status()).toContainText('Planning configuration changed');
 assert.equal(f.ownedDetails.at(-1).planning.modules.tasks.configRef,otherConfig);
 assert.deepEqual(f.ownedDetails.at(-1).planning.modules.tasks.limits,stored.limits);
 await expect(f.save()).toBeHidden();assert.equal(f.calls.filter(x=>x.method==='POST').length,2);
 await f.check().click();
 await expect(f.status()).toContainText('Saved planning changed');await expect(f.panel.getByLabel('Task 1')).toHaveValue('Fictional staged task');await expect(f.save()).toBeHidden();
 assert.equal(f.calls.filter(x=>x.method==='POST').length,2);assert.deepEqual(f.rows.tasks,stored);
 f.page.once('dialog',d=>d.accept());await f.panel.getByRole('button',{name:'Discard staged entries'}).click();await expect(f.panel.getByLabel('Task 1')).toHaveValue('Fictional saved task');assert.deepEqual(f.rows.tasks,stored);
 const h=f.hold();await f.check().click();await h.started.promise;
 await f.page.getByRole('button',{name:'Other invitation',exact:true}).click();await expect(f.panel).toBeHidden();
 try{h.release.resolve();}finally{await expect(f.page.locator('#customer-planning-items')).toBeEmpty();}
 assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.pageErrors,[]);
});
