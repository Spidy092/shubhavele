import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';
// Existing compiled Customer UI; exact agreed fictional intercepted DTOs.
// Actual native backend/owner/policy and D1 integration are separate peers.
const dist=resolve(process.env.REGISTRATION_STATIC_DIST||'dist'),oldDist=process.env.REGISTRATION_LEGACY_DIST&&resolve(process.env.REGISTRATION_LEGACY_DIST);
const origin='http://127.0.0.1:19998',owner='fictional-organizer-owner';
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const registrationId='00000000-0000-4000-8000-000000000011',registrationId2='00000000-0000-4000-8000-000000000012';
const config='a'.repeat(64),limits={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:100000,maxCapacity:10,quantityLimit:2,feeMinor:50,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:60000,maxDeadlineHorizonMs:604800000,nameLimit:40,maxEvents:3,allowDuplicateNames:false};
const cap={available:true,state:'draft-disabled',registrationEnabled:false,configRef:config,limits};
const template='classic-ivory',dto=i=>({id:ids[i],templateId:template,version:1,draft:{templateId:template,title:i?'Second invitation':'Organizer invitation',sections:[]}});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>browser?.close());
async function fixture(t,{marker=true,cached=false,width=390}={}){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 assert.ok(!cached||oldDist,'exact prior shell required');
 const page=await context.newPage(),calls=[],unexpected=[],errors=[],rows=new Map(),intents=new Map();
 let nextCreate='',hold=null;
 const base='/api/invitations/'+ids[0]+'/registration-drafts',singular='/api/invitations/'+ids[0]+'/registration-draft/';
 const desc=r=>({registrationId:r.id,name:r.name,nameVersion:r.nameVersion,draftVersion:r.draft?.version??0});
 const full=r=>({...cap,eventKey:r.id,version:r.draft?.version??0,draft:r.draft??null});
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  const json=(v,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.origin!==origin){unexpected.push(m+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/'))return route.abort();
  if(p.startsWith('/api/')){
   if(m==='GET'){
    if(p==='/api/auth/capabilities')return json({password:true,google:false});
    if(p==='/api/auth/get-session')return json({user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
    if(p==='/api/templates')return json({templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
    if(p==='/api/invitations')return json({ownerId:owner,invitations:[dto(0),dto(1)]});
    for(let i=0;i<2;i++){
     const root='/api/invitations/'+ids[i];
     if(p===root)return json({...dto(i),...(i===0&&marker?{registrationDraft:cap}:{})});
     if(p===root+'/orders')return json({order:null});
     if(p===root+'/publication')return json({state:'not-published',entitled:false});
     if(p===root+'/previews')return json({previews:[]});
    }
   }
   if(p===base&&m==='GET'){
    calls.push({m,p});assert.equal(u.search,'');
    const value={...cap,registrations:[...rows.values()].map(desc)};
    if(hold){const h=hold;hold=null;h.started.resolve();await h.release.promise;}
    return json(value);
   }
   if(p===base+'/receipt'&&m==='GET'){
    const key=u.searchParams.get('createIntentId');assert.equal(u.searchParams.size,1);calls.push({m,p,key});
    const r=intents.get(key);return r?json({registrationId:r.id,nameVersion:1,draftVersion:0}):json({error:'not_found'},404);
   }
   if(p===base&&m==='POST'){
    const b=req.postDataJSON();calls.push({m,p,b});assert.deepEqual(Object.keys(b).sort(),['configRef','createIntentId','expectedOwnerId','name']);assert.equal(b.expectedOwnerId,owner);
    const prior=intents.get(b.createIntentId);
    if(prior){assert.equal(b.name,prior.initial);return json({registrationId:prior.id,name:prior.initial,nameVersion:1,draftVersion:0,replayed:true});}
    const mode=nextCreate;nextCreate='';
    if(mode==='noWrite')return json({error:'registration_name_duplicate',noWrite:true,createIntentId:b.createIntentId},409);
    if(mode==='generic')return json({error:'registration_name_duplicate'},409);
    const id=rows.size?registrationId2:registrationId;const r={id,name:b.name,initial:b.name,nameVersion:1,draft:null};rows.set(id,r);intents.set(b.createIntentId,r);
    if(mode==='lost')return json({error:'fictional_lost_ack'},503);
    return json({registrationId:id,name:b.name,nameVersion:1,draftVersion:0,replayed:false},201);
   }
   const renameId=p.startsWith(base+'/')&&p.endsWith('/name')?p.slice(base.length+1,-5):null;
   if(renameId&&m==='POST'){
    const r=rows.get(renameId),b=req.postDataJSON();calls.push({m,p,b});assert.deepEqual(Object.keys(b).sort(),['configRef','expectedNameVersion','expectedOwnerId','name']);
    assert.equal(b.expectedOwnerId,owner);if(!r)return json({},404);if(b.expectedNameVersion!==r.nameVersion)return json({error:'registration_name_version_changed'},409);
    r.name=b.name;r.nameVersion++;return json(desc(r));
   }
   if(p.startsWith(singular)){
    const r=rows.get(p.slice(singular.length));if(!r)return json({},404);
    if(m==='GET'){calls.push({m,p});return json(full(r));}
    if(m==='POST'){
     const b=req.postDataJSON();calls.push({m,p,b});assert.deepEqual(Object.keys(b).sort(),['capacity','configRef','expectedOwnerId','expectedVersion','registrationDeadlineMs','ticketMinor']);assert.equal(b.expectedOwnerId,owner);
     if(b.expectedVersion!==(r.draft?.version??0))return json({error:'registration_draft_version_changed'},409);
     r.draft={version:b.expectedVersion+1,state:'draft-disabled',configRef:b.configRef,currency:limits.currency,precision:limits.precision,ticketMinor:b.ticketMinor,feeMinor:limits.feeMinor,feePayer:limits.feePayer,feeBasis:limits.feeBasis,capacity:b.capacity,quantityLimit:limits.quantityLimit,reservationTtlMs:limits.reservationTtlMs,registrationDeadlineMs:b.registrationDeadlineMs,createdAt:Date.now()};return json(full(r));
    }
   }
   unexpected.push(m+' '+p);return json({},404);
  }
  if(m!=='GET'||(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|razorpay-test-checkout\.js|design-copy\.js|customer-planning\.js|customer-registration-drafts\.js|customer-registration-presentation\.js)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(p)))return route.abort();
  const dir=cached&&p==='/app/'?oldDist:dist;let file=resolve(dir,'.'+p);if(!file.startsWith(dir+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});}catch{return route.abort();}
 });
 await page.goto(origin+'/app/?invitation='+ids[0]);await expect(page.locator('#editor-title')).toBeVisible();
 const panel=page.locator('#customer-registration-panel');
 const button=id=>page.locator('#registration-'+id);
 return {page,panel,calls,rows,intents,errors,unexpected,base,button,status:button('drafts-status'),next:mode=>{nextCreate=mode;},
  start:()=>button('drafts-open').click(),hold:()=>{const h={started:deferred(),release:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}};
}
const posts=f=>f.calls.filter(c=>c.m==='POST');
const createName=f=>f.panel.getByLabel('New registration name');
async function createOne(f,name){await createName(f).fill(name);await f.button('create').click();}
const storage=f=>f.page.evaluate(()=>Object.entries(sessionStorage).filter(([k])=>k.startsWith('shubhavele-registration-create-v1:')));
function clean(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);}

test('disabled capability and actual older cached shell never probe registration',{timeout:45000},async t=>{
 for(const opts of [{marker:false,width:320},{cached:true,width:1440}]){
  const f=await fixture(t,opts);await expect(f.panel).toBeHidden();assert.deepEqual(f.calls,[]);clean(f);
 }
});
test('explicit named draft, currency/deadline/fee and versioned rename remain disabled',{timeout:90000},async t=>{
 const f=await fixture(t,{width:390});await expect(f.panel).toBeVisible();assert.deepEqual(f.calls,[]);
 await f.start();await expect(createName(f)).toBeEnabled();assert.equal(posts(f).length,0);
 await createOne(f,'Fictional workshop');await expect(f.button('open-confirmed')).toBeVisible();assert.equal(posts(f).length,1);
 await f.button('open-confirmed').click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional workshop');
 await expect(f.panel.locator('#registration-fees')).toContainText('INR 0.50 per registration · paid by organizer');await expect(f.panel.getByLabel('Registration deadline (UTC)')).toHaveValue('');
 await expect(f.button('terms-save')).toBeDisabled();
 const price=f.panel.getByLabel('Ticket price (INR)'),capacity=f.panel.getByLabel('Capacity',{exact:true}),deadline=f.panel.getByLabel('Registration deadline (UTC)');
 const date=new Date(Date.now()+86400000);date.setUTCSeconds(0,0);const utc=date.toISOString().slice(0,16);
 await price.fill('12.345');await capacity.fill('3');await deadline.fill(utc);await expect(f.button('terms-save')).toBeDisabled();
 await price.fill('12.34');await capacity.fill('1');await expect(f.button('terms-save')).toBeDisabled();
 await capacity.fill('3');await expect(f.button('terms-save')).toBeEnabled();
 if(process.env.REGISTRATION_CAPTURES){await f.panel.locator('#registration-terms-limits').scrollIntoViewIfNeeded();await f.page.screenshot({path:resolve(process.env.REGISTRATION_CAPTURES,'draft-terms-390.png')});}
 await f.button('terms-save').click();await expect(f.status).toContainText('Terms saved. Registration remains disabled');
 const sent=posts(f).at(-1).b;assert.equal(sent.ticketMinor,1234);assert.equal(sent.capacity,3);assert.equal(sent.registrationDeadlineMs,date.getTime());assert.equal(sent.expectedVersion,0);
 await f.panel.getByLabel('Registration name',{exact:true}).fill('Fictional renamed workshop');await f.button('name-save').click();await expect(f.status).toContainText('Name saved');assert.equal(posts(f).at(-1).b.expectedNameVersion,1);
 assert.equal(f.rows.get(registrationId).draft.version,1);assert.equal(f.rows.get(registrationId).nameVersion,2);
 await createOne(f,'Fictional concert');await expect(f.button('open-confirmed')).toBeVisible();await f.button('open-confirmed').click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional concert');await expect(price).toHaveValue('');
 assert.equal(f.rows.size,2);await expect(f.panel).not.toContainText(registrationId);await expect(f.panel).not.toContainText(registrationId2);await expect(f.panel.getByText('Registration disabled',{exact:true})).toBeVisible();
 clean(f);
});
test('lost create acknowledgement recovers from opaque intent after reload without name persistence or resend',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});await f.start();await expect(createName(f)).toBeEnabled();
 f.next('lost');await createOne(f,'Fictional private workshop');await expect(f.status).toContainText('Could not confirm creation');
 const pending=await storage(f);assert.equal(pending.length,1);assert.match(pending[0][1],/^[a-f0-9-]{36}$/);assert.ok(!JSON.stringify(pending).includes('Fictional private workshop'));assert.equal(posts(f).length,1);
 await f.page.reload();await expect(f.button('check-create')).toBeVisible();await expect(f.button('retry-create')).toBeHidden();
 assert.equal(posts(f).length,1);assert.equal(f.rows.size,1);
 await f.button('check-create').click();await expect(f.status).toContainText('confirmed');assert.equal(f.calls.at(-1).key,pending[0][1]);assert.deepEqual(await storage(f),[]);
 await f.button('open-confirmed').click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional private workshop');assert.equal(posts(f).length,1);clean(f);
});
test('only first exact no-write clears; ambiguous prior remains pending even if later exact marker or missing receipt',{timeout:60000},async t=>{
 const f=await fixture(t,{width:320});await f.start();await expect(createName(f)).toBeEnabled();
 f.next('noWrite');await createOne(f,'Fictional duplicate');await expect(f.status).toContainText('This request did not create a draft');assert.deepEqual(await storage(f),[]);
 await f.start();await expect(createName(f)).toBeEnabled();
 f.next('generic');await createOne(f,'Fictional uncertain');await expect(f.status).toContainText('Could not confirm creation');const pending=await storage(f);assert.equal(pending.length,1);
 f.next('noWrite');await f.button('retry-create').click();await expect(f.status).toContainText('Could not confirm creation');assert.deepEqual(await storage(f),pending);assert.deepEqual(posts(f)[1].b,posts(f)[2].b);
 await f.button('check-create').click();await expect(f.status).toContainText('does not prove no draft was created');assert.deepEqual(await storage(f),pending);assert.equal(f.rows.size,0);assert.equal(posts(f).length,3);clean(f);
});
test('stale name CAS preserves staged values and late list cannot repaint another invitation',{timeout:60000},async t=>{
 const f=await fixture(t,{width:320});await f.start();await expect(createName(f)).toBeEnabled();await createOne(f,'Fictional named event');
 await f.button('open-confirmed').click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional named event');
 await f.panel.getByLabel('Registration name',{exact:true}).fill('Fictional staged rename');
 const row=f.rows.get(registrationId);row.name='Fictional newer name';row.nameVersion++;
 await f.button('name-save').click();await expect(f.status).toContainText('Could not confirm the name change');
 await f.button('check').click();await expect(f.status).toContainText('Saved registration changed');await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional staged rename');await expect(f.button('name-save')).toBeDisabled();
 f.page.once('dialog',d=>d.accept());await f.button('discard').click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional newer name');
 const h=f.hold();await f.button('drafts-open').click();await h.started.promise;
 try{await f.page.getByRole('button',{name:'Second invitation',exact:true}).click();await expect(f.panel).toBeHidden();}finally{h.release.resolve();}
 await expect(f.button('drafts-list')).toBeEmpty();clean(f);
});
