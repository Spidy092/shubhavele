import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {commitLocalPricingAtomicDecision as commit} from '../tools/rehearsal/operator-pricing-atomic-decision.mjs';
import {createLocalAtomicOfferMaterializer as materializer} from '../tools/rehearsal/operator-pricing-atomic-delivery.mjs';

import {addHostingCalendarMonthsIst,FIRST_HOSTING_SUCCESS_CONTRACT} from '../workers/application/hosting-calendar-term.mjs';
// NONSHIPPING focused native settlement and canonical first publication
// of the exact #1071 atomic order; no real provider or payment route.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const digest=html=>createHash('sha256').update(html).digest('hex');
const wrapper=String.raw`
import {createApp} from './workers/application/index.mjs';
import {getIdentity} from './workers/application/auth.mjs';
import {settleLocalAtomicCheckout} from './workers/application/payments.mjs';
import {readPinnedPaidDraft} from './workers/application/pinned-revision.mjs';
import {renderInvitationHtml,getInvitationAssetIds} from './workers/shared/invitations.mjs';
import {runPublicationJobs} from './workers/application/publication.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
import {allocateLocalAtomicUnpaidOrder,readLocalAtomicActiveOrder} from './tests/fixtures/customer-atomic-unpaid-order-create.mjs';
const selectedVersion=1,operations=new Map(),transport=[];
let fakeFetch;
const offerEnvFor=env=>({APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',
 TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',
 ATOMIC_PRICING_AUTHORITY:env.DB,PUBLIC_OFFER_JOURNAL:env.PUBLIC_OFFER_JOURNAL});
function fakeRequest(input,options){
 const u=new URL(input),h=new Headers(options?.headers);
 if(u.origin!=='https://sandbox.cashfree.com'||h.get('x-client-id')!=='local-checkout-fixture'||
  h.get('x-client-secret')!=='local-checkout-fixture-secret')throw Error('not a fixture transport');
 return u;
}
const localAtomicCheckout={
 async allocate(env,scope){
  const key=JSON.stringify([scope.ownerId,scope.invitationId,scope.revisionId,scope.draftVersion,selectedVersion]);
  if(!operations.has(key))operations.set(key,crypto.randomUUID());
  return allocateLocalAtomicUnpaidOrder(env,offerEnvFor(env),{...scope,offerVersion:selectedVersion,operationId:operations.get(key)});
 },
 async readActive(env,scope){return readLocalAtomicActiveOrder(env,offerEnvFor(env),{...scope,offerVersion:selectedVersion});},
 async fetcher(input,options){
  const u=fakeRequest(input,options);
  if(options?.method!=='POST'||u.pathname!=='/pg/orders')throw Error('only native local create is allowed');
  const data=JSON.parse(options.body),r=await fakeFetch(input,options);
  transport.push({method:'POST',id:data.order_id,amount:data.order_amount,currency:data.order_currency,status:r.status});return r;
 }
};
const app=createApp({localAtomicCheckout}),fixture=checkoutFixture(app);
fakeFetch=globalThis.fetch; // exact original in-memory fake; never global fallback
async function ownedScope(req,env,ctx,body){
 const identity=await getIdentity(req,env);
 if(!identity?.emailVerified)return {status:401};
 const response=await app.fetch(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:req.headers}),env,ctx);
 if(response.status!==200)return {status:401};
 const native=await response.json();
 if(native?.user?.emailVerified!==true||native.user.id!==identity.id||typeof native.session?.id!=='string'||
  native.session.userId!==identity.id)return {status:401};
 if(typeof body?.invitationId!=='string'||typeof body?.orderId!=='string')return {status:404};
 const row=await env.DB.prepare('SELECT o.id,o.revision_id,i.draft_version,o.payment_session_id FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id WHERE o.id=? AND i.id=? AND i.owner_id=?')
  .bind(body.orderId,body.invitationId,identity.id).first();
 if(!row)return {status:404};
 return {scope:{ownerId:identity.id,invitationId:body.invitationId,orderId:row.id,revisionId:row.revision_id,
  draftVersion:row.draft_version,sessionId:native.session.id},session:row.payment_session_id};
}
function explicitFixture(env,req){
 return env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_CUSTOMER_ATOMIC_SETTLEMENT==='local-v1'&&
 env.TEST_HOSTING_SOLD_ORDER_CARRIER==='enabled'&&env.TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT==='local-v1'&&
 new URL(req.url).origin===env.APP_ORIGIN&&/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN)&&
 req.method==='POST'&&req.headers.get('origin')===env.APP_ORIGIN;
}
export default {async fetch(req,env,ctx){
 const u=new URL(req.url),path=u.pathname;
 if(u.origin!==env.APP_ORIGIN)return new Response(null,{status:404});
 if(path==='/__fixture/evidence'&&req.method==='GET')return fixture.fetch(req,env,ctx);
 if(path==='/__fixture/transport'&&req.method==='GET')return Response.json(transport);
 if(['/__fixture/mark-owned-transport-paid','/__fixture/settle-owned','/__fixture/run-paid-publication'].includes(path)){
  if(!explicitFixture(env,req))return new Response(null,{status:404});
  const body=await req.json(),owned=await ownedScope(req,env,ctx,body);
  if(!owned.scope)return Response.json({error:owned.status===401?'not-authorized':'not-found'},{status:owned.status});
  const {scope}=owned;
  if(path==='/__fixture/mark-owned-transport-paid'){
   if(!owned.session)return new Response(null,{status:409});
   // Existing fictional in-memory gateway only. Never return a fake capture
   // as product success until the actual verified settlement helper commits.
   return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',
    headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session:owned.session})}),env,ctx);
  }
  if(path==='/__fixture/run-paid-publication'){
   const paid=await env.DB.prepare("SELECT 1 n FROM entitlements e JOIN payment_orders o ON o.id=e.order_id WHERE e.invitation_id=? AND o.id=? AND o.state='paid'")
    .bind(scope.invitationId,scope.orderId).first();
   if(!paid)return new Response(null,{status:409});
   // Atomic ordinary scheduled intentionally remains disabled. Direct trusted
   // local one-job run uses existing canonical paid pin and renderer; fixture
   // excludes every media reference and never invokes payment reconciliation.
   return Response.json(await runPublicationJobs(env,{limit:1,render:async args=>{
    const draft=await readPinnedPaidDraft(env,args);
    if(getInvitationAssetIds(draft).length)throw Error('synthetic no-media scope required');
    return renderInvitationHtml(draft,{mediaUrl:()=>undefined});
   }}));
  }
  const mode=body.mode??'exact',allowed=['exact','order-amount','order-currency','order-id','order-reference','capture-amount',
    'capture-currency','capture-order','capture-not-final','capture-multiple','duplicate-capture','hold'];
  if(!allowed.includes(mode))return new Response(null,{status:400});
  let activeReads=0;
  const cap={...localAtomicCheckout,
   async readActive(localEnv,input){
    const r=await localAtomicCheckout.readActive(localEnv,input);activeReads++;
    // After the real final active receipt/pair observation, hold only the
    // fixture's acknowledgement before the actual native capture batch.
    if(mode==='hold'&&activeReads===2&&r.status==='active-recorded'){
     const delivered=await env.FENCE.fetch('https://fence.fixture.invalid/held',{method:'POST'});
     if(delivered.status!==204)throw Error('fixture fence unavailable');
    }
    return r;
   },
   async settlementFetcher(input,options){
    const target=fakeRequest(input,options);
    if(options?.method!=='GET'||![('/pg/orders/'+scope.orderId),('/pg/orders/'+scope.orderId+'/payments')].includes(target.pathname))
     throw Error('only exact synthetic settlement evidence reads');
    const response=await fakeFetch(input,options),value=await response.json(),payment=target.pathname.endsWith('/payments');
    transport.push({method:'GET',id:scope.orderId,payment,status:response.status});
    if(!payment){
     if(mode==='order-amount')value.order_amount=1;
     if(mode==='order-currency')value.order_currency='USD';
     if(mode==='order-id')value.order_id='shv_'+'e'.repeat(32);
     if(mode==='order-reference')value.cf_order_id='99999';
    }else if(Array.isArray(value)&&value.length===1){
     if(mode==='capture-amount')value[0].payment_amount=1;
     if(mode==='capture-currency')value[0].payment_currency='USD';
     if(mode==='capture-order')value[0].order_id='shv_'+'e'.repeat(32);
     if(mode==='capture-not-final')value[0].is_captured=false;
     if(mode==='capture-multiple')value.push({...value[0],cf_payment_id:'99999'});
     if(mode==='duplicate-capture')value[0].cf_payment_id='880'; // exact first fixture provider capture
    }
    return Response.json(value,{status:response.status});
   }
  };
  try{return Response.json(await settleLocalAtomicCheckout(env,scope,{localAtomicCheckout:cap}));}
  catch(e){return Response.json({error:e.code??'fixture-error'},{status:e.status??503});}
 }
 // Real existing ordinary paths, no direct provider proof/confirmation
 // or webhook. Actual order create composes the exact existing #1071 adapter.
 if(!(path.startsWith('/api/auth/')||path==='/api/templates'||path==='/api/invitations'||
  /^\/api\/invitations\/[a-f0-9-]+(?:\/orders|\/publication)?$/.test(path)))return new Response(null,{status:404});
 return app.fetch(req,env,ctx);
}};`;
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
test('exact native atomic unpaid order settles only matching fictional proof and reaches its canonical first publication',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',
  TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME:'local-v1',TEST_CUSTOMER_ATOMIC_SETTLEMENT:'local-v1',
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',
  TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime,fence=null;
 t.after(async()=>{fence?.release.resolve();await runtime?.dispose();assert.deepEqual(outgoing,[]);});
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
  worker('publicOffer','fictional-atomic-settlement-public'),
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
 let owner=await account('owner');const other=await account('other');assert.notEqual(owner.id,other.id);
 const makeDraft=async title=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
    body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  const row=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(row.owner_id,owner.id);
  return {id:created.id,api,version:saved.version,title,publicId:row.public_id};
 };
 const A=await makeDraft('Fictional atomic first publication'),B=await makeDraft('Fictional atomic negative proof');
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
 const a=await orderFor(A),b=await orderFor(B);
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
 const rejected=async(x,data,mode,code,status=409,cookie=owner.cookie)=>{
  const before=await state();assert.deepEqual(await json(await settle(x,data,mode,cookie),status),{error:code});assert.deepEqual(await state(),before);
 };
 await denied(A);await denied(B);assert.deepEqual((await bucket.list()).objects,[]);
 assert.deepEqual((await financial()).map(x=>x.length),[2,2,2,0,0,0,0,0]);
 const beforeFake=await state();const noAuthority=await evidence();
 assert.deepEqual(noAuthority,{creates:2,confirmations:0,statusReads:0,captureReads:0});
 await rejected(A,a,'exact','LOCAL_ATOMIC_SETTLEMENT_PROOF_UNAVAILABLE'); // actual fake order still ACTIVE
 for(const [x,data] of [[A,a],[B,b]]){const fake=await mark(x,data);assert.equal(fake.status,303);await fake.body?.cancel();}
 assert.deepEqual(await state(),beforeFake); // fake paid evidence itself grants nothing
 await rejected(A,a,'exact','not-authorized',401,'');
 await rejected(A,a,'exact','not-found',404,other.cookie);
 for(const mode of ['order-amount','order-currency','order-id','order-reference','capture-amount','capture-currency','capture-order','capture-not-final','capture-multiple']){
  await rejected(A,a,mode,'LOCAL_ATOMIC_SETTLEMENT_PROOF_UNAVAILABLE');
 }
 // Exact matching proof commits one capture/entitlement/native initial job
 // against original immutable v1 pin; no separate fixed-price test order.
 const paid=await json(await settle(A,a),200);assert.equal(paid.orderId,a.order.id);assert.equal(paid.entitled,true);assert.equal(paid.status,'paid');
 assert.equal(paid.amountPaisa,17239);assert.equal(paid.currency,'INR');assert.equal(paid.paymentSessionId,null);
 const [intents,orders,pins,captures,entitlements,jobs,live,register]=await financial();
 assert.equal(intents.length,2);assert.equal(orders.length,2);assert.equal(pins.length,2);assert.deepEqual(pins.find(p=>p.order_id===a.order.id),a.pin);assert.deepEqual(pins.find(p=>p.order_id===b.order.id),b.pin);
 assert.equal(captures.length,1);assert.equal(captures[0].provider_payment_id,'880');assert.equal(captures[0].order_id,a.order.id);
 assert.equal(captures[0].amount_paisa,17239);assert.equal(captures[0].currency,'INR');
 assert.equal(entitlements.length,1);assert.equal(entitlements[0].order_id,a.order.id);assert.equal(entitlements[0].invitation_id,A.id);
 assert.equal(jobs.length,1);assert.equal(jobs[0].generation,1);assert.equal(jobs[0].revision_id,a.order.revision_id);
 assert.equal(jobs[0].request_key,'purchase:'+a.order.id);assert.equal(jobs[0].expires_at,null);assert.equal(jobs[0].work_state,'queued');
 assert.deepEqual(live,[]);assert.deepEqual(register,[]);await denied(A);
 const paidNative=orders.find(o=>o.id===a.order.id),activeNative=orders.find(o=>o.id===b.order.id);
 assert.equal(paidNative.state,'paid');assert.ok(paidNative.paid_at);assert.equal(paidNative.payment_session_id,null);assert.deepEqual(activeNative,b.order);
 const countBeforeReplay=await evidence();await rejected(A,a,'exact','LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');assert.deepEqual(await evidence(),countBeforeReplay);
 const knownPaid=await json(await app.fetch(origin+A.api+'/orders',{headers:{cookie:owner.cookie}}),200);
 assert.equal(knownPaid.order.status,'paid');assert.equal(knownPaid.order.amountPaisa,17239);assert.equal(Object.hasOwn(knownPaid.order,'paymentSessionId'),false);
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
 // B's otherwise matching proof cannot reuse A's existing provider capture.
 await rejected(B,b,'duplicate-capture','LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
 // Hold the final observed active receipt, then change disposable native
 // scope immediately before the actual newly fenced capture batch executes.
 async function heldReject(change,after){
  const before=await financial(),h={ready:deferred(),release:deferred(),taken:false};assert.equal(fence,null);fence=h;
  const attempt=settle(B,b,'hold');
  let observed;
  try{
   const reached=await Promise.race([h.ready.promise.then(()=>({kind:'held'})),attempt.then(response=>({kind:'early-response',response}))]);
   if(reached.kind==='early-response')throw Error('fixture did not reach held final active receipt: '+reached.response.status+' '+await reached.response.text());
   await change();observed=await state();assert.deepEqual(await financial(),before);
  }finally{h.release.resolve();fence=null;}
  assert.deepEqual(await json(await attempt,409),{error:'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE'});
  assert.deepEqual(await state(),observed);assert.deepEqual(await financial(),before);
  await after?.();await denied(B);
 }
 // Session verified before proof but expired immediately before capture.
 const expiredSession=owner.sessionId;
 await heldReject(async()=>{
  assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind(Date.now()-1000,expiredSession,owner.id).run()).meta.changes,1);
 },async()=>{
  assert.equal((await session(owner.cookie))?.user??null,null);
  owner=await signIn(owner.email,owner.password);assert.notEqual(owner.sessionId,expiredSession);
 });
 // Owner changes after final receipt; never settle for the former owner.
 await heldReject(async()=>{
  assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(other.id,B.id,owner.id).run()).meta.changes,1);
 },async()=>{
  assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(owner.id,B.id,other.id).run()).meta.changes,1);
 });
 // The same-price newer private authority appears after the last valid pair
 // read. Native in-batch authority fence must still abort; public journal
 // remains old until explicit materialization, never a real price change.
 await heldReject(async()=>{
  assert.equal((await executeNativePricing(env,proof,save(2))).status,201);
  const second=publish(3,1);assert.equal((await call(second)).ok,true);
  assert.deepEqual(await commit(env,proof,second),recorded(2,'publish'));
 });
 const afterHeld=await evidence();await rejected(B,b,'exact','LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');assert.deepEqual(await evidence(),afterHeld);
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await rejected(B,b,'exact','LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
 const final=await financial();assert.deepEqual(final.map(x=>x.length),[2,2,2,1,1,2,1,1]);
 assert.deepEqual(final[1].find(o=>o.id===b.order.id),b.order);assert.deepEqual(final[2].find(p=>p.order_id===a.order.id),a.pin);
 assert.equal((await guest.fetch(stable(A))).status,200);await denied(B);
 const audit=await transport();assert.deepEqual(audit.filter(x=>x.method==='POST'),[
  {method:'POST',id:a.order.id,amount:172.39,currency:'INR',status:200},
  {method:'POST',id:b.order.id,amount:172.39,currency:'INR',status:200}
 ]);
 assert.ok(audit.every(x=>[a.order.id,b.order.id].includes(x.id)));assert.deepEqual(outgoing,[]);
 t.diagnostic('Same ordinary atomic native order -> matching fictional settlement -> one capture/entitlement/queued native job -> canonical first-success 12 India months and fixed bridge -> independent R2-only local guest. Rejected mismatched evidence, duplicate capture, held final session/owner/private decision races with no financial/publication mutation. No real provider, payment, launch or formal acceptance.');
});
