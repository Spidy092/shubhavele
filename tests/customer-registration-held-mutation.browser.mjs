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
 let nextCreate='',hold=null,heldMutation=null;
 const deadline=Date.now()+86400000;
 rows.set(registrationId,{id:registrationId,name:'Fictional saved registration',initial:'Fictional saved registration',nameVersion:1,draft:{version:1,state:'draft-disabled',configRef:config,currency:limits.currency,precision:limits.precision,ticketMinor:1234,feeMinor:limits.feeMinor,feePayer:limits.feePayer,feeBasis:limits.feeBasis,capacity:3,quantityLimit:limits.quantityLimit,reservationTtlMs:limits.reservationTtlMs,registrationDeadlineMs:deadline,createdAt:Date.now()}});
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
    if(heldMutation){const h=heldMutation;heldMutation=null;h.started.resolve();await h.release.promise;if(h.mode==='fail')return json({error:'fictional_failure'},503);}
    r.name=b.name;r.nameVersion++;return json(desc(r));
   }
   if(p.startsWith(singular)){
    const r=rows.get(p.slice(singular.length));if(!r)return json({},404);
    if(m==='GET'){calls.push({m,p});return json(full(r));}
    if(m==='POST'){
     const b=req.postDataJSON();calls.push({m,p,b});assert.deepEqual(Object.keys(b).sort(),['capacity','configRef','expectedOwnerId','expectedVersion','registrationDeadlineMs','ticketMinor']);assert.equal(b.expectedOwnerId,owner);
     if(b.expectedVersion!==(r.draft?.version??0))return json({error:'registration_draft_version_changed'},409);
     if(heldMutation){const h=heldMutation;heldMutation=null;h.started.resolve();await h.release.promise;if(h.mode==='fail')return json({error:'fictional_failure'},503);}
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
  holdMutation:mode=>{const h={mode,started:deferred(),release:deferred()};heldMutation=h;t.after(()=>h.release.resolve());return h;},
  start:()=>button('drafts-open').click(),hold:()=>{const h={started:deferred(),release:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}};
}
const posts=f=>f.calls.filter(c=>c.m==='POST');
const createName=f=>f.panel.getByLabel('New registration name');
async function createOne(f,name){await createName(f).fill(name);await f.button('create').click();}
const storage=f=>f.page.evaluate(()=>Object.entries(sessionStorage).filter(([k])=>k.startsWith('shubhavele-registration-create-v1:')));
function clean(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);}


async function openSaved(f,name='Fictional saved registration'){
 await f.start();await f.panel.getByRole('button',{name:'Open '+name+' · draft 1',exact:true}).click();
 await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue(name);
}
// Wait for the actual existing 10-second UI timeout, not a changed clock.
// The held fetch itself is not aborted and must keep the write lease active.
async function timedOut(f){await expect(f.status).toContainText('The earlier request is still pending.',{timeout:20000});}
test('Held rename survives old-result Check, then late ACK cannot repaint another invitation',{timeout:90000},async t=>{
 const f=await fixture(t);await openSaved(f);const name=f.panel.getByLabel('Registration name',{exact:true}),h=f.holdMutation('accept');
 await name.fill('Fictional staged rename');await f.button('name-save').click();await h.started.promise;
 try{
  await timedOut(f);await expect(f.button('check')).toBeEnabled();
  await f.button('check').click();await expect(f.status).toContainText('An earlier request is still pending; no new change can be sent.');
  await expect(name).toHaveValue('Fictional staged rename');await expect(f.button('name-save')).toBeDisabled();
  assert.equal(posts(f).length,1);assert.equal(f.rows.get(registrationId).name,'Fictional saved registration');
  assert.deepEqual(posts(f)[0].b,{name:'Fictional staged rename',expectedNameVersion:1,configRef:config,expectedOwnerId:owner});
  f.page.on('dialog',d=>d.accept());
  await f.page.getByRole('button',{name:'Second invitation',exact:true}).click();await expect(f.panel).toBeHidden();
  const done=f.page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/name'));
  h.release.resolve();assert.equal((await done).status(),200);
  await f.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await expect(f.panel).toBeHidden();assert.equal(posts(f).length,1);
  await f.page.getByRole('button',{name:'Organizer invitation',exact:true}).click();await expect(f.panel).toBeVisible();
  await openSaved(f,'Fictional staged rename');assert.equal(f.rows.get(registrationId).nameVersion,2);
  await expect(f.button('name-save')).toBeDisabled();assert.equal(posts(f).length,1);
 }finally{h.release.resolve();}
 clean(f);
});
test('Held terms save with late failure preserves old committed version and blocks duplicate request',{timeout:90000},async t=>{
 const f=await fixture(t);await openSaved(f);const price=f.panel.getByLabel('Ticket price (INR)'),h=f.holdMutation('fail');
 const original=structuredClone(f.rows.get(registrationId).draft);
 await price.fill('23.45');await f.button('terms-save').click();await h.started.promise;
 try{
  await timedOut(f);await f.button('check').click();await expect(f.status).toContainText('An earlier request is still pending; no new change can be sent.');
  await expect(price).toHaveValue('23.45');await expect(f.button('terms-save')).toBeDisabled();
  assert.equal(posts(f).length,1);assert.equal(posts(f)[0].b.ticketMinor,2345);assert.equal(posts(f)[0].b.expectedVersion,1);
  assert.deepEqual(f.rows.get(registrationId).draft,original);
  const done=f.page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(registrationId));
  h.release.resolve();assert.equal((await done).status(),503);
  await expect(f.status).toContainText('The earlier request settled. Explicitly check');
  await expect(f.button('terms-save')).toBeDisabled();await expect(f.status).not.toContainText('Terms saved');
  await f.button('check').click();await expect(f.status).toContainText('Current disabled draft loaded');
  await expect(price).toHaveValue('23.45');await expect(f.button('terms-save')).toBeEnabled();
  assert.equal(posts(f).length,1);assert.deepEqual(f.rows.get(registrationId).draft,original);
 }finally{h.release.resolve();}
 clean(f);
});
