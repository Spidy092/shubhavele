import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../workers/application/customer-planning.mjs';

// Exact compiled current Customer app plus actual native Worker, explicit planning refresh candidate.
// The only configuration source is a deliberately fictional internal service
// fixture; no real settings, provider, customer, guest/RSVP, or financial data.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const baselineMode=process.env.PLANNING_MARKER_BASELINE==='1';
const modulePath=(id,m)=>'/api/invitations/'+id+'/planning/'+m;
const api=id=>'/api/invitations/'+id;
const excluded=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('actual local native explicit planning availability refresh preserves staged values only in the current verified invitation',{timeout:240000},async t=>{
 assert.ok(process.env.CUSTOMER_PLANNING_CACHED_MODULE,'explicit pinned old controller required');
 const cachedModule=await readFile(resolve(process.env.CUSTOMER_PLANNING_CACHED_MODULE));
 assert.equal(createHash('sha1').update('blob '+cachedModule.length+'\0').update(cachedModule).digest('hex'),'e80f9c625b3dab01d8a54536e8f600f10d21b31c');
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 // The only extra entry is a disposable server-side injection adapter. No
 // on-wire browser input establishes settings or role; the actual handler,
 // actual verification/session predicates and D1 writes are unchanged.
 const {outputFiles}=await build({stdin:{contents:`import {createApp} from './workers/application/index.mjs';
 import {createLocalConfiguredCustomerApp} from './workers/application/customer-settings-local-entry.mjs';
 import {createSettingsPublisher} from './workers/operator-access/settings/customer-publication.mjs';
 export default {fetch(req,env,ctx){return (env.POLICY_READ?createLocalConfiguredCustomerApp(createSettingsPublisher(async args=>{
 const r=await env.POLICY_READ.fetch('https://settings-fixture.invalid/current',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('fixture settings unavailable');return r.json();})):createApp()).fetch(req,env,ctx)}};`,resolveDir:root,sourcefile:'fixture-entry.mjs'},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const values={};for(const m of ['tasks','seating','accommodation','budgets']){
  values['planning.'+m+'_enabled']=m==='tasks';
  values['planning.'+m+'_entry_limit']=3;values['planning.'+m+'_label_limit']=80;
 }
 for(const k of ['currency','minor_unit_precision','amount_limit_minor'])values['planning.budgets_'+k]=null;
 let rows=CUSTOMER_PLANNING_SETTING_KEYS.map((key,i)=>({key,revision:i+1,value:values[key],recordedAt:1})),policyReads=0;
 const update=(k,v)=>{rows=rows.map(r=>r.key===k?{...r,value:v,revision:r.revision+1,recordedAt:Date.now()}:r)};
 const fixturePolicy=async req=>{
  assert.equal(new URL(req.url).hostname,'settings-fixture.invalid');assert.equal(req.method,'POST');
  const input=await req.json();assert.deepEqual(Object.keys(input).sort(),['group','requestReceivedAt']);assert.equal(input.group,'planning');assert.ok(Number.isSafeInteger(input.requestReceivedAt));
  policyReads++;return Response.json({group:input.group,observedAt:Date.now(),settings:structuredClone(rows)});
 };
 const egress=[],spec=(name,bindings,producer)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
  d1Databases:{DB:'planning-native-db'},r2Buckets:{DRAFTS:'planning-native-drafts',PUBLISHED_HTML:'planning-native-live',PUBLIC_ASSETS:'planning-native-assets'},
  ...(producer?{serviceBindings:{POLICY_READ:fixturePolicy}}:{}),outboundService:'deny'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[spec('on',{...base,CUSTOMER_PLANNING_LOCAL:'true'},true),{
  name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
  serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}
 }]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const on=await runtime.getWorker('on'),db=await runtime.getD1Database('DB','on');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const migration=await readFile(resolve(root,'workers/application/optional-migrations/customer-planning/0001.sql'),'utf8');
 await db.batch(migration.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));
 const json=async(res,status)=>{assert.equal(res.status,status,await res.clone().text());return res.json()};
 let cookie;
 const send=(worker,path,method='GET',body)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const one=(q,...a)=>db.prepare(q).bind(...a).first();
 const count=async table=>(await one('SELECT count(*) n FROM '+table)).n;
 const inviteRow=id=>one('SELECT * FROM invitations WHERE id=?',id);
 const planningRow=(id,module)=>one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND module=?',id,module);
 const email='fictional-planning-browser@example.invalid',password='Fictional-'+randomBytes(24).toString('hex');
 await json(await send(on,'/api/auth/sign-up/email','POST',{name:'Fictional planning browser',email,password}),200);
 const mail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const auth=await send(on,'/api/auth/sign-in/email','POST',{email,password});
 cookie=auth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(auth,200);
 const owner=(await json(await send(on,'/api/auth/get-session?disableCookieCache=true'),200)).user;assert.equal(owner.emailVerified,true);
 async function create(title){
  const a=await json(await send(on,'/api/invitations','POST',{templateId:'naadu'}),201);
  return json(await send(on,api(a.id),'PUT',{version:a.version,draft:{...a.draft,title}}),200);
 }
 const a=await create('Fictional private planning one'),b=await create('Fictional private planning two');
 const original=await inviteRow(a.id),other=await inviteRow(b.id);
 const baseline=await Promise.all(excluded.map(count));assert.deepEqual(baseline,excluded.map(()=>0));
 const caps=(await json(await send(on,api(a.id)),200)).planning.modules;
 assert.equal(caps.tasks.available,true);assert.equal(caps.seating.available,false);assert.equal(caps.accommodation.available,false);assert.equal(caps.budgets.state,'disabled');
 assert.equal(await count('customer_planning_modules'),0);


 // A second real local fictional account gives genuine native 404 and scope
 // change coverage. No forged marker, browser-authorized settings or real user.
 const ownerCookie=cookie;cookie=undefined;
 const foreignEmail='fictional-planning-foreign@example.invalid',foreignPassword='Fictional-'+randomBytes(24).toString('hex');
 await json(await send(on,'/api/auth/sign-up/email','POST',{name:'Fictional planning foreign',email:foreignEmail,password:foreignPassword}),200);
 const secondMail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));
 assert.equal(secondMail.email,foreignEmail);assert.equal(new URL(secondMail.url).origin,origin);
 const secondVerified=await on.fetch(secondMail.url,{redirect:'manual'});assert.ok([302,303].includes(secondVerified.status));await secondVerified.body?.cancel();
 const secondAuth=await send(on,'/api/auth/sign-in/email','POST',{email:foreignEmail,password:foreignPassword});
 cookie=secondAuth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(secondAuth,200);
 const foreign=(await json(await send(on,'/api/auth/get-session?disableCookieCache=true'),200)).user;
 assert.equal(foreign.emailVerified,true);assert.notEqual(foreign.id,owner.id);
 const foreignCookie=cookie;assert.equal((await send(on,api(a.id))).status,404);cookie=ownerCookie;

 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const posts=[],reads=[],unexpected=[],pageErrors=[],ownedDetails=[],sessions=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const setCookie=async value=>{const i=value.indexOf('=');await ctx.addCookies([{name:value.slice(0,i),value:value.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);};
 await setCookie(ownerCookie);
 const planningPaths=new Set([a.id,b.id].map(id=>modulePath(id,'tasks')));
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
 let holdDetail=null;
 const holdNextDetail=()=>{assert.equal(holdDetail,null);const h={started:deferred(),release:deferred(),finished:deferred()};holdDetail=h;t.after(()=>h.release.resolve());return h;};
 let cachedServed=0;
 async function routeRequest(route,oldModule=null){
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   // All browser draft writes, settings writes, and unrelated mutations denied.
   if(method!=='GET'&&!(method==='POST'&&planningPaths.has(u.pathname))){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await on.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(u.pathname===api(a.id)){assert.equal(method,'GET');assert.equal(u.search,'');ownedDetails.push({status:res.status,result:JSON.parse(body)});}
   if(u.pathname==='/api/auth/get-session')sessions.push({status:res.status,result:JSON.parse(body)});
   if(planningPaths.has(u.pathname)){const result=JSON.parse(body);if(method==='GET')reads.push({path:u.pathname,status:res.status,result});else posts.push({path:u.pathname,request:r.postDataJSON(),status:res.status,result});}
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   if(method==='GET'&&u.pathname===api(a.id)&&holdDetail){
    const hold=holdDetail;holdDetail=null;hold.started.resolve({status:res.status,result:JSON.parse(body)});
    await hold.release.promise;try{return await route.fulfill({status:res.status,headers,body});}finally{hold.finished.resolve();}
   }
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  if(oldModule&&u.pathname==='/app/customer-planning.js'){assert.equal(u.search,'');cachedServed++;return route.fulfill({contentType:'text/javascript',body:oldModule});}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file})}
  catch{return route.fulfill({status:404,body:''})}
 }
 await ctx.route('**/*',route=>routeRequest(route));
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const panel=page.locator('#customer-planning-panel'),detail=page.locator('#customer-planning-detail'),select=page.locator('#customer-planning-select'),add=page.locator('#customer-planning-add'),save=page.locator('#customer-planning-save'),check=page.locator('#customer-planning-check'),status=page.locator('#customer-planning-status');
 const tasks=page.locator('#customer-planning-modules [data-planning-module="tasks"]'),items=page.locator('#customer-planning-items [data-planning-item]');
 const field=()=>items.nth(0).locator('input[type="text"]');
 const ready=async rec=>{await page.goto(origin+'/app/?invitation='+rec.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(rec.draft.title);await expect(page.locator('#draft-form')).toBeVisible();await expect(panel).toBeVisible();};
 const responseOf=(path,method='GET')=>page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()===method);
 const clickPost=async button=>{const response=responseOf(modulePath(a.id,'tasks'),'POST');await button.click();return (await response).status()};
 await ready(a);await tasks.click();await expect(select).toBeVisible();assert.equal(posts.length,0);
 assert.equal(await clickPost(select),200);await expect(add).toBeVisible();
 await add.click();await expect(items).toHaveCount(1);await field().fill('Fictional saved task');
 assert.equal(await clickPost(save),200);await expect(status).toHaveText('Planning saved.');
 const saved=await planningRow(a.id,'tasks');assert.equal(saved.version,2);assert.equal(saved.selected,1);
 assert.equal(JSON.parse(saved.items_json)[0].label,'Fictional saved task');
 let limit=80;
 async function mismatch(label){
  await field().fill(label);
  const old=ownedDetails.at(-1).result.planning.modules.tasks;
  update('planning.tasks_label_limit',--limit);
  assert.equal(await clickPost(save),409);assert.deepEqual(await planningRow(a.id,'tasks'),saved);
  const before=reads.length,writeCount=posts.length,detailCount=ownedDetails.length;
  const get=responseOf(modulePath(a.id,'tasks'));await check.click();assert.equal((await get).status(),200);
  await expect(status).toContainText('Planning configuration differs from this invitation');
  await expect(status).toContainText('Your staged entries are kept in this tab');
  await expect(check).toHaveText(baselineMode?'Check saved planning':'Refresh planning availability');await expect(save).toBeHidden();await expect(add).toBeHidden();await expect(items).toHaveCount(0);
  assert.equal(reads.length,before+1);assert.equal(ownedDetails.length,detailCount);assert.equal(posts.length,writeCount);
  const current=reads.at(-1).result;assert.notEqual(current.configRef,old.configRef);assert.equal(current.limits.labelLimit,limit);
  assert.deepEqual(await planningRow(a.id,'tasks'),saved);
  return {current,writeCount,detailCount,before:reads.length};
 }
 // Normal explicit refresh: no title edits, no reopen, no draft PUT. Exact
 // verified own-detail GET delivers the current marker, then matching GET.
 const first=await mismatch('Fictional staged task across settings revision');
 if(baselineMode){
  // Preserve the observed current mismatch hold; another old Check reads only the module, never the authoritative owner detail.
  await expect(status).toContainText('Reopen the invitation to check current availability');
  const again=responseOf(modulePath(a.id,'tasks'));await check.click();assert.equal((await again).status(),200);
  await expect(check).toHaveText('Check saved planning');await expect(items).toHaveCount(0);
  assert.equal(ownedDetails.length,first.detailCount);assert.equal(posts.length,first.writeCount);assert.equal(reads.length,first.before+1);
  assert.deepEqual(await planningRow(a.id,'tasks'),saved);assert.deepEqual(await inviteRow(a.id),original);assert.deepEqual(await inviteRow(b.id),other);
  assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
  t.diagnostic('Current exact baseline confirmed: configured mismatch holds staged values, but repeated Check reads only the module, cannot refresh owner detail, and requires reopen.');
  return;
 }
 const detailResponse=responseOf(api(a.id)),matchingRead=responseOf(modulePath(a.id,'tasks'));
 await check.click();assert.equal((await detailResponse).status(),200);assert.equal((await matchingRead).status(),200);
 await expect(status).toContainText('Saved planning changed');
 await expect(field()).toHaveValue('Fictional staged task across settings revision');await expect(save).toBeHidden();
 assert.deepEqual(ownedDetails.at(-1).result.planning.modules.tasks,{available:true,state:'configured',configRef:first.current.configRef,limits:first.current.limits});
 assert.equal(reads.at(-1).result.configRef,first.current.configRef);assert.equal(posts.length,first.writeCount);
 assert.equal(ownedDetails.length,first.detailCount+1);assert.equal(reads.length,first.before+1);
 await expect(page.locator('#editor [name="title"]')).toHaveValue(a.draft.title);
 page.once('dialog',d=>d.accept());await page.locator('#customer-planning-discard').click();await expect(field()).toHaveValue('Fictional saved task');

 // Actual own-detail response captured before switching, released afterward.
 // A new invitation must not receive its marker, staging or a planning read.
 const second=await mismatch('Fictional stage before selecting another invitation');
 const held=holdNextDetail();await check.click();const heldReply=await held.started.promise;
 assert.equal(heldReply.status,200);assert.equal(heldReply.result.planning.modules.tasks.configRef,second.current.configRef);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:b.draft.title,exact:true}).click();
 await expect(page.locator('#editor [name="title"]')).toHaveValue(b.draft.title);await expect(detail).toBeHidden();
 held.release.resolve();await held.finished.promise;await expect(items).toHaveCount(0);
 assert.equal(reads.length,second.before);assert.equal(posts.length,second.writeCount);assert.equal(await planningRow(b.id,'tasks'),null);

 // While a configured mismatch is held, the current publisher disables the
 // last available module. Genuine refreshed own detail contains no marker.
 await ready(a);await tasks.click();await expect(field()).toHaveValue('Fictional saved task');
 const third=await mismatch('Fictional stage before module disabled');
 update('planning.tasks_enabled',false);const unavailable=responseOf(api(a.id));await check.click();assert.equal((await unavailable).status(),200);
 await expect(panel).toBeHidden();await expect(items).toHaveCount(0);assert.equal(ownedDetails.at(-1).result.planning,undefined);
 assert.equal(reads.length,third.before);assert.equal(posts.length,third.writeCount);assert.deepEqual(await planningRow(a.id,'tasks'),saved);

 // A changed fictional verified cookie makes the native own-detail request
 // deny. Do not inject a denial DTO or let the old scope paint new values.
 update('planning.tasks_enabled',true);await ready(a);await tasks.click();await expect(field()).toHaveValue('Fictional saved task');
 const fourth=await mismatch('Fictional stage before verified account denial');
 await setCookie(foreignCookie);const denied=responseOf(api(a.id));await check.click();assert.equal((await denied).status(),404);
 await expect(items).toHaveCount(0);await expect(detail).toBeHidden();assert.equal(ownedDetails.at(-1).status,404);
 assert.equal(reads.length,fourth.before);assert.equal(posts.length,fourth.writeCount);

 // A genuine response obtained as the original owner cannot paint after
 // ordinary account revalidation switches to the second verified account.
 await setCookie(ownerCookie);await ready(a);await tasks.click();await expect(field()).toHaveValue('Fictional saved task');
 const fifth=await mismatch('Fictional stage before late account change');
 const late=holdNextDetail();await check.click();const oldOwnerReply=await late.started.promise;
 assert.equal(oldOwnerReply.status,200);assert.equal(oldOwnerReply.result.planning.modules.tasks.configRef,fifth.current.configRef);
 await setCookie(foreignCookie);const reverify=responseOf('/api/auth/get-session');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));assert.equal((await reverify).status(),200);
 await expect(panel).toBeHidden();assert.equal(sessions.at(-1).result.user.id,foreign.id);
 late.release.resolve();await late.finished.promise;await expect(panel).toBeHidden();await expect(items).toHaveCount(0);
 assert.equal(reads.length,fifth.before);assert.equal(posts.length,fifth.writeCount);
 assert.deepEqual(await planningRow(a.id,'tasks'),saved);assert.equal(await planningRow(b.id,'tasks'),null);assert.equal(await count('customer_planning_modules'),1);
 assert.deepEqual(await inviteRow(a.id),original);assert.deepEqual(await inviteRow(b.id),other);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 // Inverse static-module cache skew: new compiled shell/studio, exact older
 // planning module bytes only in a separate browser context. No old shell,
 // new callback, auto-write, actual media or provider. Preserve old hold.
 const cachedContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>cachedContext.close());
 const ci=ownerCookie.indexOf('=');await cachedContext.addCookies([{name:ownerCookie.slice(0,ci),value:ownerCookie.slice(ci+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 await cachedContext.route('**/*',route=>routeRequest(route,cachedModule));
 const cachedPage=await cachedContext.newPage();cachedPage.on('pageerror',e=>pageErrors.push(e.message));cachedPage.setDefaultTimeout(20000);
 const cachedPanel=cachedPage.locator('#customer-planning-panel'),cachedCheck=cachedPage.locator('#customer-planning-check'),cachedItems=cachedPage.locator('#customer-planning-items [data-planning-item]');
 const cachedStatus=cachedPage.locator('#customer-planning-status'),cacheWrites=posts.length;
 await cachedPage.goto(origin+'/app/?invitation='+a.id,{waitUntil:'domcontentloaded'});
 await expect(cachedPage.locator('#editor [name="title"]')).toHaveValue(a.draft.title);await expect(cachedPanel).toBeVisible();
 assert.equal(cachedServed,1);assert.equal(ownedDetails.at(-1).status,200);
 await cachedPanel.locator('[data-planning-module="tasks"]').click();
 await expect(cachedItems.nth(0).locator('input[type="text"]')).toHaveValue('Fictional saved task');
 await cachedItems.nth(0).locator('input[type="text"]').fill('Fictional cached controller staged task');
 const cacheDetailCount=ownedDetails.length,cacheReadCount=reads.length,cacheOld=ownedDetails.at(-1).result.planning.modules.tasks;
 update('planning.tasks_label_limit',--limit);
 for(let n=0;n<2;n++){
  const r=cachedPage.waitForResponse(x=>new URL(x.url()).pathname===modulePath(a.id,'tasks')&&x.request().method()==='GET');
  await cachedCheck.click();assert.equal((await r).status(),200);
  await expect(cachedStatus).toContainText('Reopen the invitation to check current availability');
  await expect(cachedStatus).toContainText('Your staged entries are kept in this tab');
  await expect(cachedCheck).toHaveText('Check saved planning');await expect(cachedPage.locator('#customer-planning-save')).toBeHidden();await expect(cachedItems).toHaveCount(0);
 }
 assert.notEqual(reads.at(-1).result.configRef,cacheOld.configRef);assert.equal(reads.length,cacheReadCount+2);
 assert.equal(ownedDetails.length,cacheDetailCount);assert.equal(posts.length,cacheWrites);assert.equal(cachedServed,1);
 assert.deepEqual(await planningRow(a.id,'tasks'),saved);assert.deepEqual(await inviteRow(a.id),original);assert.deepEqual(await inviteRow(b.id),other);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual local owner-detail refresh after configuration mismatch preserves staged review without draft write; genuine disabled and foreign-owner denial, delayed selection/account responses withheld; exact older cached planning module boots current app and retains safe held path; saved rows and excluded data unchanged.');
});
