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

test('actual mounted disabled registration fee illustration, native policy and scope',{timeout:240000},async t=>{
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
 let browser,ctx;
 t.after(async()=>{
  let cleanupError;
  try{if(ctx)await ctx.close()}catch(error){cleanupError=error}
  try{if(browser)await browser.close()}catch(error){cleanupError??=error}
  try{await runtime.dispose()}catch(error){cleanupError??=error}
  assert.deepEqual(egress,[]);
  if(cleanupError)throw cleanupError;
 });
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

 const zoneBody={...legacyBody,expectedVersion:1,deadlineZone:{contract:'registration-deadline-zone/v1',localDateTime:'2030-10-01T10:20:30.456',timeZone:'UTC',offsetMinutes:0,registrationDeadlineMs:legacyMs}};
 const zonedReceipt=await json(await own(path,'POST',zoneBody,zone),200);
 assert.equal(zonedReceipt.version,2);
 const storedRows=await all('SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 let active=zone;const writes=[],reads=[],unexpected=[],pageErrors=[];
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 const setCookie=async account=>{await ctx.clearCookies();const i=account.cookie.indexOf('=');await ctx.addCookies([{name:account.cookie.slice(0,i),value:account.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);};
 await setCookie(a);
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'){writes.push(method+' '+u.pathname);return route.abort();}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await active.fetch(r.url(),{method,headers:h,redirect:'manual'});
   const body=Buffer.from(await res.arrayBuffer());
   if(u.pathname===path)reads.push({status:res.status,result:JSON.parse(body)});
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const l=id=>page.locator('#'+id),fees=l('registration-fees'),price=l('registration-price'),capacity=l('registration-capacity'),panel=l('customer-registration-panel');
 const ready=async()=>{await page.goto(origin+'/app/?invitation='+inv.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(inv.draft.title);await l('registration-drafts-open').click();await page.getByRole('button',{name:new RegExp('^Open '+firstName+' · draft ')}).click();await expect(l('registration-detail-heading')).toHaveText(firstName);};
 const noExample=async()=>expect(fees).not.toContainText('Illustration using these draft values only');
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});await ready();
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
  await expect(fees).toContainText('Registration disabled; no payment is taken.');
  await expect(fees).toContainText('1 ticket: ticket amount INR 12.34, platform fee INR 0.17 paid by organizer; guest total INR 12.34');
  await expect(fees).toContainText('2 tickets: ticket amount INR 24.68, platform fee INR 0.17 paid by organizer; guest total INR 24.68');
  await expect(fees).toContainText('not a final price or payment');
  const geometry=await fees.evaluate(el=>{const r=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);return {doc:document.documentElement.scrollWidth,left:r.left,right:r.right,overflow:[...range.getClientRects()].some(x=>x.left<r.left-.5||x.right>r.right+.5)}});
  assert.ok(geometry.doc<=width&&geometry.left>=-.5&&geometry.right<=width+.5&&!geometry.overflow,JSON.stringify(geometry));
  await price.fill('0');await noExample();await price.fill('23.45');
  await expect(fees).toContainText('guest total INR 23.45');
  await capacity.fill('1');await noExample();await capacity.fill('5');await expect(fees).toContainText('guest total INR 46.90');
  await price.fill('12.34'); // restore saved text prior to deliberate reload
 }
 // Trusted fictional configuration changes, not browser-selected payer or fee.
 update({feePayer:'attendee',feeBasis:'per_ticket',feeMinor:125});
 await ready();
 assert.equal(reads.at(-1).result.limits.feePayer,'attendee');
 await expect(fees).toContainText('1 ticket: ticket amount INR 12.34, platform fee INR 1.25 paid by guest; guest total INR 13.59');
 await expect(fees).toContainText('2 tickets: ticket amount INR 24.68, platform fee INR 2.50 paid by guest; guest total INR 27.18');
 // Existing zoned record stays readable but not editable under old capability.
 active=on;await ready();await expect(price).toBeDisabled();await noExample();
 active=zone;await ready();await expect(fees).toContainText('guest total INR 27.18');
 // Actual independent native session, through normal browser focus lifecycle.
 await setCookie(foreign);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(panel).toBeHidden();await noExample();
 await expect(fees).toHaveText('');
 assert.deepEqual(writes,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(unexpected,[]);
 assert.deepEqual(await all('SELECT * FROM event_registration_offer_draft_versions ORDER BY version'),storedRows);
 assert.deepEqual(await Promise.all([inviteRow(inv.id),inviteRow(other.id)]),originalRows);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);
 t.diagnostic('Actual mounted receipt presentation with native disposable settings/session and two text scales-width cases, no writes after setup. No live authority or transaction.');
});
