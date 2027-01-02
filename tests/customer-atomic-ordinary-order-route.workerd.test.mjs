import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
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

// Local-only ordinary create route, exact existing #1042 native allocator and
// simulated Cashfree transport. No real provider, capture, payment, entitlement,
// guest access, actual release, recipient, or publication capability.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const wrapper=`
import {createApp} from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
import {allocateLocalAtomicUnpaidOrder,readLocalAtomicActiveOrder} from './tests/fixtures/customer-atomic-unpaid-order-create.mjs';
// Fixed selected fictional offer revision is trusted fixture composition, not
// accepted from the HTTP request or inferred from a real commercial policy.
const selectedVersion=1,operations=new Map(),transport=[];
let fakeFetch,lostOnce=false,applicationAckLost=false;
const offerEnvFor=env=>({APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',
 TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',
 ATOMIC_PRICING_AUTHORITY:env.DB,PUBLIC_OFFER_JOURNAL:env.PUBLIC_OFFER_JOURNAL});
const localAtomicCheckout={
 async allocate(env,scope){
  const key=JSON.stringify([scope.ownerId,scope.invitationId,scope.revisionId,scope.draftVersion,selectedVersion]);
  if(!operations.has(key))operations.set(key,crypto.randomUUID());
  return allocateLocalAtomicUnpaidOrder(env,offerEnvFor(env),{...scope,offerVersion:selectedVersion,operationId:operations.get(key)});
 },
 async readActive(env,scope){
  return readLocalAtomicActiveOrder(env,offerEnvFor(env),{...scope,offerVersion:selectedVersion});
 },
 async fetcher(input,options){
  // Only creation and conflict readback against the existing in-memory fake.
  // Explicit transport reference; never global/network fallback and no payment
  // or capture GET/POST. No private contact details recorded in evidence.
  const u=new URL(input),h=new Headers(options?.headers);
  if(u.origin!=='https://sandbox.cashfree.com'||h.get('x-client-id')!=='local-checkout-fixture'||
    h.get('x-client-secret')!=='local-checkout-fixture-secret')throw Error('fixture-only transport');
  const method=options?.method;
  if(method==='POST'&&u.pathname==='/pg/orders'){
   const b=JSON.parse(options.body),response=await fakeFetch(input,options);
   transport.push({method,id:b.order_id,amount:b.order_amount,currency:b.order_currency,status:response.status,key:h.get('x-idempotency-key')});
   if(!lostOnce&&transport.filter(x=>x.method==='POST'&&x.status===200).length===2){
    lostOnce=true;throw Error('fictional provider create acknowledgement lost');
   }
   return response;
  }
  if(method==='GET'&&/^\\/pg\\/orders\\/shv_[a-f0-9]{32}$/.test(u.pathname)){
   const response=await fakeFetch(input,options);
   transport.push({method,id:u.pathname.split('/').at(-1),status:response.status});
   return response;
  }
  throw Error('fixture transport path not authorized');
 }
};
const app=createApp({localAtomicCheckout}),naked=createApp();
const fixture=checkoutFixture(app);
// checkoutFixture installs its existing in-memory fake; capture that exact
// function immediately. The injected capability never calls global fetch.
fakeFetch=globalThis.fetch;
export default {async fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.origin!==env.APP_ORIGIN||!(u.pathname.startsWith('/api/auth/')||
  u.pathname==='/api/templates'||u.pathname==='/api/invitations'||/^\\/api\\/invitations\\/[a-f0-9-]+(?:\\/orders)?$/.test(u.pathname)||
  ['/__fixture/evidence','/__fixture/transport-evidence'].includes(u.pathname)&&req.method==='GET'))return new Response(null,{status:404});
 if(u.pathname==='/__fixture/transport-evidence')return Response.json({transport,lostOnce});
 const response=await (env.TEST_FIXTURE_NO_ATOMIC_ADAPTER==='true'?naked.fetch(req,env,ctx):fixture.fetch(req,env,ctx));
 if(!applicationAckLost&&req.headers.get('x-fixture-drop-app-ack')==='true'&&req.method==='POST'&&u.pathname.endsWith('/orders')&&response.status===200){
  applicationAckLost=true;await response.body?.cancel();
  return Response.json({error:'fictional_application_ack_lost'},{status:503});
 }
 return response;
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
test('ordinary local orders route provisions only the atomic selected offer through synthetic create transport',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME:'local-v1',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'fictional-order-private-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-public'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'nakedApp',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
   bindings:{...bindings,TEST_FIXTURE_NO_ATOMIC_ADAPTER:'true'},d1Databases:{DB:'fictional-order-private-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-public'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'resumeOffApp',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
   bindings:Object.fromEntries(Object.entries(bindings).filter(([k])=>k!=='TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME')),
   d1Databases:{DB:'fictional-order-private-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-public'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'legacyCatalogue',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
   bindings:{...Object.fromEntries(Object.entries(bindings).filter(([k])=>k!=='TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT')),TEST_FIXTURE_NO_ATOMIC_ADAPTER:'true'},
   d1Databases:{DB:'fictional-order-private-app',PUBLIC_OFFER_JOURNAL:'fictional-atomic-public'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  worker('publicOffer','fictional-atomic-public'),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),DB=db,bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 await ddl(db,'tests/fixtures/hosting-sold-order-carrier.sql');
 assert.equal((await publicDB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").first()).n,0);
 assert.equal(DB,db);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").first()).n,1);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_pricing_atomic_decisions'").first()).n,0);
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

 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-atomic-order-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional Atomic Order Owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(identity.emailVerified,true);
 const nakedApp=await runtime.getWorker('nakedApp'),legacyCatalogue=await runtime.getWorker('legacyCatalogue');
 const catalogue=worker=>worker.fetch(origin+'/api/templates').then(r=>json(r,200));
 const assertAtomicCatalogue=async()=>{
  for(const worker of [app,nakedApp]){
   const data=await catalogue(worker);
   assert.ok(data.templates.some(x=>x.id==='naadu'));
   assert.equal(data.checkoutEnabled,false);assert.equal(data.sandboxPrice,null);assert.equal(data.paymentCheckEnabled,false);
   for(const key of ['resumeOnly','hostingOffer','saleEndsAt','testSubscriptionsEnabled','teamTestCheckoutOnly'])assert.equal(Object.hasOwn(data,key),false,key);
  }
 };
 await assertAtomicCatalogue();
 // Mode absent: ordinary configured sandbox catalogue remains unchanged, read
 // only, with no order or provider invocation in this test worker.
 const legacy=await catalogue(legacyCatalogue);
 assert.equal(legacy.checkoutEnabled,true);assert.deepEqual(legacy.sandboxPrice,{amountPaisa:12345,currency:'INR'});
 assert.equal(legacy.paymentCheckEnabled,true);assert.equal(Object.hasOwn(legacy,'resumeOnly'),false);
 const makeDraft=async(title)=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  return {id:created.id,api,version:saved.version,title};
 };
 const a=await makeDraft('Fictional ordinary atomic A'),b=await makeDraft('Fictional ordinary atomic B'),c=await makeDraft('Fictional ordinary atomic C'),d=await makeDraft('Fictional expired active receipt fixture');
 const create=(x,body={customerPhone:'9000000000'})=>post(x.api+'/orders',body,cookie);
 const rows=async()=>Promise.all(['local_atomic_unpaid_order_intents','payment_orders','local_hosting_calendar_order_pin'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY '+(table==='payment_orders'?'id':'order_id')).all()).results));
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const transportEvidence=()=>app.fetch(origin+'/__fixture/transport-evidence').then(r=>json(r,200));
 const rejected=async(x,status,code,body)=>{
  const before=await rows(),prior=await transportEvidence(),r=await create(x,body);
  assert.deepEqual(await json(r,status),{error:code});assert.deepEqual(await rows(),before);assert.deepEqual(await transportEvidence(),prior);
 };
 const verifyOrder=async(x,result,state='active')=>{
  const order=await db.prepare('SELECT * FROM payment_orders WHERE invitation_id=?').bind(x.id).first();
  assert.ok(order);assert.equal(order.state,state);assert.equal(order.amount_paisa,17239);assert.notEqual(order.amount_paisa,Number(bindings.PAYMENT_PRICE_PAISA));
  assert.equal(order.currency,'INR');assert.equal(order.paid_at,null);assert.equal(order.hosting_offer,null);assert.equal(order.hosting_days,null);
  const intent=await db.prepare('SELECT * FROM local_atomic_unpaid_order_intents WHERE order_id=?').bind(order.id).first();
  const pin=await db.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(order.id).first();
  assert.equal(intent.owner_id,identity.id);assert.equal(intent.invitation_id,x.id);assert.equal(intent.revision_id,order.revision_id);assert.equal(intent.draft_version,x.version);
  assert.equal(intent.amount_paisa,order.amount_paisa);assert.equal(intent.offer_id,offerId);assert.equal(intent.offer_version,1);assert.equal(intent.operation_id,order.idempotency_key);
  assert.equal(pin.invitation_id,x.id);assert.equal(pin.paid_revision_id,order.revision_id);assert.equal(pin.offer_version,1);assert.equal(pin.amount_paisa,order.amount_paisa);assert.equal(pin.months,12);
  const frozen=await db.prepare('SELECT * FROM revisions WHERE id=?').bind(order.revision_id).first(),snapshot=JSON.parse(frozen.snapshot);
  assert.equal(frozen.draft_version,x.version);assert.equal(snapshot.title,x.title);assert.deepEqual(snapshot._versions,{schema:1,template:1,renderer:1});
  assert.equal(order.expires_at-order.created_at,30*60*1000); // existing transport lifetime only
  if(result){assert.equal(result.orderId,order.id);assert.equal(result.invitationId,x.id);assert.equal(result.revisionId,order.revision_id);assert.equal(result.amountPaisa,17239);
   assert.equal(result.paymentSessionId,'local_'+order.id);assert.equal(result.status,'active');assert.equal(result.paymentMode,'sandbox');assert.equal(result.entitled,false);}
  else {assert.equal(order.provider_order_id,null);assert.equal(order.payment_session_id,null);}
  return {order,intent,pin};
 };
 assert.deepEqual(await rows(),[[],[],[]]);assert.deepEqual(await evidence(),{creates:0,confirmations:0,statusReads:0,captureReads:0});
 await rejected(a,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'); // no public approved selection
 await rejected(d,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'); // real ordinary freeze; no allocation
 const noAdapter=await nakedApp.fetch(origin+a.api+'/orders',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({customerPhone:'9000000000'})});
 assert.deepEqual(await json(noAdapter,503),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});assert.deepEqual(await rows(),[[],[],[]]);
 await rejected(a,400,'invalid_checkout_request',{customerPhone:'9000000000',amountPaisa:1});
 await rejected(a,400,'invalid_checkout_request',{customerPhone:'9000000000',offerVersion:1});
 await rejected(a,400,'CUSTOMER_PHONE_INVALID',{customerPhone:'not-a-phone'});
 await grant('pricing.read');await grant('pricing.edit');
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}}),
  materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 await rejected(a,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'); // private proposal only
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 await rejected(a,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'); // no corresponding public materialization
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 await assertAtomicCatalogue(); // available fictional authority still does not advertise browser checkout
 // Real application route provisions successfully; only its acknowledgement
 // is discarded after the native 200 (distinct from provider ACK loss below).
 const missingAck=await app.fetch(origin+a.api+'/orders',{method:'POST',headers:{origin,cookie,'content-type':'application/json','x-fixture-drop-app-ack':'true'},body:JSON.stringify({customerPhone:'9000000000'})});
 assert.deepEqual(await json(missingAck,503),{error:'fictional_application_ack_lost'});
 const known=await json(await app.fetch(origin+a.api+'/orders',{headers:{cookie}}),200);
 assert.equal(known.order.status,'active');assert.equal(Object.hasOwn(known.order,'paymentSessionId'),false);
 const resume=(inv,id,session=cookie,worker=app)=>worker.fetch(origin+inv.api+'/orders',{method:'POST',headers:{origin,cookie:session,'content-type':'application/json'},body:JSON.stringify({resumeOrderId:id})});
 const beforeResume=await rows(),beforeTransport=await transportEvidence();
 const beforeRevisions=(await db.prepare('SELECT * FROM revisions ORDER BY id').all()).results;
 const firstResult=await json(await resume(a,known.order.orderId),200),A=await verifyOrder(a,firstResult);
 assert.deepEqual(await json(await resume(a,A.order.id),200),firstResult);
 assert.deepEqual(await rows(),beforeResume);assert.deepEqual(await transportEvidence(),beforeTransport);
 assert.deepEqual((await db.prepare('SELECT * FROM revisions ORDER BY id').all()).results,beforeRevisions);
 assert.deepEqual(await json(await resume(b,A.order.id),404),{error:'PAYMENT_ORDER_NOT_FOUND'});
 assert.deepEqual(await json(await resume(a,'shv_'+crypto.randomUUID().replaceAll('-','')),404),{error:'PAYMENT_ORDER_NOT_FOUND'});
 assert.deepEqual(await json(await resume(a,A.order.id,cookie,nakedApp),503),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 const resumeOff=await runtime.getWorker('resumeOffApp');
 assert.deepEqual(await json(await resume(a,A.order.id,cookie,resumeOff),503),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 assert.deepEqual(await rows(),beforeResume);assert.deepEqual(await transportEvidence(),beforeTransport);
 const one=await rows();assert.deepEqual(one.map(x=>x.length),[1,1,1]);
 const firstTransport=(await transportEvidence()).transport;
 assert.deepEqual(firstTransport,[{method:'POST',id:A.order.id,amount:172.39,currency:'INR',status:200,key:A.order.idempotency_key}]);
 await rejected(a,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'); // active replay held; no duplicate provision
 await rejected(a,400,'invalid_checkout_request',{customerPhone:'9000000000',resumeOrderId:A.order.id}); // no reconciliation route in this lane
 const summary=await json(await app.fetch(origin+a.api+'/orders',{headers:{cookie}}),200);
 assert.equal(summary.order.orderId,A.order.id);assert.equal(summary.order.amountPaisa,17239);
 assert.equal(Object.hasOwn(summary.order,'paymentSessionId'),false);
 // Genuine second verified fictional account cannot recover the first order,
 // even with its exact invitation and sanitized known order identifier.
 const otherEmail='fictional-atomic-order-other@example.invalid',otherPassword='Fictional-'+randomBytes(20).toString('hex');
 const oldMailIds=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
 await json(await post('/api/auth/sign-up/email',{name:'Fictional other order owner',email:otherEmail,password:otherPassword}),200);
 const otherMails=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!oldMailIds.has(x.id));
 assert.equal(otherMails.length,1);
 const otherMail=await readAuthEmail(bindings,otherMails[0]);assert.equal(otherMail.email,otherEmail);
 const otherVerified=await app.fetch(otherMail.url,{redirect:'manual'});assert.ok([302,303].includes(otherVerified.status));await otherVerified.body?.cancel();
 const otherSigned=await post('/api/auth/sign-in/email',{email:otherEmail,password:otherPassword});
 const otherCookie=otherSigned.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(otherSigned,200);
 const otherIdentity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie:otherCookie}}),200)).user;
 assert.equal(otherIdentity.emailVerified,true);assert.notEqual(otherIdentity.id,identity.id);
 assert.equal((await resume(a,A.order.id,otherCookie)).status,404);
 assert.equal((await resume(a,A.order.id,'')).status,401);
 assert.deepEqual(await rows(),beforeResume);assert.deepEqual(await transportEvidence(),beforeTransport);
 // Existing fake create commits then loses ACK, preserving native creating order.
 assert.deepEqual(await json(await create(b),503),{error:'CASHFREE_UNREACHABLE'});
 const Bbefore=await verifyOrder(b,null,'creating');const two=await rows();assert.deepEqual(two.map(x=>x.length),[2,2,2]);
 assert.equal((await transportEvidence()).lostOnce,true);
 const recovered=await json(await create(b),200),B=await verifyOrder(b,recovered);
 assert.deepEqual(B.intent,Bbefore.intent);assert.deepEqual(B.pin,Bbefore.pin);assert.equal(B.order.id,Bbefore.order.id);
 assert.equal(B.order.created_at,Bbefore.order.created_at);assert.equal(B.order.expires_at,Bbefore.order.expires_at);
 assert.deepEqual((await transportEvidence()).transport,[
  ...firstTransport,{method:'POST',id:B.order.id,amount:172.39,currency:'INR',status:200,key:B.order.idempotency_key},
  {method:'POST',id:B.order.id,amount:172.39,currency:'INR',status:409,key:B.order.idempotency_key},
  {method:'GET',id:B.order.id,status:200}
 ]);
 assert.deepEqual(await evidence(),{creates:2,confirmations:0,statusReads:1,captureReads:0});
 // Active recovery of the exact second order is read-only too; now a native
 // ordinary draft change invalidates only that order's current scope.
 const afterB=await rows(),afterBTransport=await transportEvidence();
 assert.deepEqual(await json(await resume(b,B.order.id),200),recovered);
 const bCurrent=await json(await app.fetch(origin+b.api,{headers:{cookie}}),200);
 await json(await app.fetch(origin+b.api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:bCurrent.version,draft:{...bCurrent.draft,title:'Fictional newer B draft'}})}),200);
 assert.deepEqual(await json(await resume(b,B.order.id),409),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 assert.deepEqual(await rows(),afterB);assert.deepEqual(await transportEvidence(),afterBTransport);
 // Clock-only negative: a separately coherent expired historical synthetic
 // order, created via the exact local intent SQL trigger against the already
 // natively frozen draft and current private offer. It is inert metadata, not
 // a real provider response or a time rewrite of either active source order.
 const expiredRevision=await db.prepare('SELECT id FROM revisions WHERE invitation_id=? AND draft_version=?').bind(d.id,d.version).first();assert.ok(expiredRevision);
 const expiredOperation=crypto.randomUUID(),expiredOrder='shv_'+expiredOperation.replaceAll('-',''),expiredAt=Date.now()-60_000,expiredCreated=expiredAt-30*60*1000;
 const inserted=await db.prepare(`INSERT INTO local_atomic_unpaid_order_intents
   (operation_id,order_id,owner_id,invitation_id,revision_id,draft_version,offer_id,offer_version,amount_paisa,currency,
    reference_amount_paisa,months,start_basis,advertised_tax_inclusive,created_at,expires_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(expiredOperation,expiredOrder,identity.id,d.id,expiredRevision.id,d.version,
    A.intent.offer_id,A.intent.offer_version,A.intent.amount_paisa,A.intent.currency,A.intent.reference_amount_paisa,A.intent.months,A.intent.start_basis,A.intent.advertised_tax_inclusive,expiredCreated,expiredAt).run();
 assert.equal(inserted.success,true);assert.equal(inserted.meta.changes,3,'native intent trigger inserts intent, payment order and pin');
 const insertedRows=await rows();assert.deepEqual(insertedRows.map(x=>x.length),[3,3,3]);
 assert.deepEqual(insertedRows.map((table,i)=>table.filter(x=>(i===1?x.id:x.order_id)!==expiredOrder)),afterB);
 const expiredIntent=insertedRows[0].find(x=>x.order_id===expiredOrder),createdOrder=insertedRows[1].find(x=>x.id===expiredOrder),createdPin=insertedRows[2].find(x=>x.order_id===expiredOrder);
 assert.equal(expiredIntent.operation_id,expiredOperation);assert.equal(expiredIntent.created_at,expiredCreated);assert.equal(expiredIntent.expires_at,expiredAt);
 assert.equal(createdOrder.state,'creating');assert.equal(createdOrder.idempotency_key,expiredOperation);assert.equal(createdOrder.expires_at,expiredAt);
 assert.equal(createdPin.paid_revision_id,expiredRevision.id);assert.equal(createdPin.order_created_at,expiredCreated);
 assert.equal((await db.prepare("UPDATE payment_orders SET state='active',provider_order_id='99999',payment_session_id=? WHERE id=? AND state='creating'").bind('local_'+expiredOrder,expiredOrder).run()).meta.changes,1);
 const expiryClock=(await db.prepare("SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) AS now").first()).now;
 const expiredNative=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(expiredOrder).first();
 const expiredPin=await db.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(expiredOrder).first();
 assert.equal(expiredNative.state,'active');assert.equal(expiredNative.expires_at,expiredAt);assert.ok(expiryClock>expiredAt);
 assert.equal(expiredPin.order_created_at,expiredCreated);assert.equal(expiredPin.paid_revision_id,expiredRevision.id);
 const beforeExpired=await rows(),transportBeforeExpired=await transportEvidence();
 assert.deepEqual(await json(await resume(d,expiredOrder),409),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 assert.deepEqual(await rows(),beforeExpired);assert.deepEqual(await transportEvidence(),transportBeforeExpired);
 // Same-price newer selected revision never substitutes for the fixed trusted
 // server selection. The actual authority/public projection advance normally.
 assert.equal((await executeNativePricing(env,proof,save(2,17239,34567))).status,201);
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 assert.deepEqual(await commit(env,proof,next),recorded(2,'publish'));
 await rejected(c,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
 assert.deepEqual(await json(await resume(a,A.order.id),409),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await rejected(c,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
 assert.deepEqual(await json(await resume(a,A.order.id),409),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw'));
 await rejected(c,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));
 assert.deepEqual(await json(await resume(a,A.order.id),409),{error:'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE'});
 await assertAtomicCatalogue(); // withdrawal cannot fall back to legacy quote
 await rejected(c,409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
 const final=await rows();assert.deepEqual(final.map(x=>x.length),[3,3,3]);
 assert.deepEqual(final,beforeExpired);
 assert.deepEqual(final[0].find(x=>x.order_id===A.order.id),A.intent);assert.deepEqual(final[1].find(x=>x.id===A.order.id),A.order);assert.deepEqual(final[2].find(x=>x.order_id===A.order.id),A.pin);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live'])
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0,table);
 assert.deepEqual((await bucket.list()).objects,[]);assert.deepEqual(outgoing,[]);
 assert.deepEqual(await evidence(),{creates:2,confirmations:0,statusReads:1,captureReads:0});
 t.diagnostic('Actual existing ordinary orders route uses native verified owner, checkout freeze, #1042 amount/pin and existing fake provider create/lost ACK conflict readback. No actual provider, capture, entitlement, publishing, launch or formal acceptance.');
});
