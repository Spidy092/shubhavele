import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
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
const firstName='Fictional morning registration',secondName='Fictional other-owner registration';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

test('actual native optional registration lazy module, current scope, recovery, and persistent leave guards',{timeout:240000},async t=>{
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:`import {createApp} from './workers/application/index.mjs';
 export default {fetch(req,env,ctx){return createApp(env.POLICY_READ?{eventRegistrationDraftReadPolicy:async args=>{
 const r=await env.POLICY_READ.fetch('https://settings-fixture.invalid/current',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('fixture settings unavailable');return r.json();}}:{}).fetch(req,env,ctx)}};`,resolveDir:root,sourcefile:'fixture-entry.mjs'},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 let p={enabled:true,revision:1,recordedAt:1,currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:0,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:3650*86400000,nameLimit:60,maxEvents:3,allowDuplicateNames:false},policyReads=0;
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
 let browser;
 const contexts=new Set(),releaseGates=new Set(),allUnexpected=[],pageErrors=[];
 t.after(async()=>{
  const failures=[];const cleanup=async f=>{try{await f()}catch(e){failures.push(e)}};
  for(const release of releaseGates)release();
  for(const ctx of contexts)await cleanup(()=>ctx.close());
  if(browser)await cleanup(()=>browser.close());
  await cleanup(()=>runtime.dispose());
  await cleanup(()=>assert.deepEqual(egress,[]));await cleanup(()=>assert.deepEqual(allUnexpected,[]));await cleanup(()=>assert.deepEqual(pageErrors,[]));
  if(failures.length)throw new AggregateError(failures,'Registration lazy native cleanup or unintended operation');
 });
 const on=await runtime.getWorker('on'),off=await runtime.getWorker('off'),noProducer=await runtime.getWorker('no-producer'),db=await runtime.getD1Database('DB','on');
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
 const a=await account('one'),b=await account('two');
 const own=(actor,path,method='GET',body)=>send(on,actor.cookie,path,method,body);
 async function create(actor,title){
  const i=await json(await own(actor,'/api/invitations','POST',{templateId:'naadu'}),201);
  return json(await own(actor,api(i.id),'PUT',{version:i.version,draft:{...i.draft,title}}),200);
 }
 const inv=await create(a,'Fictional ordinary registration host'),other=await create(a,'Fictional unrelated own invitation'),foreign=await create(b,'Fictional second owner invitation');
 const current=(await json(await own(a,api(inv.id)),200)).registrationDraft;
 const otherMarker=(await json(await own(b,api(foreign.id)),200)).registrationDraft;
 assert.equal(current.available,true);assert.equal(current.state,'draft-disabled');assert.equal(current.registrationEnabled,false);assert.equal(current.limits.feeMinor,0);
 assert.deepEqual(otherMarker,current);
 const add=async(actor,id,marker,name)=>json(await own(actor,names(id),'POST',{name,configRef:marker.configRef,createIntentId:randomUUID(),expectedOwnerId:actor.owner.id}),201);
 const named=await add(a,inv.id,current,firstName),sibling=await add(b,foreign.id,otherMarker,secondName);
 assert.equal(named.name,firstName);assert.equal(sibling.name,secondName);
 for(const worker of [off,noProducer]){
  const d=await json(await send(worker,a.cookie,api(inv.id)),200);
  assert.equal(Object.hasOwn(d,'registrationDraft'),false,'actual disabled or unavailable backend has no capability');
 }
 const tableRows=table=>all('SELECT * FROM '+table+' ORDER BY 1,2,3');
 const snapshots=Object.fromEntries(await Promise.all(['invitations','event_registration_named_ids','event_registration_name_versions','event_registration_offer_draft_versions'].map(async table=>[table,await tableRows(table)])));
 assert.equal(snapshots.invitations.length,3);assert.equal(snapshots.event_registration_named_ids.length,2);
 assert.equal(snapshots.event_registration_name_versions.length,2);assert.deepEqual(snapshots.event_registration_offer_draft_versions,[]);
 const baseline=await Promise.all(excluded.map(count));assert.deepEqual(baseline,excluded.map(()=>0));
 const live=await runtime.getR2Bucket('PUBLISHED_HTML','on'),assets=await runtime.getR2Bucket('PUBLIC_ASSETS','on');
 assert.equal((await live.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 const heavyPath='/app/customer-registration-drafts.js',smallPath='/app/customer-registration-presentation.js';
 const heavyBytes=await readFile(resolve(dist,'.'+heavyPath));assert.ok(heavyBytes.length>10000);
 assert.ok(process.env.CUSTOMER_NATIVE_REGISTRATION_PRIOR_PRESENTATION,'exact old presentation bytes required');
 const priorBytes=await readFile(resolve(process.env.CUSTOMER_NATIVE_REGISTRATION_PRIOR_PRESENTATION));
 const blobHash=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 assert.equal(blobHash(priorBytes),'f764bdf8b1ad696fb5da7dcc8508c3def75ff9b6');
 // Existing exact app shell and modules only; native APIs use the worker
 // with current verified owner cookie and ordinary origin. No external bytes.
 const allowed=new Set(['/api/auth/capabilities','/api/auth/get-session','/api/auth/operator-capabilities','/api/save-date/capabilities','/api/templates','/api/invitations',
  ...[inv.id,other.id,foreign.id].flatMap(id=>[api(id),api(id)+'/orders',api(id)+'/publication',api(id)+'/previews',names(id)]),
  terms(inv.id,named.registrationId),terms(foreign.id,sibling.registrationId)]);
 const bounded=async(p,label,ms=20000)=>{let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),ms)})]);}finally{clearTimeout(timer);}};
 browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const cookieSpec=actor=>{const i=actor.cookie.indexOf('=');return {name:actor.cookie.slice(0,i),value:actor.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'};};
 const openCtx=async(actor,worker,{hold=false,fail=false,legacy=false}={})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',timezoneId:'Asia/Kolkata',serviceWorkers:'block'});
  contexts.add(ctx);await ctx.addCookies([cookieSpec(actor)]);
  const moduleRequests=[],apiReads=[],unexpected=[],held=deferred(),release=deferred(),done=deferred();let entered=false;
  releaseGates.add(release.resolve);
  const report=x=>{unexpected.push(x);allUnexpected.push(x);};
  await ctx.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url()),method=r.method(),p=u.pathname;
   if(u.origin!==origin){report('outside '+u.origin);return route.abort();}
   if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||p.startsWith('/api/save-date/scene-assets/'))return route.abort();
   if(p.startsWith('/api/')){
    if(method!=='GET'||!allowed.has(p)){report(method+' '+p);return route.abort();}
    apiReads.push(p);
    const h=await r.allHeaders();delete h['content-length'];
    const res=await worker.fetch(r.url(),{method,headers:h,redirect:'manual'});
    const bytes=Buffer.from(await res.arrayBuffer()),headers=Object.fromEntries(res.headers);
    delete headers['content-length'];delete headers['content-encoding'];
    return route.fulfill({status:res.status,headers,body:bytes});
   }
   if(method!=='GET'){report(method+' '+p);return route.abort();}
   if(p===heavyPath){
    assert.equal(u.search,'');moduleRequests.push(p);
    if(hold&&moduleRequests.length===1){
     entered=true;held.resolve();
     try{await release.promise;await route.fulfill({status:200,contentType:'text/javascript',body:heavyBytes});}
     catch(e){report('held heavy module: '+e.message);try{await route.abort();}catch{}}
     finally{done.resolve();}
     return;
    }
    if(fail&&moduleRequests.length===1)return route.abort('failed');
    return route.fulfill({status:200,contentType:'text/javascript',body:heavyBytes});
   }
   if(legacy&&p===smallPath){assert.equal(u.search,'');return route.fulfill({status:200,contentType:'text/javascript',body:priorBytes});}
   if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){
    report(method+' '+p);return route.abort();
   }
   try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');
    return route.fulfill({path:file});}
   catch{report('compiled asset missing '+p);return route.fulfill({status:404,body:''});}
  });
  const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
  const close=async()=>{release.resolve();if(entered)await bounded(done.promise,'held compiled registration module delivery');await ctx.close();contexts.delete(ctx);releaseGates.delete(release.resolve);assert.deepEqual(unexpected,[]);};
  return {ctx,page,moduleRequests,apiReads,held:()=>bounded(held.promise,'actual heavy module request'),release:async()=>{release.resolve();if(entered)await bounded(done.promise,'held compiled module settled')},close};
 };
 const l=(f,id)=>f.page.locator('#'+id);
 const panel=f=>l(f,'customer-registration-panel'),loader=f=>l(f,'customer-registration-load'),status=f=>l(f,'registration-load-status');
 const registrationReads=f=>f.apiReads.filter(p=>/\/registration-drafts(?:$|\/)|\/registration-draft\//.test(p));
 async function ready(f,which){
  await expect(f.page.locator('#editor [name="title"]')).toHaveValue(which.draft.title);
  await expect(f.page.locator('#editor')).toBeVisible();await expect(l(f,'save-state')).toHaveText('Saved');
  await expect(f.page.locator('#invite-list button[data-id="'+which.id+'"]')).toHaveAttribute('aria-current','true');
 }
 async function go(f,which){assert.equal((await f.page.goto(origin+'/app/?invitation='+which.id,{waitUntil:'domcontentloaded'})).status(),200);await ready(f,which);}
 async function readNamed(f,name){
  await expect(panel(f)).toBeVisible();await l(f,'registration-drafts-open').click();
  const row=panel(f).getByRole('button',{name:new RegExp('^Open '+name+' · draft [0-9]+$')});
  await expect(row).toBeVisible();return row;
 }
 async function openNamed(f,name){const row=await readNamed(f,name);await row.click();await expect(l(f,'registration-detail-heading')).toHaveText(name);await expect(l(f,'registration-name-edit')).toHaveValue(name);}
 async function switchActor(f,actor,old){
  await f.ctx.clearCookies();await f.ctx.addCookies([cookieSpec(actor)]);
  const response=f.page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/get-session'&&r.request().method()==='GET');
  await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const s=await response;assert.equal(s.status(),200);const native=await s.json();assert.equal(native.user?.id,actor.owner.id);assert.equal(native.user?.emailVerified,true);
  await expect(f.page.locator('#invite-list button[data-id="'+old.id+'"]')).toHaveCount(0);
  await expect(loader(f)).toBeHidden();await expect(panel(f)).toBeHidden();
 }
 async function choose(f,which){await f.page.locator('#invite-list button[data-id="'+which.id+'"]').click();await ready(f,which);}
 // Current ordinary shell truly excludes the heavy optional module even
 // after real verified draft detail under both default-off and no producer.
 for(const worker of [off,noProducer]){
  const f=await openCtx(a,worker);
  try{await go(f,inv);await expect(loader(f)).toBeHidden();await expect(panel(f)).toBeHidden();
   await f.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert.deepEqual(f.moduleRequests,[]);assert.deepEqual(registrationReads(f),[]);
  }finally{await f.close();}
 }
 const f=await openCtx(a,on,{hold:true});
 try{
  await go(f,inv);await f.held();await expect(loader(f)).toBeVisible();await expect(status(f)).toHaveText('Loading private registration drafts…');await expect(panel(f)).toBeHidden();
  assert.equal(f.moduleRequests.length,1);assert.deepEqual(registrationReads(f),[]);
  // Keep the actual old resource pending through real second-owner cookie
  // revalidation. No stale scope is displayed or queried after delivery.
  await switchActor(f,b,inv);await choose(f,foreign);await expect(loader(f)).toBeVisible();await expect(panel(f)).toBeHidden();
  assert.deepEqual(registrationReads(f),[]);await f.release();
  await expect(loader(f)).toBeHidden();await expect(panel(f)).toBeVisible();
  assert.deepEqual(registrationReads(f),[]);await readNamed(f,secondName);
  await expect(panel(f).getByRole('button',{name:new RegExp('^Open '+firstName+' ·')})).toHaveCount(0);
  assert.deepEqual(registrationReads(f),[names(foreign.id)]);
  await switchActor(f,a,foreign);await choose(f,inv);await openNamed(f,firstName);
  await expect(panel(f).getByRole('button',{name:new RegExp('^Open '+secondName+' ·')})).toHaveCount(0);
  assert.equal(f.moduleRequests.length,1,'singleton resource and controller retained after account switching');
  // Existing actual staged edit and navigation guard; dismiss both ordinary
  // select and create (prepareLeave) without creating/writing any record.
  const name=l(f,'registration-name-edit'),staged='Fictional unsaved organizer name';await name.fill(staged);
  const dialog=async(action,accept=false)=>{
   const pending=f.page.waitForEvent('dialog',{timeout:10000}),clicked=action();
   const d=await pending;assert.equal(d.type(),'confirm');assert.match(d.message(),/Leave these private registration drafts/);
   if(accept)await d.accept();else await d.dismiss();await clicked;
  };
  const readsBefore=registrationReads(f).slice();
  await dialog(()=>f.page.locator('#invite-list button[data-id="'+other.id+'"]').click());
  await ready(f,inv);await expect(name).toHaveValue(staged);assert.deepEqual(registrationReads(f),readsBefore);
  await l(f,'template-select').selectOption('naadu');await expect(l(f,'create-submit')).toBeEnabled();
  await dialog(()=>l(f,'create-submit').click());
  await ready(f,inv);await expect(name).toHaveValue(staged);assert.deepEqual(registrationReads(f),readsBefore);
  await dialog(()=>f.page.locator('#invite-list button[data-id="'+other.id+'"]').click(),true);
  await ready(f,other);await choose(f,inv);await openNamed(f,firstName);
  assert.equal(f.moduleRequests.length,1);
  await expect(name).toHaveValue(firstName);assert.equal(registrationReads(f).filter(p=>p===terms(inv.id,named.registrationId)).length,2);
 }finally{await f.close();}
 const failed=await openCtx(a,on,{fail:true});
 try{
  await go(failed,inv);await expect(loader(failed)).toBeVisible();await expect(status(failed)).toContainText('couldn’t be loaded');
  await expect(l(failed,'registration-load-retry')).toBeVisible();await expect(panel(failed)).toBeHidden();
  assert.equal(failed.moduleRequests.length,1);assert.deepEqual(registrationReads(failed),[]);
  // Ordinary rerenders do not repeatedly re-request a failed import.
  await failed.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(status(failed)).toContainText('couldn’t be loaded');assert.equal(failed.moduleRequests.length,1);
  await l(failed,'registration-load-retry').click();
  await expect.poll(()=>failed.page.evaluate(()=>!document.getElementById('customer-registration-panel').hidden||
    document.getElementById('registration-load-status').textContent.includes('couldn’t be loaded')),{timeout:20000}).toBe(true);
  if(await panel(failed).isHidden()){
   // Chromium may cache the failed import by URL for this document. Existing
   // user-guided fresh load is legitimate; no draft changes were made.
   await expect(status(failed)).toContainText('refreshing');
   await failed.page.reload({waitUntil:'domcontentloaded'});await ready(failed,inv);
  }
  await expect(loader(failed)).toBeHidden();await expect(panel(failed)).toBeVisible();
  assert.ok(failed.moduleRequests.length>=2&&failed.moduleRequests.length<=3);assert.deepEqual(registrationReads(failed),[]);
  await openNamed(failed,firstName);
 }finally{await failed.close();}
 const legacy=await openCtx(a,on,{legacy:true});
 try{
  await go(legacy,inv);await expect(panel(legacy)).toBeVisible();await expect(loader(legacy)).toBeHidden();
  assert.equal(legacy.moduleRequests.length,1,'old cached marker helper uses safe eager controller compatibility');
  assert.deepEqual(registrationReads(legacy),[]);await openNamed(legacy,firstName);
 }finally{await legacy.close();}
 // Native own registered names/terms/invitations and every excluded table
 // stayed exactly as seeded; no browser writes, financial or guest effects.
 for(const [table,rows] of Object.entries(snapshots))assert.deepEqual(await tableRows(table),rows);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);
 assert.equal((await live.list()).objects.length,0);assert.equal((await assets.list()).objects.length,0);
 assert.deepEqual(egress,[]);assert.deepEqual(allUnexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('REGISTRATION_LAZY_NATIVE default off/no producer zero heavy requests, current configured exact held module=1 across real account switch and staged guards; explicit failed-load recovery and old presentation cache positive; no browser writes, no actual registration or provider.');
});
