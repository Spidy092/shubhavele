import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Genuine local native owner and exact compiled Customer interface, with
// server-only fictional policy fixture. No actual merchant, ticket, admission,
// payment, RSVP, recipient, external network or production configuration.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const api=id=>'/api/invitations/'+id;
const names=id=>api(id)+'/registration-drafts';
const terms=(id,r)=>api(id)+'/registration-draft/'+r;
const excluded=['event_registration_offer_versions','event_registration_reservations','revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];
const firstName='Fictional morning registration',secondName='Fictional evening registration',renamed='Fictional revised evening';

test('actual local native organizer deadline zone, legacy UTC and deliberate DST occurrence',{timeout:240000},async t=>{
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:`import {createApp} from './workers/application/index.mjs';
 export default {fetch(req,env,ctx){return createApp(env.POLICY_READ?{eventRegistrationDraftReadPolicy:async args=>{
 const r=await env.POLICY_READ.fetch('https://settings-fixture.invalid/current',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('fixture settings unavailable');return r.json();}}:{}).fetch(req,env,ctx)}};`,resolveDir:root,sourcefile:'fixture-entry.mjs'},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 let p={enabled:true,revision:1,recordedAt:1,currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:17,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:3650*86400000,nameLimit:60,maxEvents:3,allowDuplicateNames:false},policyReads=0;
 const update=values=>{p={...p,...values,revision:p.revision+1,recordedAt:Date.now()}};
 const fixturePolicy=async req=>{
  assert.equal(new URL(req.url).hostname,'settings-fixture.invalid');assert.equal(req.method,'POST');
  const input=await req.json();assert.deepEqual(Object.keys(input),['requestReceivedAt']);assert.ok(Number.isSafeInteger(input.requestReceivedAt));
  policyReads++;return Response.json({...p,observedAt:Date.now()});
 };
 const egress=[],spec=(name,bindings,producer)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
  d1Databases:{DB:'registration-native-db'},r2Buckets:{DRAFTS:'registration-native-drafts',PUBLISHED_HTML:'registration-native-live',PUBLIC_ASSETS:'registration-native-assets'},
  ...(producer?{serviceBindings:{POLICY_READ:fixturePolicy}}:{}),outboundService:'deny'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[spec('off',base,true),spec('no-producer',{...base,EVENT_REGISTRATION_DRAFT_LOCAL:'true'},false),spec('on',{...base,EVENT_REGISTRATION_DRAFT_LOCAL:'true'},true),spec('zone',{...base,EVENT_REGISTRATION_DRAFT_LOCAL:'true',EVENT_REGISTRATION_DEADLINE_ZONE_LOCAL:'true'},true),{
  name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
  serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}
 }]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const off=await runtime.getWorker('off'),noProducer=await runtime.getWorker('no-producer'),on=await runtime.getWorker('on'),zone=await runtime.getWorker('zone'),db=await runtime.getD1Database('DB','on');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 for(const name of ['0001.sql','0002_offer_drafts.sql','0003_named_drafts.sql']){
  const sql=await readFile(resolve(root,'workers/application/optional-migrations/event-registration',name),'utf8');
  await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(res,status)=>{assert.equal(res.status,status,await res.clone().text());return res.json()};
 const send=(worker,cookie,path,method='GET',body)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const one=(q,...a)=>db.prepare(q).bind(...a).first(),all=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
 const count=async table=>(await one('SELECT count(*) n FROM '+table)).n;
 const inviteRow=id=>one('SELECT * FROM invitations WHERE id=?',id);
 async function account(label){
  const email='fictional-registration-'+label+'@example.invalid',password='Fictional-'+randomBytes(24).toString('hex');
  await json(await send(on,null,'/api/auth/sign-up/email','POST',{name:'Fictional registration '+label,email,password}),200);
  const mail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));
  assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const auth=await send(on,null,'/api/auth/sign-in/email','POST',{email,password});
  const cookie=auth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(auth,200);
  const owner=(await json(await send(on,cookie,'/api/auth/get-session?disableCookieCache=true'),200)).user;assert.equal(owner.emailVerified,true);
  return {owner,cookie};
 }
 const a=await account('one'),foreign=await account('two');assert.notEqual(a.owner.id,foreign.owner.id);
 const own=(path,method='GET',body,worker=on)=>send(worker,a.cookie,path,method,body);
 async function create(title){
  const i=await json(await own('/api/invitations','POST',{templateId:'naadu'}),201);
  return json(await own(api(i.id),'PUT',{version:i.version,draft:{...i.draft,title}}),200);
 }
 const inv=await create('Fictional ordinary registration host'),other=await create('Fictional unrelated own invitation');
 const originalRows=await Promise.all([inviteRow(inv.id),inviteRow(other.id)]);
 const baseline=await Promise.all(excluded.map(count));assert.deepEqual(baseline,excluded.map(()=>0));
 assert.equal((await json(await own(api(inv.id),'GET',undefined,off),200)).registrationDraft,undefined);
 assert.equal((await json(await own(api(inv.id),'GET',undefined,noProducer),200)).registrationDraft,undefined);
 assert.equal((await own(names(inv.id),'GET',undefined,off)).status,404);assert.equal((await own(names(inv.id),'GET',undefined,noProducer)).status,404);
 const current=(await json(await own(api(inv.id)),200)).registrationDraft;assert.equal(current.registrationEnabled,false);assert.equal(current.limits.allowDuplicateNames,false);
 assert.equal((await send(on,foreign.cookie,names(inv.id))).status,404);
 assert.equal(await count('event_registration_named_ids'),0);


 // Use the actual pre-zone verified route to create one legacy saved UTC row;
 // then install exactly the additive review schema in this disposable D1.
 const legacyMs=Date.parse('2030-10-01T10:20:30.456Z');
 const named=await json(await own(names(inv.id),'POST',{name:firstName,configRef:current.configRef,createIntentId:randomUUID(),expectedOwnerId:a.owner.id}),201);
 const key=named.registrationId,path=terms(inv.id,key);
 const pre=await json(await own(path),200);
 const legacyBody={configRef:pre.configRef,expectedVersion:0,ticketMinor:1234,capacity:5,registrationDeadlineMs:legacyMs,expectedOwnerId:a.owner.id};
 const legacy=await json(await own(path,'POST',legacyBody),200);
 assert.equal(legacy.version,1);assert.equal(legacy.draft.registrationDeadlineMs,legacyMs);assert.equal(legacy.draft.deadlineZone,undefined);
 const oldRow=await one('SELECT * FROM event_registration_offer_draft_versions WHERE invitation_id=? AND event_key=? AND version=1',inv.id,key);
 assert.equal((await own(path,'GET',undefined,zone)).status,503);
 const sql=await readFile(resolve(root,'workers/application/optional-migrations/event-registration/0004_deadline_zone.sql'),'utf8');
 await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const legacyZone=await json(await own(path,'GET',undefined,zone),200);
 assert.equal(legacyZone.deadlineZoneAvailable,true);assert.equal(legacyZone.draft.registrationDeadlineMs,legacyMs);assert.equal(legacyZone.draft.deadlineZone,undefined);
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 let active=zone;const posts=[],reads=[],unexpected=[],pageErrors=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});t.after(()=>ctx.close());
 const i=a.cookie.indexOf('=');await ctx.addCookies([{name:a.cookie.slice(0,i),value:a.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const registrationPath=u=>u.pathname===names(inv.id)||u.pathname===path;
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'&&!(method==='POST'&&u.pathname===path)){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await active.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(registrationPath(u)){const result=JSON.parse(body);if(method==='GET')reads.push({path:u.pathname,status:res.status,result});else posts.push({request:r.postDataJSON(),status:res.status,result});}
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file})}
  catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const l=id=>page.locator('#'+id),open=l('registration-drafts-open'),deadline=l('registration-deadline'),choose=l('registration-zone-select'),search=l('registration-zone-search'),checkZone=l('registration-zone-check'),result=l('registration-zone-result'),preview=l('registration-zone-preview'),save=l('registration-terms-save'),saved=l('registration-saved-terms'),status=l('registration-drafts-status'),capacity=l('registration-capacity');
 const ready=async()=>{await page.goto(origin+'/app/?invitation='+inv.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(inv.draft.title);await open.click();await page.getByRole('button',{name:new RegExp('^Open '+firstName+' · draft ')}).click();await expect(l('registration-detail-heading')).toHaveText(firstName)};
 const saveViaBrowser=async expected=>{const rsp=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='POST');await save.click();assert.equal((await rsp).status(),expected)};
 await ready();await expect(saved).toContainText('Legacy UTC only; event time zone unknown.');
 await expect(choose).toHaveValue('');await expect(save).toBeDisabled();assert.equal(posts.length,0);
 await search.fill('America/New_York');await choose.selectOption('America/New_York');
 await expect(result).toContainText('existing UTC instant is preserved');await expect(preview).toContainText('2030');
 await expect(save).toBeEnabled();await saveViaBrowser(200);await expect(status).toContainText('Terms saved. Registration remains disabled.');
 const preserved=posts.at(-1);assert.equal(preserved.request.registrationDeadlineMs,legacyMs);
 assert.deepEqual(preserved.request.deadlineZone,{contract:'registration-deadline-zone/v1',localDateTime:'2030-10-01T06:20:30.456',timeZone:'America/New_York',offsetMinutes:-240,registrationDeadlineMs:legacyMs});
 assert.deepEqual(preserved.result.draft.deadlineZone,preserved.request.deadlineZone);
 // Spring gap and fall fold must not produce a save until explicitly resolved.
 await deadline.fill('2030-03-10T02:30');await checkZone.click();await expect(result).toContainText('does not exist');await expect(save).toBeDisabled();assert.equal(posts.length,1);
 await deadline.fill('2030-11-03T01:30');await checkZone.click();await expect(result).toContainText('occurs more than once');await expect(save).toBeDisabled();
 const options=l('registration-zone-options').getByRole('radio');await expect(options).toHaveCount(2);assert.equal(await options.nth(0).isChecked(),false);assert.equal(await options.nth(1).isChecked(),false);
 await options.nth(1).check();await expect(result).toContainText('Selected this occurrence');await expect(save).toBeEnabled();
 await saveViaBrowser(200);await expect(status).toContainText('Terms saved. Registration remains disabled.');
 const folded=posts.at(-1),epoch=Date.parse('2030-11-03T06:30:00.000Z'),exact={contract:'registration-deadline-zone/v1',localDateTime:'2030-11-03T01:30:00.000',timeZone:'America/New_York',offsetMinutes:-300,registrationDeadlineMs:epoch};
 assert.deepEqual(folded.request.deadlineZone,exact);assert.equal(folded.request.registrationDeadlineMs,epoch);assert.equal(folded.result.version,3);assert.equal(folded.result.draft.deadlineZoneStatus,'stored');assert.deepEqual(folded.result.draft.deadlineZone,exact);
 await ready();await expect(choose).toHaveValue('America/New_York');await expect(saved).toContainText('America/New_York');assert.equal(Date.parse((await deadline.inputValue())+'Z'),Date.parse(exact.localDateTime+'Z'));
 const fresh=reads.filter(x=>x.path===path).at(-1);assert.equal(fresh.result.version,3);assert.deepEqual(fresh.result.draft.deadlineZone,exact);
 // Another deliberate native save advances the same version, so the stale UI
 // must not overwrite it. No second browser or hidden auto-write.
 const advanced=await json(await own(path,'POST',{...folded.request,expectedVersion:3,capacity:6},zone),200);
 assert.equal(advanced.version,4);
 await capacity.fill('7');await saveViaBrowser(409);await expect(status).toContainText('Check current saved data');
 assert.equal(posts.at(-1).request.expectedVersion,3);assert.equal(posts.at(-1).status,409);
 page.once('dialog',d=>d.accept());await ready();await expect(capacity).toHaveValue('6');assert.equal(reads.filter(x=>x.path===path).at(-1).result.version,4);
 assert.equal((await send(zone,foreign.cookie,path)).status,404);
 active=on;await ready();await expect(saved).toContainText('America/New_York');await expect(save).toBeDisabled();await expect(deadline).toBeDisabled();await expect(l('registration-deadline-help')).toContainText('unchanged');
 assert.equal((await own(path,'POST',{...legacyBody,expectedVersion:4})).status,409);
 const rows=await all('SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 assert.equal(rows.length,4);assert.deepEqual(Object.fromEntries(Object.keys(oldRow).map(k=>[k,rows[0][k]])),oldRow);
 assert.ok(['deadline_zone_contract','deadline_local_datetime','deadline_time_zone','deadline_offset_minutes'].every(k=>rows[0][k]===null));
 for(const [idx,receipt] of [[1,preserved.request.deadlineZone],[2,exact],[3,exact]]){assert.equal(rows[idx].deadline_zone_contract,receipt.contract);assert.equal(rows[idx].deadline_local_datetime,receipt.localDateTime);assert.equal(rows[idx].deadline_time_zone,receipt.timeZone);assert.equal(rows[idx].deadline_offset_minutes,receipt.offsetMinutes);assert.equal(rows[idx].registration_deadline_ms,receipt.registrationDeadlineMs);assert.equal(rows[idx].state,'draft-disabled')}
 assert.equal(rows[3].capacity,6);assert.equal(posts.length,3);assert.equal(await count('event_registration_named_ids'),1);assert.equal(await count('event_registration_name_versions'),1);
 assert.deepEqual(await Promise.all([inviteRow(inv.id),inviteRow(other.id)]),originalRows);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual native legacy UTC preserved; explicit event zone distinct from browser timezone, spring gap rejected, fold requires occurrence and exact persisted local/offset/instant; stale saved version rejected and actual reload confirmed; flag-off zoned read-only; source and financial/guest/publication rows unchanged.');
});
