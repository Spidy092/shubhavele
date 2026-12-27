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
const baseCap={available:true,state:'draft-disabled',registrationEnabled:false,configRef:config,limits:{...limits,maxDeadlineHorizonMs:3*366*86400000}};
const template='classic-ivory',dto=i=>({id:ids[i],templateId:template,version:1,draft:{templateId:template,title:i?'Second invitation':'Organizer invitation',sections:[]}});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>browser?.close());
async function fixture(t,{marker=true,cached=false,width=390,zoneAvailable=true,stored=null}={}){
 const cap={...baseCap,...(zoneAvailable?{deadlineZoneAvailable:true}:{})};
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',timezoneId:'America/Los_Angeles'});t.after(()=>context.close());
 assert.ok(!cached||oldDist,'exact prior shell required');
 const page=await context.newPage(),calls=[],unexpected=[],errors=[],rows=new Map(),intents=new Map();
 let nextCreate='',hold=null;
 rows.set(registrationId,{id:registrationId,name:'Fictional zoned event',initial:'Fictional zoned event',nameVersion:1,draft:stored});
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
     const b=req.postDataJSON();calls.push({m,p,b});assert.deepEqual(Object.keys(b).sort(),['capacity','configRef',...(zoneAvailable?['deadlineZone']:[]),'expectedOwnerId','expectedVersion','registrationDeadlineMs','ticketMinor']);assert.equal(b.expectedOwnerId,owner);
     if(zoneAvailable)assert.equal(b.deadlineZone.registrationDeadlineMs,b.registrationDeadlineMs);
     if(b.expectedVersion!==(r.draft?.version??0))return json({error:'registration_draft_version_changed'},409);
     r.draft={version:b.expectedVersion+1,state:'draft-disabled',configRef:b.configRef,currency:limits.currency,precision:limits.precision,ticketMinor:b.ticketMinor,feeMinor:limits.feeMinor,feePayer:limits.feePayer,feeBasis:limits.feeBasis,capacity:b.capacity,quantityLimit:limits.quantityLimit,reservationTtlMs:limits.reservationTtlMs,registrationDeadlineMs:b.registrationDeadlineMs,createdAt:Date.now(),...(zoneAvailable?{deadlineZone:b.deadlineZone,deadlineZoneStatus:'stored'}:{})};return json(full(r));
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

function clean(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);}


const yr=new Date().getUTCFullYear()+1;
const day=(month,nth)=>1+(7-new Date(Date.UTC(yr,month-1,1)).getUTCDay())%7+7*(nth-1);
const two=n=>String(n).padStart(2,'0');
const spring=String(yr)+'-03-'+two(day(3,2))+'T02:30';
const fall=String(yr)+'-11-'+two(day(11,1))+'T01:30';
const jan=String(yr)+'-01-15T17:00';
const janUTC=Date.UTC(yr,0,15,11,30);
const priorUTC=Date.UTC(yr,0,15,16,30);
const tuple=(local,timeZone,offsetMinutes,registrationDeadlineMs)=>({contract:'registration-deadline-zone/v1',localDateTime:local,timeZone,offsetMinutes,registrationDeadlineMs});
const saved=(ms,z=null,status='stored')=>({version:1,state:'draft-disabled',configRef:config,currency:limits.currency,precision:limits.precision,ticketMinor:1234,feeMinor:limits.feeMinor,feePayer:limits.feePayer,feeBasis:limits.feeBasis,capacity:3,quantityLimit:limits.quantityLimit,reservationTtlMs:limits.reservationTtlMs,registrationDeadlineMs:ms,createdAt:Date.now(),...(z?{deadlineZone:z,deadlineZoneStatus:status}:{})});
async function openNamed(f){
 await f.start();await f.panel.getByRole('button',{name:'Open Fictional zoned event · draft 1',exact:true}).click();await expect(f.panel.getByLabel('Registration name',{exact:true})).toHaveValue('Fictional zoned event');
}
const controls=f=>({zone:f.button('zone-select'),search:f.button('zone-search'),local:f.button('deadline'),check:f.button('zone-check'),result:f.button('zone-result'),preview:f.button('zone-preview'),save:f.button('terms-save')});
async function fillPrice(f){await f.panel.getByLabel('Ticket price (INR)').fill('12.34');await f.panel.getByLabel('Capacity',{exact:true}).fill('3');}
async function selectZone(f,z){const c=controls(f);await c.search.fill(z);await c.zone.selectOption(z);await expect(c.zone).toHaveValue(z);}
async function fit(f){assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'viewport must not overflow');}

test('explicit IANA zone and checked local instant, preserve instant when zone changes; no device default',{timeout:90000},async t=>{
 const f=await fixture(t,{width:390});await openNamed(f);const c=controls(f);
 assert.equal(await f.page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),'America/Los_Angeles');
 await expect(c.zone).toHaveValue('');await expect(c.local).toHaveValue('');await expect(c.local).toBeDisabled();await expect(c.save).toBeDisabled();
 await fillPrice(f);
 await c.search.fill('NoSuch/UnmatchedZone');await expect(f.button('zone-search-status')).toBeVisible();await expect(f.button('zone-search-status')).toContainText('No matching time zones');
 await expect(c.search).toHaveAttribute('aria-describedby','registration-zone-search-status');
 await selectZone(f,'Asia/Kolkata');await expect(f.button('zone-search-status')).toBeHidden();await c.local.fill(jan);await expect(c.save).toBeDisabled();await c.check.click();
 await expect(c.preview).toContainText('Asia/Kolkata (UTC+05:30)');await expect(c.preview).toContainText(new Date(janUTC).toISOString());await expect(c.save).toBeEnabled();assert.equal(posts(f).length,0);
 // A zone change of a resolved deadline preserves the same exact instant.
 await selectZone(f,'UTC');await expect(c.result).toContainText('existing UTC instant is preserved');await expect(c.local).toHaveValue(String(yr)+'-01-15T11:30');
 await expect(c.preview).toContainText(new Date(janUTC).toISOString());assert.equal(posts(f).length,0);
 await c.save.click();await expect(f.status).toContainText('Terms saved. Registration remains disabled');
 assert.deepEqual(posts(f)[0].b.deadlineZone,tuple(String(yr)+'-01-15T11:30:00.000','UTC',0,janUTC));assert.equal(posts(f)[0].b.registrationDeadlineMs,janUTC);
 await fit(f);clean(f);
});
test('local DST gap is blocked, fold requires exact explicit accessible occurrence',{timeout:90000},async t=>{
 const f=await fixture(t,{width:320});await openNamed(f);const c=controls(f);await fillPrice(f);await selectZone(f,'America/New_York');
 await c.local.fill(spring);await expect(c.local).not.toHaveAttribute('aria-invalid','true');
 await c.check.click();await expect(c.result).toContainText('does not exist');await expect(c.local).toHaveAttribute('aria-invalid','true');
 await expect(c.local).toHaveAttribute('aria-describedby','registration-deadline-help registration-zone-result');await expect(c.save).toBeDisabled();assert.equal(posts(f).length,0);
 await c.local.fill(fall);await expect(c.local).not.toHaveAttribute('aria-invalid','true');await c.check.click();await expect(c.result).toContainText('occurs more than once');await expect(c.local).not.toHaveAttribute('aria-invalid','true');
 const radios=f.panel.getByRole('radio');await expect(radios).toHaveCount(2);await expect(radios.nth(0)).not.toBeChecked();await expect(radios.nth(1)).not.toBeChecked();await expect(c.save).toBeDisabled();
 await radios.nth(1).focus();await radios.nth(1).press('Space');await expect(radios.nth(1)).toBeChecked();await expect(radios.nth(1)).toBeFocused();
 const instant=Date.UTC(yr,10,day(11,1),6,30);
 await expect(c.preview).toContainText('America/New_York (UTC−05:00)');await expect(c.preview).toContainText(new Date(instant).toISOString());
 await expect(c.save).toBeEnabled();
 if(process.env.REGISTRATION_CAPTURES){await f.button('zone-fold').scrollIntoViewIfNeeded();await f.page.screenshot({path:resolve(process.env.REGISTRATION_CAPTURES,'fold-320.png')});}
 await fit(f);await c.save.click();await expect(f.status).toContainText('Terms saved');
 assert.deepEqual(posts(f)[0].b.deadlineZone,tuple(fall+':00.000','America/New_York',-300,instant));clean(f);
});
test('legacy UTC stays exact until explicit zone adoption; no guessed zone or implicit change',{timeout:60000},async t=>{
 const f=await fixture(t,{width:360,stored:saved(priorUTC)});await openNamed(f);const c=controls(f);
 await expect(f.button('saved-terms')).toContainText('Legacy UTC only; event time zone unknown');await expect(f.button('saved-terms')).toContainText(new Date(priorUTC).toISOString());
 await expect(c.zone).toHaveValue('');await expect(c.local).toBeDisabled();
 await f.panel.getByLabel('Ticket price (INR)').fill('12.35');await expect(c.save).toBeDisabled();
 await selectZone(f,'Asia/Kolkata');await expect(c.preview).toContainText(new Date(priorUTC).toISOString());await expect(c.result).toContainText('existing UTC instant is preserved');assert.equal(posts(f).length,0);
 await c.save.click();await expect(f.status).toContainText('Terms saved');assert.equal(posts(f)[0].b.registrationDeadlineMs,priorUTC);assert.equal(posts(f)[0].b.deadlineZone.timeZone,'Asia/Kolkata');await fit(f);clean(f);
});
test('capability off preserves old UTC-only mode or makes already zoned terms read-only; old shell cannot erase saved zone',{timeout:90000},async t=>{
 const zoned=saved(janUTC,tuple(String(yr)+'-01-15T17:00:00.000','Asia/Kolkata',330,janUTC));
 for(const opts of [{width:768,zoneAvailable:false,stored:saved(priorUTC)},{width:768,zoneAvailable:false,stored:zoned},{width:1440,cached:true,zoneAvailable:true,stored:zoned}]){
  const f=await fixture(t,opts);await openNamed(f);const c=controls(f);await expect(c.zone).toBeHidden();
  if(opts.stored.deadlineZone){await expect(f.button('saved-terms')).toContainText('Asia/Kolkata');await expect(f.button('saved-terms')).toContainText(new Date(janUTC).toISOString());await expect(c.local).toBeDisabled();await expect(c.save).toBeDisabled();if(opts.cached)await expect(c.local).toHaveValue('');}
  else{await expect(c.local).toBeEnabled();await expect(f.panel.getByLabel('Registration deadline (UTC)')).toBeVisible();await f.panel.getByLabel('Ticket price (INR)').fill('12.35');await c.save.click();await expect(f.status).toContainText('Terms saved');assert.ok(!Object.hasOwn(posts(f)[0].b,'deadlineZone'));assert.equal(posts(f)[0].b.registrationDeadlineMs,priorUTC);}
  await fit(f);clean(f);
 }
});
test('stored rules warning preserves original instant and requires a new deliberate local check',{timeout:60000},async t=>{
 const local=String(yr)+'-01-15T01:30:00.000',old=Date.UTC(yr,0,15,5,30),current=Date.UTC(yr,0,15,6,30);
 const f=await fixture(t,{width:390,stored:saved(old,tuple(local,'America/New_York',-240,old),'rules-changed')});await openNamed(f);const c=controls(f);
 await expect(f.button('saved-terms')).toContainText('Stored time zone rules changed');await expect(f.button('saved-terms')).toContainText(new Date(old).toISOString());await expect(c.save).toBeDisabled();
 await c.check.click();await expect(c.preview).toContainText(new Date(current).toISOString());await expect(c.save).toBeEnabled();assert.equal(posts(f).length,0);
 await c.save.click();await expect(f.status).toContainText('Terms saved');assert.equal(posts(f)[0].b.registrationDeadlineMs,current);clean(f);
});
