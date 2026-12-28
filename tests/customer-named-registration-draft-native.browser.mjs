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

test('actual local native multiple named disabled registration drafts, opaque receipt recovery and immutable terms',{timeout:240000},async t=>{
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:`import {createApp} from './workers/application/index.mjs';
 export default {fetch(req,env,ctx){return createApp(env.POLICY_READ?{eventRegistrationDraftReadPolicy:async args=>{
 const r=await env.POLICY_READ.fetch('https://settings-fixture.invalid/current',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('fixture settings unavailable');return r.json();}}:{}).fetch(req,env,ctx)}};`,resolveDir:root,sourcefile:'fixture-entry.mjs'},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 let p={enabled:true,revision:1,recordedAt:1,currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:17,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:7200000,nameLimit:60,maxEvents:3,allowDuplicateNames:false},policyReads=0;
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
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[spec('off',base,true),spec('no-producer',{...base,EVENT_REGISTRATION_DRAFT_LOCAL:'true'},false),spec('on',{...base,EVENT_REGISTRATION_DRAFT_LOCAL:'true'},true),{
  name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
  serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}
 }]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const off=await runtime.getWorker('off'),noProducer=await runtime.getWorker('no-producer'),on=await runtime.getWorker('on'),db=await runtime.getD1Database('DB','on');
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

 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 let active=off,dropAck=false;const posts=[],reads=[],unexpected=[],pageErrors=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const i=a.cookie.indexOf('=');await ctx.addCookies([{name:a.cookie.slice(0,i),value:a.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const registrationPath=u=>[inv.id,other.id].some(id=>u.pathname===names(id)||u.pathname.startsWith(names(id)+'/')||u.pathname.startsWith(api(id)+'/registration-draft/'));
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'&&!(method==='POST'&&registrationPath(u))){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await active.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(registrationPath(u)){
    const result=JSON.parse(body);if(method==='GET')reads.push({path:u.pathname,search:u.search,status:res.status,result});
    else{posts.push({path:u.pathname,request:r.postDataJSON(),status:res.status,result});if(dropAck&&u.pathname===names(inv.id)&&res.status===201){dropAck=false;return route.abort('failed')}}
   }
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file})}
  catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const panel=page.locator('#customer-registration-panel'),open=page.locator('#registration-drafts-open'),createName=page.locator('#registration-name-create'),createButton=page.locator('#registration-create'),checkCreate=page.locator('#registration-check-create'),retry=page.locator('#registration-retry-create'),openConfirmed=page.locator('#registration-open-confirmed'),status=page.locator('#registration-drafts-status');
 const heading=page.locator('#registration-detail-heading'),editName=page.locator('#registration-name-edit'),rename=page.locator('#registration-name-save'),price=page.locator('#registration-price'),capacity=page.locator('#registration-capacity'),deadline=page.locator('#registration-deadline'),save=page.locator('#registration-terms-save');
 const ready=async rec=>{await page.goto(origin+'/app/?invitation='+rec.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(rec.draft.title);await expect(page.locator('#draft-form')).toBeVisible()};
 const storageKey='shubhavele-registration-create-v1:'+encodeURIComponent(a.owner.id)+':'+encodeURIComponent(inv.id);
 const pending=()=>page.evaluate(key=>sessionStorage.getItem(key),storageKey);
 const noNameStored=()=>page.evaluate(names=>![...Object.values(sessionStorage),...Object.values(localStorage)].some(v=>names.some(n=>v.includes(n))),[firstName,secondName,renamed]);
 const clickPost=async button=>{const rsp=page.waitForResponse(r=>registrationPath(new URL(r.url()))&&r.request().method()==='POST');await button.click();return (await rsp).status()};
 const listOpen=async()=>{await open.click();await expect(createName).toBeVisible()};
 await ready(inv);await expect(panel).toBeHidden();assert.equal(reads.length,0);
 active=on;await ready(inv);await expect(panel).toBeVisible();await expect(open).toBeVisible();assert.equal(reads.length,0);await listOpen();
 await expect(createName).toBeEnabled();await createName.fill(firstName);dropAck=true;await createButton.click();
 await expect(status).toContainText('Could not confirm creation');assert.equal(posts.length,1);assert.equal(posts[0].status,201);
 const created=posts[0];assert.equal(created.request.name,firstName);assert.equal(created.result.nameVersion,1);assert.equal(created.result.draftVersion,0);
 assert.equal(await pending(),created.request.createIntentId);assert.equal(await noNameStored(),true);
 assert.equal(await count('event_registration_named_ids'),1);
 // Deliberate reload; only opaque attempt key persists, never private name.
 page.once('dialog',d=>d.accept());await ready(inv);await listOpen();await expect(checkCreate).toBeVisible();
 await expect(retry).toBeHidden();await expect(createName).toHaveValue('');assert.equal(await pending(),created.request.createIntentId);assert.equal(await noNameStored(),true);
 assert.equal(posts.length,1);
 await checkCreate.click();await expect(openConfirmed).toBeVisible();
 const receipt=reads.filter(r=>r.path===names(inv.id)+'/receipt').at(-1);
 assert.equal(receipt.status,200);assert.deepEqual(receipt.result,{registrationId:created.result.registrationId,nameVersion:1,draftVersion:0});
 assert.equal(await pending(),null);assert.equal(posts.length,1);
 await openConfirmed.click();await expect(heading).toHaveText(firstName);
 await createName.fill(firstName);await expect(createButton).toBeDisabled();
 const capRead=await json(await own(names(inv.id)),200);
 const duplicateId=randomUUID();
 const rejected=await json(await own(names(inv.id),'POST',{name:firstName,configRef:capRead.configRef,createIntentId:duplicateId,expectedOwnerId:a.owner.id}),409);
 assert.deepEqual(rejected,{error:'registration_name_duplicate',noWrite:true,createIntentId:duplicateId});
 assert.equal(await count('event_registration_named_ids'),1);
 // Exact definitive first attempt with stale configuration clears only that
 // local opaque key; changing trusted config is not an automatic new write.
 await createName.fill(secondName);update({feeMinor:19});
 assert.equal(await clickPost(createButton),409);await expect(status).toContainText('This request did not create a draft');
 const stale=posts.at(-1);assert.deepEqual(stale.result,{error:'registration_draft_configuration_changed',noWrite:true,createIntentId:stale.request.createIntentId});
 assert.equal(await pending(),null);assert.equal(await noNameStored(),true);
 assert.equal(await count('event_registration_named_ids'),1);
 await open.click();await expect(createName).toBeEnabled();await createName.fill(secondName);
 assert.equal(await clickPost(createButton),201);await expect(openConfirmed).toBeVisible();
 const second=posts.at(-1);assert.notEqual(second.request.createIntentId,stale.request.createIntentId);assert.notEqual(second.result.registrationId,created.result.registrationId);
 await openConfirmed.click();await expect(heading).toHaveText(secondName);assert.equal(await pending(),null);
 await editName.fill(renamed);assert.equal(await clickPost(rename),200);await expect(heading).toHaveText(renamed);
 await expect(status).toHaveText('Name saved. Registration remains disabled.');
 const postsAfterRename=posts.length,nameRowsAfterRename=await count('event_registration_name_versions');
 await editName.fill('Fictional staged name');await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');
 assert.equal(posts.length,postsAfterRename);assert.equal(await count('event_registration_name_versions'),nameRowsAfterRename);
 await editName.fill(renamed);await expect(status).toHaveText('Name saved. Registration remains disabled.');
 await expect(rename).toBeDisabled();assert.equal(posts.length,postsAfterRename);
 const secondId=second.result.registrationId;
 const deadlineMs=Date.now()+30*60*1000;await price.fill('12.34');await capacity.fill('5');await deadline.fill(new Date(deadlineMs).toISOString().slice(0,-1));
 assert.equal(await clickPost(save),200);await expect(status).toContainText('Terms saved. Registration remains disabled.');
 const saved=posts.at(-1);assert.deepEqual(Object.keys(saved.request).sort(),['capacity','configRef','expectedOwnerId','expectedVersion','registrationDeadlineMs','ticketMinor']);
 assert.equal(saved.request.ticketMinor,1234);assert.equal(saved.request.registrationDeadlineMs,deadlineMs);assert.equal(saved.result.version,1);assert.equal(saved.result.registrationEnabled,false);assert.equal(saved.result.draft.state,'draft-disabled');
 const savedRow=await one('SELECT * FROM event_registration_offer_draft_versions WHERE invitation_id=? AND event_key=? AND version=1',inv.id,secondId);
 assert.equal(savedRow.ticket_minor,1234);assert.equal(savedRow.registration_deadline_ms,deadlineMs);assert.equal(savedRow.capacity,5);assert.equal(savedRow.fee_minor,19);
 const postsAfterTerms=posts.length,termsRowsAfterSave=await count('event_registration_offer_draft_versions');
 await price.fill('12.35');await expect(status).toHaveText('Unsaved changes in this tab. Registration remains disabled.');
 assert.equal(posts.length,postsAfterTerms);assert.equal(await count('event_registration_offer_draft_versions'),termsRowsAfterSave);
 await price.fill('12.34');await expect(status).toHaveText('Terms saved. Registration remains disabled.');
 await expect(save).toBeDisabled();assert.equal(posts.length,postsAfterTerms);
 assert.deepEqual(await one('SELECT * FROM event_registration_offer_draft_versions WHERE invitation_id=? AND event_key=? AND version=1',inv.id,secondId),savedRow);
 await ready(inv);await listOpen();await page.getByRole('button',{name:new RegExp('^Open '+renamed+' · draft ')}).click();await expect(heading).toHaveText(renamed);
 await expect(price).toHaveValue('12.34');await expect(capacity).toHaveValue('5');
 assert.equal(Date.parse((await deadline.inputValue())+'Z'),deadlineMs);
 assert.equal((await own(terms(inv.id,secondId),'POST',{...saved.request,expectedVersion:0})).status,409);
 assert.equal((await send(on,foreign.cookie,terms(inv.id,secondId))).status,404);
 assert.equal((await json(await own(names(other.id)),200)).registrations.length,0);
 const rowsBefore=await all('SELECT * FROM event_registration_offer_draft_versions ORDER BY invitation_id,event_key,version');
 update({enabled:false});await ready(inv);await expect(panel).toBeHidden();
 assert.equal((await json(await own(api(inv.id)),200)).registrationDraft,undefined);
 assert.equal((await own(names(inv.id))).status,503);
 assert.deepEqual(await all('SELECT * FROM event_registration_offer_draft_versions ORDER BY invitation_id,event_key,version'),rowsBefore);
 assert.equal(await count('event_registration_named_ids'),2);assert.equal(await count('event_registration_name_versions'),3);assert.equal(await count('event_registration_offer_draft_versions'),1);
 assert.equal(posts.length,5);assert.equal(await pending(),null);assert.equal(await noNameStored(),true);
 assert.deepEqual(await Promise.all([inviteRow(inv.id),inviteRow(other.id)]),originalRows);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual native two named disabled drafts; committed ACK lost and explicit opaque receipt recovered after reload; duplicate and definitive stale noWrite, manual rename and exact UTC/minor-unit terms, foreign/stale/disabled holds; source, active offers, guest and financial rows unchanged.');
});
