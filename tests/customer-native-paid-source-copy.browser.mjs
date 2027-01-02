import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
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

import {addHostingCalendarMonthsIst,FIRST_HOSTING_SUCCESS_CONTRACT} from '../workers/application/hosting-calendar-term.mjs';
// NONSHIPPING actual compiled paid-source copy, reusing exact #1156 local
// native synthetic settlement/publisher only to establish funded original.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const digest=html=>createHash('sha256').update(html).digest('hex');
async function exactWrapper(){
 const original=await readFile(resolve(root,'tests/customer-atomic-local-settlement.workerd.test.mjs'),'utf8');
 const begin='const wrapper=String.raw'+String.fromCharCode(96),end=String.fromCharCode(96)+';\nasync function ddl';
 const a=original.indexOf(begin),b=original.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a);assert.equal(original.indexOf(begin,a+1),-1);
 const frozen=original.slice(a+begin.length,b);
 const prior="(?:\\/orders|\\/publication)?$",expanded="(?:\\/orders|\\/publication|\\/previews|\\/design-copy(?:\\/paid-source)?)?$";
 assert.equal(frozen.split(prior).length,2);
 const withPreviews=frozen.replace(prior,()=>expanded);
 const ordinary="path==='/api/invitations'||";
 assert.equal(withPreviews.split(ordinary).length,2);
 return withPreviews.replace(ordinary,()=>ordinary+"(req.method==='GET'&&path==='/api/save-date/capabilities'&&!u.search)||");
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

const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('actual compiled local paid-original copy preserves its original paid guest and creates one separate unpaid draft',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',
  TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME:'local-v1',TEST_CUSTOMER_ATOMIC_SETTLEMENT:'local-v1',
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',
  TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',
  INVITATION_DESIGN_COPY_LOCAL:'true',INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL:'local-v1',INVITATION_DESIGN_SWITCH_LOCAL:'true',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:await exactWrapper(),resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,fence=null,browser,context;
 t.after(async()=>{try{if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}finally{try{await browser?.close();}finally{fence?.release.resolve();await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 async function fenceService(r){
  if(r.method!=='POST'||new URL(r.url).pathname!=='/held'||!fence||fence.taken)return new Response(null,{status:404});
  const h=fence;h.taken=true;h.ready.resolve();await h.release.promise;
  return new Response(null,{status:204});
 }
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'fictional-atomic-settlement-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-settlement-public'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},
   serviceBindings:{FENCE:fenceService},outboundService:'deny'},
  {name:'app-paid-copy-off',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings:{...bindings,INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL:''},
   d1Databases:{DB:'fictional-atomic-settlement-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-settlement-public'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},
   serviceBindings:{FENCE:fenceService},outboundService:'deny'},
  worker('publicOffer','fictional-atomic-settlement-public'),
  {name:'guest',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],
    r2Buckets:{PUBLISHED_HTML:'public'},bindings:{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),off=await runtime.getWorker('app-paid-copy-off'),guest=await runtime.getWorker('guest'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),DB=db,bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 for(const name of ['hosting-sold-order-carrier.sql','hosting-calendar-first-live-rehearsal.sql'])await ddl(db,'tests/fixtures/'+name);
 const json=async(value,status)=>{const r=await value;assert.equal(r.status,status,await r.clone().text());return r.json();};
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
 const owner=await account('paid-copy-ui-owner');
 const makeDraft=async title=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
    body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  const row=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(row.owner_id,owner.id);
  return {id:created.id,api,version:saved.version,title,publicId:row.public_id};
 };
 const A=await makeDraft('Fictional atomic first publication'),B=await makeDraft('Fictional ordinary unpaid copy');
 const copySql=await readFile(resolve(root,'workers/application/optional-migrations/template-draft-copy/0001.sql'),'utf8');
 await db.batch(copySql.split(/^-- @statement\s*$/m).slice(1).map(x=>db.prepare(x.replace(/^\s*--.*$/gm,'').trim())));
 await ddl(db,'tests/fixtures/template-draft-switch.local.sql');

 const copyPath=A.api+'/design-copy',paidPath=copyPath+'/paid-source';
 const planUrl=(path,version)=>path+'?'+new URLSearchParams({draftVersion:String(version),targetTemplateId:'classic-ivory'});
 const ownContext={'x-invitation-context':encodeURIComponent(owner.id)};
 const sendCopy=(path,method='GET',body,options={})=>(options.worker??app).fetch(origin+path,{
  method,redirect:'manual',headers:{origin,...((options.cookie??owner.cookie)?{cookie:options.cookie??owner.cookie}:{}),
   ...((options.context??true)?ownContext:{}),...(body?{'content-type':'application/json'}:{}),...(options.headers??{})},
  ...(body?{body:JSON.stringify(body)}:{})});
 const getOwned=(path=A.api,options={})=>json(sendCopy(path,'GET',undefined,options),200);
 const oldPlan=await json(sendCopy(planUrl(copyPath,A.version)),200);
 const beforeOwned=await getOwned();
 assert.deepEqual(beforeOwned.designCopy,{targetTemplateId:'classic-ivory',sourceVersion:A.version});
 assert.deepEqual(beforeOwned.designSwitch,{contract:'local-template-draft-switch/v1',sourceTemplateId:'naadu',sourceVersion:A.version,targetTemplateId:'classic-ivory'});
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
 const known=(x,data)=>({invitationId:x.id,orderId:data.order.id});
 const mark=(x,data)=>post('/__fixture/mark-owned-transport-paid',known(x,data),owner.cookie);
 const settle=(x,data,mode='exact',cookie=owner.cookie)=>post('/__fixture/settle-owned',{...known(x,data),mode},cookie);
 const run=(x,data)=>post('/__fixture/run-paid-publication',known(x,data),owner.cookie);
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const transport=()=>app.fetch(origin+'/__fixture/transport').then(r=>json(r,200));
 const rows=async names=>Promise.all(names.map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 const financialNames=['local_atomic_unpaid_order_intents','payment_orders','local_hosting_calendar_order_pin','payment_captures','entitlements','publication_jobs','publication_live','calendar_first_live_rehearsal'];
 const financial=()=>rows(financialNames);
 const state=async()=>[await rows(['invitations','revisions','media','preview_grants','reconciliation_cooldowns']),await financial(),
  (await DB.prepare('SELECT * FROM local_pricing_atomic_decisions ORDER BY version').all()).results,
  (await publicDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY version').all()).results];
 const stable=x=>origin+'/i/'+x.publicId+'/';
 const denied=async x=>{const r=await guest.fetch(stable(x));assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);await r.body?.cancel();};
 await denied(A);await denied(B);

 const fake=await mark(A,a);assert.equal(fake.status,303);await fake.body?.cancel();
 const paid=await json(await settle(A,a),200);
 assert.equal(paid.orderId,a.order.id);assert.equal(paid.status,'paid');assert.equal(paid.entitled,true);
 // Exact native generation from this settlement receipt. Only one claim for
 // gen1 first success and one necessary fixed calendar bridge gen2.
 const beforePublish=await rows(financialNames.slice(0,5)),beforePublishTransport=await evidence();
 await json(await run(A,a),200);
 const firstLive=await bucket.get('live/'+A.publicId+'/index.html'),firstArchive=await bucket.get('history/'+A.publicId+'/1/index.html');
 assert.ok(firstLive&&firstArchive);const firstHtml=await firstLive.text(),archiveHtml=await firstArchive.text();
 assert.equal(firstHtml,archiveHtml);assert.match(firstHtml,/Fictional atomic first publication/);
 assert.equal(firstLive.customMetadata.kind,'calendar-first-live-v1');assert.equal(firstLive.customMetadata.revisionId,a.order.revision_id);
 const receipt=await db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(A.id).first();
 const activation=JSON.parse(receipt.activation_json),raw=JSON.parse(receipt.receipt_json);
 assert.equal(raw.uploaded,firstLive.uploaded.getTime());assert.equal(raw.sha256,digest(firstHtml));assert.equal(raw.revisionId,a.order.revision_id);
 assert.equal(activation.soldTerm.offerRevision,offerId+':v1');assert.equal(activation.soldTerm.paidRevisionId,a.order.revision_id);
 assert.equal(activation.firstSuccess.contract,FIRST_HOSTING_SUCCESS_CONTRACT);assert.equal(activation.firstSuccess.orderId,a.order.id);
 assert.equal(activation.firstSuccess.firstSucceededAtMs,firstLive.uploaded.getTime());
 assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(firstLive.uploaded.getTime(),12));
 const bridge=await db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? AND generation=2').bind(A.id).first();
 assert.equal(bridge.revision_id,a.order.revision_id);assert.equal(bridge.expires_at,activation.expiresAtMs);
 await json(await run(A,a),200);
 const current=await db.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(A.id).first();
 assert.equal(current.generation,2);assert.equal(current.expires_at,activation.expiresAtMs);
 const fixed=await bucket.get('live/'+A.publicId+'/index.html'),fixedArchive=await bucket.get('history/'+A.publicId+'/2/index.html');
 const fixedHtml=await fixed.text();assert.equal(fixedHtml,await fixedArchive.text());assert.equal(fixed.customMetadata.kind,'live');
 assert.equal(fixed.customMetadata.sha256,digest(fixedHtml));assert.equal(fixedHtml.split('\n').slice(2).join('\n'),firstHtml.split('\n').slice(2).join('\n'));
 const ownerStatus=await json(await app.fetch(origin+A.api+'/publication',{headers:{cookie:owner.cookie}}),200);
 assert.equal(ownerStatus.entitled,true);assert.equal(ownerStatus.liveGeneration,2);assert.equal(ownerStatus.hostingExpiresAt,activation.expiresAtMs);
 assert.equal(new URL(ownerStatus.url,origin).href,stable(A));
 const guestResponse=await guest.fetch(stable(A));assert.equal(guestResponse.status,200);assert.equal(await guestResponse.text(),fixedHtml);
 await denied(B);assert.deepEqual(await rows(financialNames.slice(0,5)),beforePublish);assert.deepEqual(await evidence(),beforePublishTransport);


 const dist=resolve(process.env.CUSTOMER_PAID_COPY_NATIVE_DIST||'dist');
 const defaultDist=process.env.CUSTOMER_PAID_COPY_DEFAULT_DIST?resolve(process.env.CUSTOMER_PAID_COPY_DEFAULT_DIST):null;
 // The ordinary runtime-off gate is always tested. Supply an independent
 // default build directory to additionally execute the compile-time hold.
 const paidKind='paid-current-saved-draft',paidMarker={targetTemplateId:'classic-ivory',sourceVersion:A.version,sourceKind:paidKind};
 const beforeEdit=await getOwned();assert.deepEqual(beforeEdit.designCopy,paidMarker);assert.equal(beforeEdit.designSwitch,undefined);
 const originalBeforeEdit=await state(),copyReceipts=()=>rows(['invitation_design_copy_receipts']).then(x=>x[0]),gateway=await evidence();
 assert.deepEqual(await copyReceipts(),[]);
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const i=owner.cookie.indexOf('=');await context.addCookies([{name:owner.cookie.slice(0,i),value:owner.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),outside=[],unexpected=[],errors=[],reads=[],writes=[],blockedImages=[];
 page.on('pageerror',error=>errors.push(error.message));
 let selectedVariant='on',staticDist=dist,loseNext=false,createdId=null;
 const copyPaths=new Set([A.api+'/design-copy',A.api+'/design-copy/paid-source',B.api+'/design-copy']);
 await context.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url());
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['media','image'].includes(request.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname)){
   blockedImages.push(u.pathname);return route.abort();
  }
  if(u.pathname.startsWith('/api/')){
   const targetApi=createdId?'/api/invitations/'+createdId:null;
   const allowed=new Set(['/api/templates','/api/invitations','/api/save-date/capabilities',...copyPaths,
    ...[A.api,B.api,...(targetApi?[targetApi]:[])].flatMap(p=>[p,p+'/orders',p+'/previews',p+'/publication'])]);
   const write=request.method()==='POST'&&u.pathname===paidPath&&!u.search;
   if(!(allowed.has(u.pathname)||u.pathname.startsWith('/api/auth/'))||request.method()!=='GET'&&!write){
    unexpected.push(request.method()+' '+u.pathname);return route.abort();
   }
   const headers=await request.allHeaders();
   const r=await (selectedVariant==='off'?off:app).fetch(request.url(),{method:request.method(),headers,body:write?request.postDataBuffer():undefined,redirect:'manual'});
   const raw=Buffer.from(await r.arrayBuffer());
   if(write){
    const receipt=JSON.parse(raw);writes.push({path:u.pathname,body:request.postDataJSON(),receipt,status:r.status});
    if(typeof receipt.invitationId==='string'&&[200,201].includes(r.status))createdId=receipt.invitationId;
    if(loseNext){loseNext=false;assert.equal(r.status,201);return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'fictional_paid_copy_ack_lost'})});}
   }else if(copyPaths.has(u.pathname)||[A.api,B.api,targetApi].includes(u.pathname))
    reads.push({path:u.pathname,query:Object.fromEntries(u.searchParams),status:r.status,value:JSON.parse(raw)});
   return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:raw});
  }
  if(request.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/share-preview/')){
   unexpected.push(request.method()+' '+u.pathname);return route.abort();
  }
  let file=resolve(staticDist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(staticDist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 const panel=page.locator('#design-copy-panel'),review=page.locator('#design-copy-review'),planPanel=page.locator('#design-copy-plan'),
  confirm=page.locator('#design-copy-confirm'),cancel=page.locator('#design-copy-cancel'),retry=page.locator('#design-copy-retry'),open=page.locator('#design-copy-open'),status=page.locator('#design-copy-status');
 const heading=page.getByRole('heading',{name:'Edit invitation',exact:true});
 const entry=x=>origin+'/app/?invitation='+x.id;
 const openSaved=async(x,title=x.title)=>{
  await page.goto(entry(x));await expect(heading).toBeVisible({timeout:15000});
  await expect(page.getByLabel('Invitation title')).toHaveValue(title);await expect(page.locator('#save-state')).toHaveAttribute('data-save-status','saved');
 };
 const routeReads=p=>reads.filter(x=>x.path===p);
 const reloadSaved=async x=>{
  await page.reload();const card=page.locator('#invite-list button[data-id="'+x.id+'"]');
  await expect(card).toBeVisible({timeout:15000});if(await card.getAttribute('aria-current')!=='true')await card.click();
  await expect(heading).toBeVisible({timeout:15000});
 };
 // Both independent release conditions: exact runtime marker absent, and
 // optionally compiled default UI with actual marker present but no local gate.
 selectedVariant='off';await openSaved(A);await expect(panel).toBeHidden();
 assert.equal(routeReads(A.api).at(-1).value.designCopy,undefined);assert.equal(writes.length,0);
 if(defaultDist){
  selectedVariant='on';staticDist=defaultDist;await openSaved(A);
  await expect(panel).not.toHaveAttribute('data-paid-local-origin',origin);await expect(panel).toBeHidden();
  assert.deepEqual(routeReads(A.api).at(-1).value.designCopy,paidMarker);assert.equal(writes.length,0);
 }
 // Existing ordinary unpaid copy remains available independently with paid
 // flag off. Read old route plan and cancel, without producing another draft.
 staticDist=dist;selectedVariant='off';await openSaved(B);await expect(review).toBeVisible();await expect(review).toHaveText('Review a new design copy');
 await review.click();await expect(planPanel).toBeVisible();await expect(confirm).toBeEnabled();
 assert.equal(routeReads(B.api+'/design-copy').at(-1).status,200);assert.equal(Object.hasOwn(routeReads(B.api+'/design-copy').at(-1).value,'sourceKind'),false);
 await cancel.click();await expect(planPanel).toBeHidden();assert.equal(writes.length,0);
 assert.deepEqual(await state(),originalBeforeEdit);assert.deepEqual(await copyReceipts(),[]);

 selectedVariant='on';await openSaved(A);await expect(review).toHaveText('Review copying this paid invitation');await expect(review).toBeEnabled();
 await expect(panel).toHaveAttribute('data-paid-local-origin',origin);
 await expect(page.locator('#design-switch-panel')).toBeHidden();
 // Old legacy pending created from the real native unpaid plan before pay,
 // same source version. It must not be silently reinterpreted as paid mode.
 const key='shv:design-copy-intent:v1:'+encodeURIComponent(owner.id)+':'+A.id;
 const legacyPending={sourceId:A.id,sourceVersion:A.version,targetTemplateId:'classic-ivory',planRef:oldPlan.planRef,copyIntentId:crypto.randomUUID()};
 await page.evaluate(({key,value})=>sessionStorage.setItem(key,JSON.stringify(value)),{key,value:legacyPending});
 const paidReadsBefore=routeReads(paidPath).length,oldReadsBefore=routeReads(copyPath).length;
 await reloadSaved(A);await expect(status).toContainText('previous copy');await expect(review).toBeHidden();await expect(retry).toBeHidden();await expect(open).toBeHidden();
 assert.equal(routeReads(paidPath).length,paidReadsBefore);assert.equal(routeReads(copyPath).length,oldReadsBefore);assert.equal(writes.length,0);
 assert.deepEqual(await state(),originalBeforeEdit);assert.deepEqual(await copyReceipts(),[]);
 // Only the disposable fixture clears its deliberately seeded old intent;
 // no product recovery path or implicit old-to-new intent conversion.
 await page.evaluate(key=>sessionStorage.removeItem(key),key);
 // A real private save AFTER payment may differ from the immutable paid
 // revision. Copy the explicitly reviewed current saved source, not that old
 // published version. Inert media references remain on source only.
 const sourceBefore=await json(await app.fetch(origin+A.api,{headers:{cookie:owner.cookie}}),200);
 const asset='fictional_paid_copy_asset01';
 await db.prepare('INSERT INTO media(id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .bind(asset,A.id,'fictional-inert-paid-copy','image/webp',1,1,1,'0'.repeat(64),Date.now()).run();
 const sourceAfter=await json(await app.fetch(origin+A.api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
  body:JSON.stringify({version:sourceBefore.version,draft:{...sourceBefore.draft,title:'Current private saved text only',mapUrl:'https://example.invalid/map',
    coverImageAssetId:asset,coverImageAlt:'Fictional private image',sections:[{id:'carry',type:'text',enabled:true,title:'Fictional carry',text:'Current version wording'},
    {id:'retain',type:'gallery',enabled:true,title:'Fictional private gallery',images:[{assetId:asset,alt:'Private'}]}]}})}),200);
 assert.equal(sourceAfter.version,sourceBefore.version+1);
 assert.equal(JSON.parse(a.frozen.snapshot).title,A.title);
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(a.order.revision_id).first(),a.frozen);


 const before=await state(),originalRow=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(A.id).first();
 await openSaved(A,'Current private saved text only');
 await expect(review).toHaveText('Review copying this paid invitation');await expect(review).toBeEnabled();
 const marker=routeReads(A.api).at(-1).value.designCopy;
 assert.deepEqual(marker,{...paidMarker,sourceVersion:sourceAfter.version});
 const checkPlan=async()=>{
  const prior=routeReads(paidPath).length;await review.click();await expect(planPanel).toBeVisible();await expect(confirm).toBeEnabled();
  assert.equal(routeReads(paidPath).length,prior+1);const read=routeReads(paidPath).at(-1);
  assert.equal(read.status,200);assert.equal(read.query.draftVersion,String(sourceAfter.version));const plan=read.value;
  assert.equal(plan.sourceKind,paidKind);assert.equal(plan.sourceId,A.id);assert.equal(plan.sourceVersion,sourceAfter.version);
  assert.deepEqual(plan.targetPins,{schema:1,template:1,renderer:1});assert.equal(plan.targetTemplateId,'classic-ivory');
  assert.ok(plan.willCopy.sections.some(x=>x.id==='carry'));assert.ok(plan.staysInOriginal.sections.some(x=>x.id==='retain'));
  await expect(status).toContainText('current private saved draft');await expect(status).toContainText('remain unchanged');
  await expect(page.locator('#design-copy-stays')).toContainText('Photo gallery');
  return plan;
 };
 const firstPlan=await checkPlan();assert.deepEqual(await state(),before);assert.equal(writes.length,0);
 await cancel.click();await expect(planPanel).toBeHidden();await expect(review).toBeVisible();
 assert.deepEqual(await state(),before);assert.deepEqual(await copyReceipts(),[]);assert.equal(writes.length,0);
 const reviewed=await checkPlan();assert.equal(reviewed.planRef,firstPlan.planRef);
 loseNext=true;await confirm.click();await expect.poll(()=>writes.length,{timeout:15000}).toBe(1);await expect(retry).toBeVisible({timeout:15000});
 assert.equal(writes[0].status,201);assert.equal(writes[0].path,paidPath);assert.equal(writes[0].body.reviewed,true);
 assert.equal(writes[0].body.draftVersion,sourceAfter.version);assert.equal(writes[0].body.expectedOwnerId,owner.id);assert.equal(writes[0].body.planRef,reviewed.planRef);
 assert.ok(createdId&&createdId!==A.id&&createdId!==B.id);assert.equal(writes[0].receipt.version,1);
 const pending=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key);
 assert.deepEqual(pending,{sourceId:A.id,sourceVersion:sourceAfter.version,targetTemplateId:'classic-ivory',planRef:reviewed.planRef,copyIntentId:writes[0].body.copyIntentId,sourceKind:paidKind});
 const after=await state();assert.deepEqual(after[0][0].filter(x=>x.id!==createdId),before[0][0]);assert.deepEqual(after[0].slice(1),before[0].slice(1));assert.deepEqual(after.slice(1),before.slice(1));
 assert.equal((await copyReceipts()).length,1);
 await reloadSaved(A);await expect(retry).toBeVisible();assert.equal(writes.length,1);assert.deepEqual(await state(),after);
 await retry.click();await expect.poll(()=>writes.length,{timeout:15000}).toBe(2);await expect(open).toBeVisible();
 assert.equal(writes[1].status,200);assert.equal(writes[1].path,paidPath);assert.deepEqual(writes[1].body,writes[0].body);
 assert.deepEqual(writes[1].receipt,{...writes[0].receipt,replayed:true});assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),null);
 assert.equal(routeReads(copyPath).length,oldReadsBefore); // no paid→ordinary endpoint fallback
 assert.deepEqual(await state(),after);assert.equal((await copyReceipts()).length,1);
 // Explicit receipt action opens the exact separate unpaid native draft.
 await open.click();await expect(page.locator('#invite-list button[data-id="'+createdId+'"]')).toHaveAttribute('aria-current','true');
 await expect(page.getByLabel('Invitation title')).toHaveValue('Current private saved text only');
 const copied=await getOwned('/api/invitations/'+createdId),targetRow=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(createdId).first();
 assert.equal(copied.version,1);assert.equal(copied.draft.templateId,'classic-ivory');assert.equal(copied.draft.mapUrl,'');assert.equal(copied.draft.coverImageAssetId,'');
 assert.deepEqual(copied.draft.sections.map(x=>x.id),['carry']);assert.equal(copied.draft.sections[0].text,'Current version wording');
 assert.deepEqual(copied.draft._versions,{schema:1,template:1,renderer:1});
 assert.notEqual(targetRow.public_id,A.publicId);assert.equal(targetRow.owner_id,owner.id);
 for(const table of ['revisions','payment_orders','entitlements','publication_jobs','publication_live','preview_grants','media'])
  assert.equal((await db.prepare('SELECT count(*) n FROM '+table+' WHERE invitation_id=?').bind(createdId).first()).n,0,table);
 assert.deepEqual(await db.prepare('SELECT * FROM invitations WHERE id=?').bind(A.id).first(),originalRow);
 const same=await bucket.get('live/'+A.publicId+'/index.html');assert.equal(await same.text(),fixedHtml);assert.equal(same.etag,fixed.etag);assert.deepEqual(same.customMetadata,fixed.customMetadata);
 const originalGuest=await guest.fetch(stable(A));assert.equal(originalGuest.status,200);assert.equal(await originalGuest.text(),fixedHtml);
 await denied({publicId:targetRow.public_id});assert.deepEqual(await evidence(),gateway);
 // Exact already-sent paid pending becomes stale after a deliberate later
 // private source save. Even a valid past receipt cannot replay silently
 // from this newer scope. No new plan/old-route fallback/POST.
 const latest=await getOwned();
 const updated=await json(await app.fetch(origin+A.api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
  body:JSON.stringify({version:latest.version,draft:{...latest.draft,title:'Fictional later private edit'}})}),200);
 assert.equal(updated.version,latest.version+1);
 const postEdit=await state(),priorPaid=routeReads(paidPath).length;
 await page.evaluate(({key,value})=>sessionStorage.setItem(key,JSON.stringify(value)),{key,value:pending});
 await openSaved(A,'Fictional later private edit');
 await expect(status).toContainText('previous copy');await expect(review).toBeHidden();await expect(retry).toBeHidden();await expect(open).toBeHidden();
 assert.equal(routeReads(paidPath).length,priorPaid);assert.equal(routeReads(copyPath).length,oldReadsBefore);assert.equal(writes.length,2);
 assert.deepEqual(await state(),postEdit);assert.deepEqual(postEdit[0].slice(1),after[0].slice(1));assert.deepEqual(postEdit.slice(1),after.slice(1));
 assert.equal((await copyReceipts()).length,1);assert.deepEqual(await evidence(),gateway);
 const stillLive=await guest.fetch(stable(A));assert.equal(stillLive.status,200);assert.equal(await stillLive.text(),fixedHtml);await denied({publicId:targetRow.public_id});
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual compiled paid-original local copy: independent default gate and ordinary copy, native same-mode reviewed current saved source, lost ACK followed by exact same-intent paid-route replay, distinct unpaid draft, old paid original/order/pin/guest bytes held, wrong-mode and stale-version pending held without fallback. No real provider/payment/release.');
});
