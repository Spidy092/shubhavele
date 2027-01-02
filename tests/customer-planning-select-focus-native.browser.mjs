import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../workers/application/customer-planning.mjs';

// Exact compiled current Customer app plus actual native Worker; reuse #820 fixture shape.
// The only configuration source is a deliberately fictional internal service
// fixture; no real settings, provider, customer, guest/RSVP, or financial data.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const modulePath=(id,m)=>'/api/invitations/'+id+'/planning/'+m;
const api=id=>'/api/invitations/'+id;
const excluded=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('REQ081 native ordinary keyboard planning Choose/Hide focus survives real acknowledgement without stealing navigation',{timeout:120000},async t=>{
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
  values['planning.'+m+'_enabled']=true;
  values['planning.'+m+'_entry_limit']=3;values['planning.'+m+'_label_limit']=80;
 }
 Object.assign(values,{'planning.budgets_currency':'XTS','planning.budgets_minor_unit_precision':2,'planning.budgets_amount_limit_minor':10000});
 let rows=CUSTOMER_PLANNING_SETTING_KEYS.map((key,i)=>({key,revision:i+1,value:values[key],recordedAt:1})),policyReads=0;
 const fixturePolicy=async req=>{
  assert.equal(new URL(req.url).hostname,'settings-fixture.invalid');assert.equal(req.method,'POST');
  const input=await req.json();assert.deepEqual(Object.keys(input).sort(),['group','requestReceivedAt']);assert.equal(input.group,'planning');assert.ok(Number.isSafeInteger(input.requestReceivedAt));
  policyReads++;return Response.json({group:input.group,observedAt:Date.now(),settings:structuredClone(rows)});
 };
 const egress=[],spec=(name,bindings,producer)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
  d1Databases:{DB:'planning-native-db'},r2Buckets:{DRAFTS:'planning-native-drafts',PUBLISHED_HTML:'planning-native-live',PUBLIC_ASSETS:'planning-native-assets'},
  ...(producer?{serviceBindings:{POLICY_READ:fixturePolicy}}:{}),outboundService:'deny'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[spec('off',base,true),spec('no-producer',{...base,CUSTOMER_PLANNING_LOCAL:'true'},false),spec('on',{...base,CUSTOMER_PLANNING_LOCAL:'true'},true),{
  name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',
  serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}
 }]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const off=await runtime.getWorker('off'),noProducer=await runtime.getWorker('no-producer'),on=await runtime.getWorker('on'),db=await runtime.getD1Database('DB','on');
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
 assert.equal((await json(await send(off,api(a.id)),200)).planning,undefined);
 assert.equal((await json(await send(noProducer,api(a.id)),200)).planning,undefined);
 assert.equal((await send(off,modulePath(a.id,'tasks'))).status,404);
 assert.equal((await send(noProducer,modulePath(a.id,'tasks'))).status,404);
 const caps=(await json(await send(on,api(a.id)),200)).planning.modules;
 assert.equal(caps.tasks.available,true);assert.equal(caps.seating.available,true);assert.equal(caps.accommodation.available,true);assert.equal(caps.budgets.available,true);
 assert.equal(await count('customer_planning_modules'),0);

 // Fixture setup uses the same existing actual verified-owner native
 // select/save/hide endpoint. No repeated all-module lifecycle; one hidden
 // Tasks record contains a retained row, ready for actual keyboard choices.
 const m='tasks',taskPath=modulePath(a.id,m),configRef=caps.tasks.configRef;
 const command=(action,version,extra)=>send(on,taskPath,'POST',{action,version,configRef,expectedOwnerId:owner.id,...extra}).then(r=>json(r,200));
 const selectedSetup=await command('select',0,{selected:true});assert.equal(selectedSetup.version,1);assert.equal(selectedSetup.selected,true);
 const entry={id:crypto.randomUUID(),label:'Fictional retained task',done:true};
 const savedSetup=await command('save',1,{items:[entry]});assert.equal(savedSetup.version,2);assert.deepEqual(savedSetup.items,[entry]);
 const hiddenSetup=await command('select',2,{selected:false});assert.equal(hiddenSetup.version,3);assert.equal(hiddenSetup.selected,false);
 const originalTask=await planningRow(a.id,m);assert.equal(originalTask.selected,0);assert.deepEqual(JSON.parse(originalTask.items_json),[entry]);
 assert.equal(await count('customer_planning_modules'),1);
 const exe=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 const browser=await chromium.launch({headless:true,...(exe?{executablePath:exe}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const posts=[],reads=[],unexpected=[],pageErrors=[],ownedDetails=[],draftWrites=[];
 const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
 let held=null;
 t.after(async()=>{held?.release.resolve();await browser.close();});
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const i=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const planningPaths=new Set([taskPath]);
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'&&!(method==='POST'&&planningPaths.has(u.pathname))){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await on.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(u.pathname===api(a.id)){if(method==='GET'&&res.status===200)ownedDetails.push(JSON.parse(body));else if(method==='PUT')draftWrites.push({status:res.status,result:JSON.parse(body)});}
   if(planningPaths.has(u.pathname)){
    const result=JSON.parse(body);
    if(method==='GET')reads.push({path:u.pathname,status:res.status,result});
    else{
     const current=held;assert.ok(current,'unexpected unheld browser planning mutation');
     const record={path:u.pathname,request:r.postDataJSON(),status:res.status,result};
     posts.push(record);current.seen.resolve(record);await current.release.promise;
    }
   }
   const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];
   return route.fulfill({status:res.status,headers,body});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file})}
  catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 const panel=page.locator('#customer-planning-panel'),detail=page.locator('#customer-planning-detail'),select=page.locator('#customer-planning-select'),add=page.locator('#customer-planning-add'),save=page.locator('#customer-planning-save'),check=page.locator('#customer-planning-check');
 const module=m=>page.locator('#customer-planning-modules [data-planning-module="'+m+'"]');
 const items=page.locator('#customer-planning-items [data-planning-item]');
 const ready=async rec=>{await page.goto(origin+'/app/?invitation='+rec.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(rec.draft.title);await expect(page.locator('#draft-form')).toBeVisible()};
 const input=()=>items.first().locator('input[type="text"]').first(),done=()=>items.first().locator('input[type="checkbox"]');
 await ready(a);await expect(panel).toBeVisible();await expect(module(m)).toBeVisible();
 await module(m).click();await expect(detail).toBeVisible();await expect(select).toHaveText('Choose this tool');await expect(select).toBeEnabled();
 await expect(items).toBeHidden();
 const status=page.locator('#customer-planning-status'),title=page.locator('#draft-form [name=title]');
 const activeDescription=()=>page.evaluate(()=>{const el=document.activeElement;return {id:el?.id||null,tag:el?.tagName||null,name:el?.getAttribute('name')||null,text:el?.tagName==='BODY'?null:el?.textContent?.trim().slice(0,100)||null};});
 const observed=[];
 async function exercise(selectedBefore,deliberateMove){
  const prior=await planningRow(a.id,m);assert.equal(Boolean(prior.selected),selectedBefore);assert.equal(prior.items_json,originalTask.items_json);
  const label=selectedBefore?'Hide this tool':'Choose this tool',nextLabel=selectedBefore?'Choose this tool':'Hide this tool';
  await expect(select).toHaveText(label);await expect(select).toBeEnabled();await select.focus();await expect(select).toBeFocused();
  const capture={seen:deferred(),release:deferred()};held=capture;
  const response=page.waitForResponse(r=>new URL(r.url()).pathname===taskPath&&r.request().method()==='POST');
  let navigationHandle=null;
  try{
   await select.press('Enter');
   const actual=await capture.seen.promise;
   assert.equal(actual.status,200);assert.deepEqual(actual.request,{action:'select',version:prior.version,configRef,expectedOwnerId:owner.id,selected:!selectedBefore});
   assert.equal(actual.result.version,prior.version+1);assert.equal(actual.result.selected,!selectedBefore);
   const committed=await planningRow(a.id,m);assert.equal(committed.version,prior.version+1);assert.equal(Boolean(committed.selected),!selectedBefore);assert.equal(committed.items_json,originalTask.items_json);
   await expect(select).toBeDisabled();await expect(status).toHaveText('Updating tool…');
   const pending=await activeDescription();
   if(deliberateMove){
    // Actual user pointer + keyboard navigation, with no draft field edit.
    // Stable form fields outside redraw of the planning module remain mounted.
    await title.click();await page.keyboard.press('Tab');
    navigationHandle=await page.evaluateHandle(()=>document.activeElement);
    assert.ok(await page.evaluate(el=>el!==document.body&&el.id!=='customer-planning-select',navigationHandle));
   }
   const movedTo=await activeDescription();
   capture.release.resolve();const ack=await response;assert.equal(ack.status(),200);
   await expect(select).toHaveText(nextLabel);await expect(select).toBeEnabled();
   await expect(status).toHaveText(selectedBefore?'Tool hidden. Saved entries retained.':'Tool chosen.');
   if(selectedBefore)await expect(items).toBeHidden();
   else{await expect(input()).toHaveValue(entry.label);await expect(done()).toBeChecked();}
   // Let the existing event handler and post-ack rendering settle.
   await page.evaluate(()=>new Promise(requestAnimationFrame));
   const terminal=await activeDescription();
   const retainedFocus=deliberateMove?await page.evaluate(el=>el===document.activeElement,navigationHandle):
    await select.evaluate(el=>el===document.activeElement);
   assert.deepEqual(await planningRow(a.id,m),committed);
   observed.push({action:label,deliberateMove,pending,movedTo,terminal,retainedFocus,version:committed.version});
   t.diagnostic('Native planning selection focus '+JSON.stringify(observed.at(-1)));
   return retainedFocus;
  }finally{capture.release.resolve();held=null;await navigationHandle?.dispose();}
 }
 // Do not stop at the first focus mismatch: both deliberate operation paths
 // and the navigation-protection control must independently reach native ACK.
 const chooseFocus=await exercise(false,false);
 const hideFocus=await exercise(true,false);
 const movedFocus=await exercise(false,true);
 assert.equal(posts.length,3);assert.equal((await planningRow(a.id,m)).version,originalTask.version+3);assert.equal(await count('customer_planning_modules'),1);
 for(const k of ['seating','accommodation','budgets'])assert.equal(await planningRow(a.id,k),null);
 for(const k of ['tasks','seating','accommodation','budgets'])assert.equal(await planningRow(b.id,k),null);
 assert.deepEqual(await inviteRow(a.id),original);assert.deepEqual(await inviteRow(b.id),other);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);assert.deepEqual(draftWrites,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('All candidate terminal focus results '+JSON.stringify(observed));
 assert.equal(chooseFocus,true,'Keyboard Choose completion should restore the exact enabled initiating control when user has not moved');
 assert.equal(hideFocus,true,'Keyboard Hide completion should restore the exact enabled initiating control when user has not moved');
 assert.equal(movedFocus,true,'Actual user navigation while mutation is held must not be stolen');
});
