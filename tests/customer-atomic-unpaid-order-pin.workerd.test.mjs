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
import {createLocalAtomicOfferMaterializer as materializer,createLocalAtomicOfferPairReader as pairReader} from '../tools/rehearsal/operator-pricing-atomic-delivery.mjs';
import {publicInvitationOfferField} from '../workers/application/public-invitation-offer-response.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as readSold} from './fixtures/hosting-sold-order-carrier.mjs';

// Local-only exact #1003 authority/journal and #1010 unpaid native order fixture.
// No actual provider, capture, entitlement, publication or customer data.
// A fixed fixture order amount is NOT a dynamically locked checkout quote.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const wrapper=`
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {fetch(req,env,ctx){
 const u=new URL(req.url);
 // Only the ordinary authorized draft and unpaid order flow and local
 // auth/evidence can run in this test; no payment/settlement/publisher route.
 if(u.origin!==env.APP_ORIGIN||!(u.pathname.startsWith('/api/auth/')||
  u.pathname==='/api/invitations'||/^\\/api\\/invitations\\/[a-f0-9-]+(?:\\/orders)?$/.test(u.pathname)||
  u.pathname==='/__fixture/evidence'&&req.method==='GET'))return new Response(null,{status:404});
 return fixture.fetch(req,env,ctx);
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
test('local authoritative atomic offer pair can pin exact unpaid synthetic order; newer decision suppresses stale pin',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'fictional-order-private-app'},
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  worker('privatePricing','fictional-private-atomic-decision'),worker('publicOffer','fictional-atomic-public'),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),db=await runtime.getD1Database('DB','app'),publicDB=await runtime.getD1Database('DB','publicOffer'),DB=await runtime.getD1Database('DB','privatePricing'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 await ddl(db,'tests/fixtures/hosting-sold-order-carrier.sql');
 assert.equal((await publicDB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").first()).n,0);
 assert.equal((await DB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").first()).n,0);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_pricing_atomic_decisions'").first()).n,0);
 // Exact existing #763 synthetic local proof fixture, not an actual role,
 // login or production operation. Distinct fictional journal only; no product route or provider.
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-atomic-decision.local.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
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
 const save=(revision,amount=12345,reference=23456)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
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
 const localEnv={...bindings,DB:db};
 const makeUnpaid=async(title)=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
  const stored=await db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(order.orderId).first();
  assert.equal(stored.invitation_id,created.id);assert.equal(stored.provider,'cashfree_sandbox');
  const frozen=await db.prepare('SELECT invitation_id,draft_version,snapshot FROM revisions WHERE id=?').bind(stored.revision_id).first();
  assert.equal(frozen.invitation_id,created.id);assert.equal(frozen.draft_version,saved.version);
  assert.equal(JSON.parse(frozen.snapshot).title,title);
  assert.equal(stored.amount_paisa,12345);assert.equal(stored.currency,'INR');assert.equal(stored.hosting_days,null);assert.equal(stored.hosting_offer,null);assert.equal(stored.paid_at,null);
  assert.equal((await db.prepare('SELECT owner_id FROM invitations WHERE id=?').bind(created.id).first()).owner_id,identity.id);
  return {invitationId:created.id,orderId:order.orderId,paidRevisionId:stored.revision_id,ownerId:identity.id};
 };
 // Existing two interfaces joined only here, not a new product route or order
 // price setter. Scope offerId is selected by this trusted disposable fixture.
 const asStore=reader=>Object.freeze({async readCurrent(id){
  if(id!==offerId)return {state:'unavailable'};
  const pair=await reader();return publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON).publicInvitationOffer;
 }});
 const normalReader=pairReader(deliveryEnv,offerId);assert.equal(typeof normalReader,'function');
 const store=asStore(normalReader);
 const off={status:'unavailable'};
 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}});
 const materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 const pinned=version=>({status:'pinned-before-capture',offerRevision:offerId+':v'+version});
 const pins=async()=> (await db.prepare('SELECT * FROM local_hosting_calendar_order_pin ORDER BY order_id').all()).results;
 const orders=async()=> (await db.prepare('SELECT * FROM payment_orders ORDER BY id').all()).results;
 const count=async(table)=> (await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n;
 const a=await makeUnpaid('Fictional atomic order A'),b=await makeUnpaid('Fictional atomic order B'),c=await makeUnpaid('Fictional atomic order C');
 const originalOrders=await orders();assert.equal(originalOrders.length,3);
 const assertOff=async(s,version,source=store,id=offerId)=>{
  const before=await pins();assert.deepEqual(await pin(localEnv,s,source,id,version),off);assert.deepEqual(await pins(),before);
 };
 await assertOff(a,1);
 await grant('pricing.read');await grant('pricing.edit');
 // Existing #1003 fictional proof fixture; no real account or grant.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 await assertOff(a,1); // private Save and selection are not public
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 await assertOff(a,1); // committed decision but no matching journal
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 // Negative controls alter only local fixture scope, never send a foreign
 // request or log in as anyone else.
 await assertOff({...a,ownerId:'fixture-other-owner'},1);
 await assertOff({...a,paidRevisionId:b.paidRevisionId},1);
 await assertOff({...a,invitationId:b.invitationId},1);
 await assertOff(a,2);await assertOff(a,1,store,'premium-invitation');
 assert.deepEqual(await pin(localEnv,a,store,offerId,1),pinned(1));
 const originalPin=(await pins())[0];
 assert.equal(originalPin.order_id,a.orderId);assert.equal(originalPin.invitation_id,a.invitationId);assert.equal(originalPin.paid_revision_id,a.paidRevisionId);
 assert.equal(originalPin.offer_id,offerId);assert.equal(originalPin.offer_version,1);assert.equal(originalPin.amount_paisa,12345);assert.equal(originalPin.currency,'INR');
 assert.deepEqual(await pin(localEnv,a,store,offerId,1),pinned(1));assert.deepEqual(await pins(),[originalPin]);
 // Same amount, changed public version. Hold only the journal read after
 // actual native first-primary return, then commit v2 before authority read.
 // The existing #1003 pair reader must prevent a new pin from stale v1.
 assert.equal((await executeNativePricing(env,proof,save(2,12345,34567))).status,201);
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 const started=deferred(),release=deferred();
 let held=false,done;
 const delayedJournal={
  prepare:publicDB.prepare.bind(publicDB),batch:publicDB.batch.bind(publicDB),
  withSession(mode){
   assert.equal(mode,'first-primary');
   const session=publicDB.withSession(mode);
   return {prepare(sql){return {bind(...args){return {async first(){
    const row=await session.prepare(sql).bind(...args).first();
    if(!held){held=true;assert.equal(row.version,1);started.resolve();await release.promise;}
    return row;
   }}}}}};
  }
 };
 const delayedReader=pairReader({...deliveryEnv,PUBLIC_OFFER_JOURNAL:delayedJournal},offerId);assert.equal(typeof delayedReader,'function');
 try{
  done=pin(localEnv,b,asStore(delayedReader),offerId,1);
  // Also reject an early failure before reaching the intended held read;
  // test must not silently pass on an unrelated timeout.
  await Promise.race([started.promise,done.then(()=>assert.fail('pin settled before native journal read hold'))]);
  assert.deepEqual(await commit(env,proof,next),recorded(2,'publish'));
 }finally{release.resolve();}
 assert.deepEqual(await done,off);assert.ok(held);assert.deepEqual(await pins(),[originalPin]);
 await assertOff(b,1);await assertOff(b,2); // journal lag rejects even current expected version
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await assertOff(b,1);await assertOff(a,2); // same amount cannot repin v1 to v2
 assert.deepEqual(await pin(localEnv,b,store,offerId,2),pinned(2));
 const two=await pins();assert.equal(two.length,2);
 assert.deepEqual(two.find(x=>x.order_id===a.orderId),originalPin);
 assert.equal(two.find(x=>x.order_id===b.orderId).offer_version,2);
 // Before withdrawal, fresh fixture pair is eligible for this amount. After
 // explicit withdrawal decision, no stale journal can pin C (still unpaid).
 assert.equal((await store.readCurrent(offerId)).version,2);
 const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw'));
 await assertOff(c,2);
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));
 await assertOff(c,2);await assertOff(c,3);
 // Re-publish a genuinely different amount. Exact current version alone
 // cannot make fixture C's existing stored order (12345) match the new quote.
 assert.equal((await executeNativePricing(env,proof,save(3,23456,34567))).status,201);
 const changedAmount=publish(4,3);assert.equal((await call(changedAmount)).ok,true);
 assert.deepEqual(await commit(env,proof,changedAmount),recorded(4,'publish'));
 assert.deepEqual(await rel.materialize(4),materialized(4,'publish'));
 const fresh=await store.readCurrent(offerId);assert.equal(fresh.version,4);assert.equal(fresh.sellingAmountPaisa,23456);
 await assertOff(c,4);
 assert.deepEqual(await pins(),two);assert.deepEqual(await orders(),originalOrders);
 for(const s of [a,b,c])assert.deepEqual(await readSold(localEnv,s),off);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live'])assert.equal(await count(table),0);
 assert.equal((await bucket.list()).objects.length,0);
 const evidence=await json(await app.fetch(origin+'/__fixture/evidence'),200);
 assert.deepEqual(evidence,{creates:3,confirmations:0,statusReads:0,captureReads:0});
 t.diagnostic('Actual isolated native unpaid order from existing synthetic transport: same atomic materialized offer pair and exact owner/invitation/revision/amount/version pin, lag and newer authority during journal read suppress stale pin, same amount/version change cannot silently repin, withdrawal stops a fresh pin, later mismatched amount also refuses; no payment, capture, entitlement/publication or egress. Existing pin occurs after separate order creation and final authority observation; no cross-D1 atomic quote/order lock, actual eligibility, expiry or live paid readiness claimed.');
});
