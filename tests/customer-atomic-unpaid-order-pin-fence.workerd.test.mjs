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
import {pinLocalAtomicCalendarOrder as pinAtomic,readLocalPaidHostingSoldTerm as readSold} from './fixtures/hosting-sold-order-carrier.mjs';

// Local-only exact #1003 authority/journal and #1027 unpaid native order fixture.
// Authority decisions and orders share one disposable APP D1. No provider.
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
test('same APP D1 decision CAS fences stale pin after final authoritative pair read',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_ATOMIC_ORDER_PIN:'enabled',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outgoing,[]);});
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'fictional-order-private-app'},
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
 // Server selects this fixed fictional offer; no arbitrary price, owner,
 // customer-supplied reader or provider bridge. Same APP D1 is explicit.
 const pin=(scope,version,appEnv=localEnv,offerEnv=deliveryEnv,id=offerId)=>pinAtomic(appEnv,scope,offerEnv,id,version);
 const off={status:'unavailable'};
 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}});
 const materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 const pinned=version=>({status:'pinned-before-capture',offerRevision:offerId+':v'+version});
 const pins=async()=> (await db.prepare('SELECT * FROM local_hosting_calendar_order_pin ORDER BY order_id').all()).results;
 const orders=async()=> (await db.prepare('SELECT * FROM payment_orders ORDER BY id').all()).results;
 const count=async(table)=> (await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n;
 const a=await makeUnpaid('Fictional atomic order A'),b=await makeUnpaid('Fictional atomic order B'),c=await makeUnpaid('Fictional atomic order C');
 const originalOrders=await orders();assert.equal(originalOrders.length,3);
 const assertOff=async(s,version,appEnv=localEnv,offerEnv=deliveryEnv,id=offerId)=>{
  const before=await pins();assert.deepEqual(await pin(s,version,appEnv,offerEnv,id),off);assert.deepEqual(await pins(),before);
 };
 await assertOff(a,1,{...localEnv,TEST_HOSTING_ATOMIC_ORDER_PIN:'off'});
 await assertOff(a,1,{...localEnv,APP_ENV:'production'});
 await assertOff(a,1,{...localEnv,TEAM_TEST_ONLY:'true'});
 await assertOff(a,1,localEnv,{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:publicDB});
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
 await assertOff(a,2);await assertOff(a,1,localEnv,deliveryEnv,'premium-invitation');
 assert.deepEqual(await pin(a,1),pinned(1));
 const originalPin=(await pins())[0];
 assert.equal(originalPin.order_id,a.orderId);assert.equal(originalPin.invitation_id,a.invitationId);assert.equal(originalPin.paid_revision_id,a.paidRevisionId);
 assert.equal(originalPin.offer_id,offerId);assert.equal(originalPin.offer_version,1);assert.equal(originalPin.amount_paisa,12345);assert.equal(originalPin.currency,'INR');
 assert.deepEqual(await pin(a,1),pinned(1));assert.deepEqual(await pins(),[originalPin]);
 // Hold the native pin batch AFTER the real final authority read returned
 // the old published decision. No stale-pair mock or forged input. Both
 // conditional statements still execute on the same actual native APP D1.
 // The newer decision commits to that APP D1 while the batch is held.
 async function heldPinBeforeNativeBatch(s,version,change){
  const started=deferred(),release=deferred();let authorityReads=0,batches=0,nativeResult,done;
  const facade={
   prepare:db.prepare.bind(db),
   withSession(mode){
    assert.equal(mode,'first-primary');const session=db.withSession(mode);
    return {prepare(sql){assert.match(sql,/FROM local_pricing_atomic_decisions/);return {bind(...args){return {async first(){
     const row=await session.prepare(sql).bind(...args).first();
     assert.equal(row.version,version);assert.equal(row.action,'publish');authorityReads++;
     return row;
    }}}}}};
   },
   async batch(statements){
    assert.equal(authorityReads,1,'final real authority read must finish before pin batch');
    assert.equal(statements.length,2);batches++;started.resolve();await release.promise;
    nativeResult=await db.batch(statements);return nativeResult;
   }
  };
  const before=await pins();
  try{
   done=pin(s,version,{...localEnv,DB:facade},{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:facade});
   await Promise.race([started.promise,done.then(()=>assert.fail('pin settled before conditional batch hold'))]);
   await change();
  }finally{release.resolve();}
  assert.deepEqual(await done,off);assert.equal(authorityReads,1);assert.equal(batches,1);
  // Critical oracle: actual native conditional INSERT AND receipt read were
  // executed successfully, but each returned no rows. Not merely a precheck
  // denial, transport exception, or unrelated SQL failure.
  assert.equal(nativeResult.length,2);
  for(const result of nativeResult){assert.equal(result.success,true);assert.deepEqual(result.results,[]);}
  assert.deepEqual(await pins(),before);
 }
 // Same amount, newer private version. Save/selection alone does not
 // invalidate v1; explicit current decision v2 is the change at issue.
 assert.equal((await executeNativePricing(env,proof,save(2,12345,34567))).status,201);
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 await heldPinBeforeNativeBatch(b,1,async()=>{
  assert.deepEqual(await commit(env,proof,next),recorded(2,'publish'));
 });
 assert.deepEqual(await pins(),[originalPin]);
 await assertOff(b,1);await assertOff(b,2); // journal lag rejects either
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await assertOff(b,1);await assertOff(a,2); // same amount cannot repin v1 to v2
 // Same actual transaction commits B's pin, then exact local native ACK is
 // lost. Unavailable does not imply no write; explicit retry reconciles the
 // existing immutable receipt while the same offer is current.
 let committedBatch;
 const ackLost={prepare:db.prepare.bind(db),withSession:db.withSession.bind(db),async batch(statements){
  assert.equal(statements.length,2);
  committedBatch=await db.batch(statements);throw Error('fictional committed pin acknowledgement lost');
 }};
 assert.deepEqual(await pin(b,2,{...localEnv,DB:ackLost},{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:ackLost}),off);
 assert.equal(committedBatch[0].success,true);assert.deepEqual(committedBatch[0].results,[{order_id:b.orderId}]);
 const two=await pins();assert.equal(two.length,2);
 assert.deepEqual(two.find(x=>x.order_id===a.orderId),originalPin);
 assert.equal(two.find(x=>x.order_id===b.orderId).offer_version,2);
 assert.deepEqual(await pin(b,2),pinned(2));assert.deepEqual(await pins(),two);
 // Explicit withdrawal occurs after C has observed the exact materialized v2
 // pair and final authority read, but before native pin INSERT.
 const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 await heldPinBeforeNativeBatch(c,2,async()=>{
  assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw'));
 });
 await assertOff(b,2); // superseded retry unavailable, historical pin still exists
 await assertOff(c,2);
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));
 await assertOff(c,2);await assertOff(c,3);
 // Re-publish a genuinely different amount. Exact current version alone
 // cannot make fixture C's existing stored order (12345) match the new quote.
 assert.equal((await executeNativePricing(env,proof,save(3,23456,34567))).status,201);
 const changedAmount=publish(4,3);assert.equal((await call(changedAmount)).ok,true);
 assert.deepEqual(await commit(env,proof,changedAmount),recorded(4,'publish'));
 assert.deepEqual(await rel.materialize(4),materialized(4,'publish'));
 const fresh=await DB.prepare('SELECT version,selling_amount_paisa FROM local_pricing_atomic_decisions WHERE offer_id=? ORDER BY version DESC LIMIT 1').bind(offerId).first();assert.equal(fresh.version,4);assert.equal(fresh.selling_amount_paisa,23456);
 await assertOff(c,4);
 assert.deepEqual(await pins(),two);assert.deepEqual(await orders(),originalOrders);
 for(const s of [a,b,c])assert.deepEqual(await readSold(localEnv,s),off);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live'])assert.equal(await count(table),0);
 assert.equal((await bucket.list()).objects.length,0);
 const evidence=await json(await app.fetch(origin+'/__fixture/evidence'),200);
 assert.deepEqual(evidence,{creates:3,confirmations:0,statusReads:0,captureReads:0});
 t.diagnostic('Disposable same native APP D1: exact owner/invitation/revision and current approved offer terms guarded inside immutable unpaid pin INSERT and receipt read, real post-final-authority-read held batch fails closed on same-price newer version or withdrawal, exact ACK loss reconciles existing pin, historical pin never overwritten; no capture/entitlement/publication/provider egress. Order creation remains independent fixed synthetic price, no shipping quote lock, actual eligibility, expiry or live paid readiness claimed.');
});
