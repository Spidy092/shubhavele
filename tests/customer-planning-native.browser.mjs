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

// Exact compiled current Customer app plus actual native Worker, #346 candidate.
// The only configuration source is a deliberately fictional internal service
// fixture; no real settings, provider, customer, guest/RSVP, or financial data.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const modulePath=(id,m)=>'/api/invitations/'+id+'/planning/'+m;
const api=id=>'/api/invitations/'+id;
const excluded=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('actual local native Customer manual planning selection, persistence, configuration and invitation isolation',{timeout:240000},async t=>{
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
  values['planning.'+m+'_enabled']=m==='tasks'||m==='budgets';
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
 assert.equal(caps.tasks.available,true);assert.equal(caps.seating.available,false);assert.equal(caps.accommodation.available,false);assert.equal(caps.budgets.state,'incomplete');
 assert.equal(await count('customer_planning_modules'),0);

 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 let active=off;const posts=[],reads=[],unexpected=[],pageErrors=[],ownedDetails=[],draftWrites=[];
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const i=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const planningPaths=new Set([a.id,b.id].flatMap(id=>['tasks','seating','accommodation','budgets'].map(m=>modulePath(id,m))));
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),method=r.method();
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(method!=='GET'&&!(method==='POST'&&planningPaths.has(u.pathname))&&!(method==='PUT'&&u.pathname===api(a.id))){unexpected.push(method+' '+u.pathname);return route.abort()}
   const h=await r.allHeaders();delete h['content-length'];
   const res=await active.fetch(r.url(),{method,headers:h,redirect:'manual',...(r.postDataBuffer()?{body:r.postDataBuffer()}:{})});
   const body=Buffer.from(await res.arrayBuffer());
   if(u.pathname===api(a.id)){if(method==='GET'&&res.status===200)ownedDetails.push(JSON.parse(body));else if(method==='PUT')draftWrites.push({status:res.status,result:JSON.parse(body)});}
   if(planningPaths.has(u.pathname)){const result=JSON.parse(body);if(method==='GET')reads.push({path:u.pathname,status:res.status,result});else posts.push({path:u.pathname,request:r.postDataJSON(),status:res.status,result});}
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
 const clickPost=async button=>{const response=page.waitForResponse(r=>planningPaths.has(new URL(r.url()).pathname)&&r.request().method()==='POST');await button.click();return (await response).status()};
 await ready(a);await expect(panel).toBeHidden();assert.equal(reads.length,0);
 active=on;await ready(a);await expect(panel).toBeVisible();await expect(module('tasks')).toBeVisible();
 assert.equal(await count('customer_planning_modules'),0);assert.equal(posts.length,0);
 await module('tasks').click();await expect(detail).toBeVisible();await expect(select).toBeVisible();assert.equal(posts.length,0);
 assert.equal(await clickPost(select),200);await expect(add).toBeVisible();
 assert.equal(posts[0].request.action,'select');assert.equal(posts[0].request.selected,true);assert.equal(posts[0].request.expectedOwnerId,owner.id);
 await add.click();await expect(items).toHaveCount(1);
 await items.nth(0).locator('input[type="text"]').fill('Fictional task item');
 await items.nth(0).locator('input[type="checkbox"]').check();
 assert.equal(await clickPost(save),200);
 const saved=await planningRow(a.id,'tasks');assert.equal(saved.version,2);assert.equal(saved.selected,1);
 const savedItems=JSON.parse(saved.items_json);assert.equal(savedItems[0].label,'Fictional task item');assert.equal(savedItems[0].done,true);
 assert.equal(await clickPost(select),200);
 const hidden=await planningRow(a.id,'tasks');assert.equal(hidden.selected,0);assert.equal(hidden.items_json,saved.items_json);
 assert.equal(await clickPost(select),200);
 const restored=await planningRow(a.id,'tasks');assert.equal(restored.selected,1);assert.equal(restored.items_json,saved.items_json);
 await expect(items.nth(0).locator('input[type="text"]')).toHaveValue('Fictional task item');
 await items.nth(0).locator('input[type="text"]').fill('Fictional unstored stale edit');
 update('planning.tasks_label_limit',60);
 assert.equal(await clickPost(save),409);assert.deepEqual(await planningRow(a.id,'tasks'),restored);
 await expect(check).toBeVisible();await check.click();
 const status=page.locator('#customer-planning-status');
 await expect(status).toContainText('Planning configuration differs from this invitation');
 await expect(status).toContainText('Your staged entries are kept in this tab');
 await expect(save).toBeHidden();await expect(add).toBeHidden();await expect(items).toHaveCount(0);
 assert.equal(posts.length,5);assert.equal(reads.at(-1).status,200);
 const markerB=(await json(await send(on,api(a.id)),200)).planning.modules.tasks;
 assert.notEqual(markerB.configRef,caps.tasks.configRef);assert.equal(markerB.limits.labelLimit,60);
 assert.equal(reads.at(-1).result.configRef,markerB.configRef);
 assert.deepEqual(reads.at(-1).result.limits,markerB.limits);
 assert.equal(ownedDetails.at(-1).planning.modules.tasks.configRef,caps.tasks.configRef);
 assert.deepEqual(await planningRow(a.id,'tasks'),restored);

 // Actual existing owned draft conflict reload is the same-object detail refresh:
 // an explicit fictional independent edit changes only draft title. No browser
 // injected marker, production data, or new UI endpoint. Do not use normal
 // reopen here: its established leave guard explicitly discards staged input.
 const remote=await json(await send(on,api(a.id),'PUT',{version:a.version,draft:{...a.draft,title:'Fictional independently saved title'}}),200);
 const refreshedOriginal=await inviteRow(a.id);
 assert.equal(remote.version,a.version+1);
 await page.locator('#editor [name="title"]').fill('Fictional conflicting local title');
 await expect(page.locator('#conflict')).toBeVisible();
 assert.equal(draftWrites.length,1);assert.equal(draftWrites[0].status,409);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Use saved version',exact:true}).click();
 await expect(page.locator('#editor [name="title"]')).toHaveValue(remote.draft.title);
 await expect(status).toContainText('Planning configuration changed');
 assert.equal(ownedDetails.at(-1).planning.modules.tasks.configRef,markerB.configRef);
 assert.deepEqual(ownedDetails.at(-1).planning.modules.tasks.limits,markerB.limits);
 await expect(save).toBeHidden();assert.equal(posts.length,5);
 await check.click();
 await expect(status).toContainText('Saved planning changed');
 assert.equal(reads.at(-1).result.configRef,markerB.configRef);
 assert.deepEqual(reads.at(-1).result.limits,markerB.limits);
 const discard=page.locator('#customer-planning-discard');
 await expect(discard).toBeVisible();
 await expect(items.nth(0).locator('input[type="text"]')).toHaveValue('Fictional unstored stale edit');
 page.once('dialog',d=>d.accept());await discard.click();
 await expect(items.nth(0).locator('input[type="text"]')).toHaveValue('Fictional task item');
 assert.deepEqual(await planningRow(a.id,'tasks'),restored);

 // A separately reloaded ordinary invitation has no selected module or data
 // from the other invitation, and never automatically writes to either row.
 await ready(b);await expect(panel).toBeVisible();await module('tasks').click();await expect(select).toBeVisible();
 assert.equal(await planningRow(b.id,'tasks'),null);
 update('planning.tasks_enabled',false);await ready(remote);await expect(panel).toBeHidden();
 assert.deepEqual(await planningRow(a.id,'tasks'),restored);
 update('planning.tasks_enabled',true);await ready(remote);await expect(panel).toBeVisible();await module('tasks').click();
 await expect(items.nth(0).locator('input[type="text"]')).toHaveValue('Fictional task item');
 assert.deepEqual(await planningRow(a.id,'tasks'),restored);
 assert.equal(posts.length,5);assert.equal(await count('customer_planning_modules'),1);
 // Independently configure all remaining manual modules. Synthetic currency
 // and precision are explicit fixture values; the UI never initiates payment.
 update('planning.seating_enabled',true);update('planning.accommodation_enabled',true);
 update('planning.budgets_currency','XTS');update('planning.budgets_minor_unit_precision',2);update('planning.budgets_amount_limit_minor',10000);
 await ready(remote);
 for(const [m,label] of [['seating','Fictional table label'],['accommodation','Fictional room label'],['budgets','Fictional budget item']]){
  await expect(module(m)).toBeVisible();await module(m).click();await expect(select).toBeVisible();
  assert.equal(await clickPost(select),200);await expect(add).toBeVisible();await add.click();await expect(items).toHaveCount(1);
  await items.nth(0).locator('input[type="text"]').first().fill(label);
  if(m==='budgets')await items.nth(0).locator('input[type="text"]').nth(1).fill('12.34');
  assert.equal(await clickPost(save),200);
  const stored=await planningRow(a.id,m),entry=JSON.parse(stored.items_json)[0];assert.equal(stored.version,2);assert.equal(stored.selected,1);assert.equal(entry.label,label);
  if(m==='budgets'){assert.equal(stored.currency,'XTS');assert.equal(stored.minor_unit_precision,2);assert.equal(entry.amountMinor,1234);await expect(page.locator('#customer-planning-total')).toContainText('12.34')}
  else{assert.deepEqual(Object.keys(entry).sort(),['id','label']);assert.equal(stored.currency,null);}
 }
 assert.equal(posts.length,11);assert.equal(await count('customer_planning_modules'),4);
 assert.deepEqual(await planningRow(a.id,'tasks'),restored);assert.equal(await planningRow(b.id,'tasks'),null);
 assert.deepEqual(await inviteRow(a.id),refreshedOriginal);assert.equal(refreshedOriginal.id,original.id);assert.equal(refreshedOriginal.owner_id,original.owner_id);assert.deepEqual(await inviteRow(b.id),other);
 assert.deepEqual(await Promise.all(excluded.map(count)),baseline);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(policyReads>0);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual gated native owner planning, explicit selection/save/hide/reselect retains exact items; stale configuration refused, old marker/B GET held, deliberate actual same-object owner-detail conflict reload and matching explicit Check/discard, disabled concealed, independent owner-local invitation, manual groups and pinned minor-unit budget; original/delivery/financial data unchanged.');
});
