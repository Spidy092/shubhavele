import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,readdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {commitLocalPricingAtomicDecision as commit} from '../tools/rehearsal/operator-pricing-atomic-decision.mjs';
import {createLocalAtomicOfferMaterializer as materializer} from '../tools/rehearsal/operator-pricing-atomic-delivery.mjs';

import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
// NONSHIPPING read-only compiled Customer UI on the actual same native #1116
// atomic settled order. No real provider, payment, production or browser writes.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';

const dist=resolve(process.env.CUSTOMER_ATOMIC_PAID_READBACK_STATIC_DIST||'dist');
// Do not copy the settlement transport/proof/authorization implementation.
// Load the exact static String.raw literal from the already reviewed native
// fixture. Only broaden its disposable read-only allowlist for two existing
// ordinary compiled-app GETs. Test runner pins that source as a dependency.
async function existingFixtureWrapper(){
 const original=await readFile(resolve(root,'tests/customer-atomic-local-settlement.workerd.test.mjs'),'utf8');
 const begin='const wrapper=String.raw'+String.fromCharCode(96);
 const end=String.fromCharCode(96)+';\nasync function ddl';
 const a=original.indexOf(begin),b=original.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a);assert.equal(original.indexOf(begin,a+begin.length),-1);
 const wrapper=original.slice(a+begin.length,b);
 const from=String.raw`/^\/api\/invitations\/[a-f0-9-]+(?:\/orders|\/publication)?$/.test(path)))`;
 const to=String.raw`/^\/api\/invitations\/[a-f0-9-]+(?:\/orders|\/publication)?$/.test(path)||
  (req.method==='GET'&&(/^\/api\/invitations\/[a-f0-9-]+\/previews$/.test(path)||
  path==='/api/save-date/capabilities')&&!u.search)))`;
 assert.equal(wrapper.split(from).length,2);
 return wrapper.replace(from,to);
}
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await readFile(resolve(root,file),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}


test('ordinary compiled Customer reads paid pending and stable link from one exact local atomic order',{timeout:120000},async t=>{
 const wrapper=await existingFixtureWrapper();
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',
  TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME:'local-v1',TEST_CUSTOMER_ATOMIC_SETTLEMENT:'local-v1',
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',
  TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});

 const outgoing=[],outside=[],unexpected=[],errors=[],writes=[],reads=[];let runtime,browser,ctx;
 t.after(async()=>{try{if(ctx){await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'fictional-atomic-readback-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-readback-public'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},
   outboundService:'deny'},
  worker('publicOffer','fictional-atomic-readback-public'),
  {name:'guest',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],
    r2Buckets:{PUBLISHED_HTML:'public'},bindings:{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),guest=await runtime.getWorker('guest'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),DB=db,bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 for(const name of ['hosting-sold-order-carrier.sql','hosting-calendar-first-live-rehearsal.sql'])await ddl(db,'tests/fixtures/'+name);
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const session=async cookie=>json(await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),200);
 async function signIn(email,password){
  const signed=await post('/api/auth/sign-in/email',{email,password});
  const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
  const {user,session:native}=await session(cookie);assert.equal(user.emailVerified,true);assert.equal(native.userId,user.id);assert.equal(typeof native.id,'string');
  return {cookie,id:user.id,sessionId:native.id,email,password};
 }
 async function account(label){
  const email='fictional-settlement-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const previous=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(await post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!previous.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  return signIn(email,password);
 }
 const owner=await account('readback-owner');
 const makeDraft=async title=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
    body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  const row=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(row.owner_id,owner.id);
  return {id:created.id,api,version:saved.version,title,publicId:row.public_id};
 };
 const A=await makeDraft('Fictional atomic Customer payment readback');
 // Exact existing #763 synthetic local proof fixture, not an actual role,
 // login or production operation. Distinct fictional journal only; no product route or provider.
 for(const file of ['optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-atomic-decision.local.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 await ddl(db,'tests/fixtures/customer-atomic-unpaid-order-create.sql');
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('payment_orders','local_pricing_atomic_decisions')").first()).n,2);
 assert.equal((await publicDB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_pricing_atomic_decisions'").first()).n,0);
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',
 OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
 OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const deliveryEnv={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',ATOMIC_PRICING_AUTHORITY:DB,PUBLIC_OFFER_JOURNAL:publicDB};
 const rel=materializer(deliveryEnv,offerId);assert.ok(rel);
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();

 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}}),
  materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 await grant('pricing.read');await grant('pricing.edit');
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 const catalogue=await json(await app.fetch(origin+'/api/templates'),200);
 assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.sandboxPrice,null);assert.equal(catalogue.paymentCheckEnabled,false);
 const orderFor=async x=>{
  const v=await json(await post(x.api+'/orders',{customerPhone:'9000000000'},owner.cookie),200);
  const order=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(v.orderId).first();
  assert.equal(v.amountPaisa,17239);assert.equal(v.currency,'INR');assert.equal(v.entitled,false);assert.equal(order.state,'active');
  assert.equal(order.amount_paisa,17239);assert.notEqual(order.amount_paisa,Number(bindings.PAYMENT_PRICE_PAISA));
  assert.equal(order.hosting_days,null);assert.equal(order.hosting_offer,null);assert.equal(order.paid_at,null);
  const pin=await db.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(order.id).first();
  const intent=await db.prepare('SELECT * FROM local_atomic_unpaid_order_intents WHERE order_id=?').bind(order.id).first();
  const frozen=await db.prepare('SELECT * FROM revisions WHERE id=?').bind(order.revision_id).first();
  assert.equal(pin.amount_paisa,17239);assert.equal(pin.offer_version,1);assert.equal(pin.months,12);assert.equal(pin.paid_revision_id,order.revision_id);
  assert.equal(intent.owner_id,owner.id);assert.equal(intent.invitation_id,x.id);assert.equal(intent.revision_id,order.revision_id);assert.equal(intent.draft_version,x.version);
  assert.equal(frozen.draft_version,x.version);const d=JSON.parse(frozen.snapshot);assert.equal(d.title,x.title);assert.deepEqual(d._versions,{schema:1,template:1,renderer:1});
  return {order,pin,intent,frozen};
 };

 const a=await orderFor(A);
 const known={invitationId:A.id,orderId:a.order.id},guestUrl=origin+'/i/'+A.publicId+'/';
 const readEvidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const readRows=async()=>Promise.all(['invitations','revisions','media','preview_grants','reconciliation_cooldowns',
  'local_atomic_unpaid_order_intents','payment_orders','local_hosting_calendar_order_pin','payment_captures','entitlements',
  'publication_jobs','publication_live','calendar_first_live_rehearsal'].map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 const fake=await post('/__fixture/mark-owned-transport-paid',known,owner.cookie);assert.equal(fake.status,303);await fake.body?.cancel();
 const settled=await json(await post('/__fixture/settle-owned',known,owner.cookie),200);
 assert.equal(settled.status,'paid');assert.equal(settled.amountPaisa,17239);assert.equal(settled.orderId,a.order.id);assert.equal(settled.entitled,true);
 const nativeJob=await db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(A.id).first();
 assert.equal(nativeJob.generation,1);assert.equal(nativeJob.work_state,'queued');assert.equal(nativeJob.expires_at,null);assert.equal(nativeJob.revision_id,a.order.revision_id);
 const pendingRows=await readRows(),settledEvidence=await readEvidence();
 assert.deepEqual(settledEvidence,{creates:1,confirmations:1,statusReads:1,captureReads:1});
 const noGuest=await guest.fetch(guestUrl);assert.equal(noGuest.status,404);await noGuest.body?.cancel();

 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block',locale:'en-IN',timezoneId:'Asia/Kolkata'});
 const pos=owner.cookie.indexOf('=');await ctx.addCookies([{name:owner.cookie.slice(0,pos),value:owner.cookie.slice(pos+1),url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const allowed=new Set(['/api/templates','/api/invitations',A.api,A.api+'/previews',A.api+'/orders',A.api+'/publication','/api/save-date/capabilities']);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   if(req.method()!=='GET'){writes.push(req.method()+' '+u.pathname);return route.abort();}
   if(!(allowed.has(u.pathname)||u.pathname.startsWith('/api/auth/'))){unexpected.push(u.pathname);return route.abort();}
   const headers={cookie:owner.cookie,origin};const context=req.headers()['x-invitation-context'];if(context!==undefined)headers['x-invitation-context']=context;
   const r=await app.fetch(req.url(),{method:'GET',headers,redirect:'manual'});
   const raw=Buffer.from(await r.arrayBuffer());
   if([A.api+'/orders',A.api+'/publication','/api/templates'].includes(u.pathname)){
    assert.equal(r.status,200);reads.push({path:u.pathname,data:JSON.parse(raw)});
   }
   return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:raw});
  }
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(req.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/share-preview/')){
   unexpected.push(req.method()+' '+u.pathname);return route.abort();
  }
  let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 const hit=path=>reads.filter(r=>r.path===path);
 const nativeOrder=()=>hit(A.api+'/orders').at(-1)?.data?.order;
 const nativeStatus=()=>hit(A.api+'/publication').at(-1)?.data;
 await page.goto(origin+'/app/?invitation='+A.id);
 await expect(page.getByRole('heading',{name:'Edit invitation',exact:true})).toBeVisible({timeout:15000});
 await expect(page.getByLabel('Invitation title')).toHaveValue(A.title);
 await expect.poll(()=>nativeOrder()?.status).toBe('paid');
 await expect.poll(()=>nativeStatus()?.entitled).toBe(true);
 assert.equal(nativeOrder().orderId,a.order.id);assert.equal(nativeOrder().amountPaisa,17239);assert.equal(nativeOrder().currency,'INR');
 assert.equal(Object.hasOwn(nativeOrder(),'paymentSessionId'),false);
 assert.equal(nativeStatus().url,null);assert.equal(nativeStatus().hostingExpiresAt??null,null);
 assert.equal(nativeStatus().pending.generation,1);assert.equal(nativeStatus().pending.kind,'live');
 const nativeCatalogue=hit('/api/templates').at(-1).data;
 assert.equal(nativeCatalogue.checkoutEnabled,false);assert.equal(nativeCatalogue.paymentCheckEnabled,false);assert.equal(nativeCatalogue.sandboxPrice,null);
 const status=page.locator('#publication-status'),permanent=page.getByRole('link',{name:'Open permanent invitation',exact:true});
 await expect(status).toBeVisible();await expect(status).toContainText('Your invitation is being published.');
 await expect(page.locator('#checkout')).toBeHidden();await expect(page.locator('#refresh-payment')).toBeHidden();
 await expect(page.locator('#publish')).toBeHidden();await expect(permanent).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Download invitation QR',exact:true})).toHaveCount(0);
 // Wait for the bounded read-only dashboard boot and all routed API reads
 // to finish; this is not an assertion against an intermediate render.
 await page.waitForLoadState('networkidle');
 const pendingText=await status.innerText();
 assert.doesNotMatch(pendingText,/Hosting ends|Paid hosting ends/,'pending first publication has no active clock');
 assert.deepEqual(await readRows(),pendingRows);assert.deepEqual(await readEvidence(),settledEvidence);

 // Outside the browser only, the existing trusted local publication fixture
 // runs the two necessary canonical generation claims. No checkout/charges.
 await json(await post('/__fixture/run-paid-publication',known,owner.cookie),200);
 const receipt=await db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(A.id).first();
 assert.ok(receipt);const activation=JSON.parse(receipt.activation_json),raw=JSON.parse(receipt.receipt_json);
 assert.equal(activation.firstSuccess.orderId,a.order.id);assert.equal(activation.soldTerm.offerRevision,'standard-invitation:v1');
 assert.equal(activation.firstSuccess.firstSucceededAtMs,raw.uploaded);
 assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(raw.uploaded,12));
 await json(await post('/__fixture/run-paid-publication',known,owner.cookie),200);
 const fixed=await bucket.get('live/'+A.publicId+'/index.html');assert.ok(fixed);assert.equal(fixed.customMetadata.kind,'live');
 const html=await fixed.text();assert.match(html,/Fictional atomic Customer payment readback/);
 assert.equal(fixed.customMetadata.expiresAt,String(activation.expiresAtMs));
 const afterPublish=await readRows();assert.deepEqual(afterPublish.slice(0,10),pendingRows.slice(0,10));
 assert.deepEqual(await readEvidence(),settledEvidence);
 // Fresh existing owner GET, same opened draft. No browser publication mutation.
 const refresh=page.locator('#refresh-publication'),beforeReads=hit(A.api+'/publication').length;
 await expect(refresh).toBeVisible();await refresh.click();
 await expect.poll(()=>hit(A.api+'/publication').length).toBeGreaterThan(beforeReads);
 await expect(permanent).toBeVisible({timeout:12000});assert.equal(new URL(await permanent.getAttribute('href'),origin).href,guestUrl);
 assert.equal(nativeStatus().liveGeneration,2);assert.equal(nativeStatus().hostingExpiresAt,activation.expiresAtMs);
 const expiryLabel=await page.evaluate(value=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)),activation.expiresAtMs);
 await expect(status).toContainText('Hosting ends '+expiryLabel+'.');
 await expect(page.locator('#checkout')).toBeHidden();await expect(page.locator('#refresh-payment')).toBeHidden();
 const delivered=await guest.fetch(guestUrl);assert.equal(delivered.status,200);assert.equal(await delivered.text(),html);
 assert.deepEqual(await readRows(),afterPublish);assert.deepEqual(await readEvidence(),settledEvidence);
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Observed actual paid pending #publication-status: '+JSON.stringify(pendingText)+'; exact published link and immutable expiry subsequently verified.');
 // Formal C05 explicitly requires the site shown as paid while publication
 // is pending. Do this assertion LAST so a missing confirmation label does not
 // conceal the verified fixed link/term or imply settlement/publication failed.
 assert.match(pendingText,/\bpayment is confirmed\b|\bpaid\b|\bhosting entitlement\b/i,'paid publication pending must explicitly acknowledge the same order is funded');
});
