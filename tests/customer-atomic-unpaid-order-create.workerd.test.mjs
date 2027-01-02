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
import {allocateLocalAtomicUnpaidOrder as allocate} from './fixtures/customer-atomic-unpaid-order-create.mjs';

// Local-only exact #1003/#1034 atomic APP D1 authority, existing V1 owner
// private freeze and native order schema. No checkout, capture, entitlement,
// payment, provider transport, guest access, publication or real data.
// Fixture-only mapping is not actual pricing or eligibility authority.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const wrapper=`
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {fetch(req,env,ctx){
 const u=new URL(req.url);
 // Existing owner draft and private preview freeze only, no members.
 // Never expose order, payment, shared-preview guest or publisher route.
 if(u.origin!==env.APP_ORIGIN||!(u.pathname.startsWith('/api/auth/')||
  u.pathname==='/api/invitations'||/^\\/api\\/invitations\\/[a-f0-9-]+(?:\\/previews)?$/.test(u.pathname)||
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
test('same APP D1 current offer atomically allocates durable unpaid fixture order, pin and receipt',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',
  SHARED_PREVIEW_POLICY:JSON.stringify({scope:'preview',recipientVerification:'verified-email',ownerCounts:false,pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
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
 const localEnv={...bindings,DB:db};
 const makeFrozen=async(title)=>{
  const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
  // Existing local owner-only fictional preview freeze path; no email
  // recipients, no guest access, no checkout preflight claim.
  const grant=await json(await post(api+'/previews',{idempotencyKey:crypto.randomUUID(),memberEmails:[]},cookie),201);
  const receipt=await db.prepare('SELECT owner_id,invitation_id,revision_id,recipients FROM preview_grants WHERE id=?').bind(grant.id).first();
  assert.equal(receipt.owner_id,identity.id);assert.equal(receipt.invitation_id,created.id);assert.deepEqual(JSON.parse(receipt.recipients),[]);
  const frozen=await db.prepare('SELECT id,invitation_id,draft_version,snapshot FROM revisions WHERE id=?').bind(receipt.revision_id).first();
  assert.equal(frozen.invitation_id,created.id);assert.equal(frozen.draft_version,saved.version);
  const snapshot=JSON.parse(frozen.snapshot);assert.equal(snapshot.title,title);assert.equal(snapshot.templateId,'naadu');assert.deepEqual(snapshot._versions,{schema:1,template:1,renderer:1});
  return {ownerId:identity.id,invitationId:created.id,revisionId:frozen.id,draftVersion:saved.version};
 };
 const a=await makeFrozen('Fictional atomic allocation A'),b=await makeFrozen('Fictional atomic allocation B'),c=await makeFrozen('Fictional atomic allocation C');
 const input=(scope,version)=>({...scope,offerVersion:version,operationId:crypto.randomUUID()});
 const orderId=op=>'shv_'+op.replaceAll('-','');
 const off={status:'unavailable'},recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}}),
  materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 const expected=(cmd,amount=17239)=>({status:'allocation-recorded',receipt:{orderId:orderId(cmd.operationId),offerRevision:offerId+':v'+cmd.offerVersion,
  amountPaisa:amount,currency:'INR',months:12,hostingStartBasis:'first-successful-publication'}});
 const rows=async()=>Promise.all(['local_atomic_unpaid_order_intents','payment_orders','local_hosting_calendar_order_pin'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY '+(table==='payment_orders'?'id':'order_id')).all()).results));
 const assertOff=async(cmd,appEnv=localEnv,pricingEnv=deliveryEnv)=>{
  const before=await rows();assert.deepEqual(await allocate(appEnv,pricingEnv,cmd),off);assert.deepEqual(await rows(),before);
 };
 const ca=input(a,1);
 assert.deepEqual(await rows(),[[],[],[]]);
 await assertOff(ca,{...localEnv,TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'off'});
 await assertOff(ca,{...localEnv,APP_ENV:'production'});
 await assertOff(ca,{...localEnv,TEAM_TEST_ONLY:'true'});
 await assertOff(ca,localEnv,{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:publicDB});
 await assertOff(ca); // no public price
 await grant('pricing.read');await grant('pricing.edit');
 // Existing #1003 fictional proof fixture; no real user/role grant.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 await assertOff(ca); // private Save/selection not public
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 await assertOff(ca); // authoritative decision but no journal
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 await assertOff({...ca,ownerId:'fixture-other-owner'});
 await assertOff({...ca,invitationId:b.invitationId});
 await assertOff({...ca,revisionId:b.revisionId});
 await assertOff({...ca,draftVersion:ca.draftVersion+1});
 await assertOff({...ca,offerVersion:2});
 await assertOff({...ca,amountPaisa:1}); // caller-controlled amount forbidden
 // Native pin write fault after the order INSERT: trigger abort must roll
 // back all three rows. Actual forced pin INSERT, not an earlier denial.
 const failingOrder=orderId(ca.operationId);
 let nativeError;
 await db.prepare(`CREATE TRIGGER fixture_atomic_order_pin_fault BEFORE INSERT ON local_hosting_calendar_order_pin
 WHEN NEW.order_id='${failingOrder}' BEGIN SELECT RAISE(ABORT,'fixture forced pin rollback'); END;`).run();
 try{
  const failed={withSession:db.withSession.bind(db),batch:db.batch.bind(db),prepare(sql){
   const native=db.prepare(sql);
   if(!sql.includes('INSERT INTO local_atomic_unpaid_order_intents'))return native;
   return {bind(...args){const target=native.bind(...args);return {async all(){
    try{return await target.all()}catch(e){nativeError=e;throw e;}
   }}}};
  }};
  await assertOff(ca,{...localEnv,DB:failed},{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:failed});
  assert.match(String(nativeError),/fixture forced pin rollback/i);
 }finally{await db.prepare('DROP TRIGGER fixture_atomic_order_pin_fault').run();}
 assert.deepEqual(await rows(),[[],[],[]]);
 // Exact native intent+order+pin commit, then acknowledgement uncertainty
 // and first reconciliation transport loss. Explicit retry reads canonical
 // receipt rather than issuing another write.
 let committed,receiptLost=false,inserts=0;
 const ackLost={withSession:db.withSession.bind(db),async batch(statements){
  if(committed&&!receiptLost){receiptLost=true;throw Error('fictional first committed allocation receipt lost');}
  return db.batch(statements);
 },prepare(sql){
  const native=db.prepare(sql);
  if(!sql.includes('INSERT INTO local_atomic_unpaid_order_intents'))return native;
  return {bind(...args){const target=native.bind(...args);return {async all(){
   inserts++;committed=await target.all();throw Error('fictional committed allocation ACK lost');
  }}}};
 }};
 assert.deepEqual(await allocate({...localEnv,DB:ackLost},{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:ackLost},ca),off);
 assert.equal(committed.success,true);assert.deepEqual(committed.results,[{operation_id:ca.operationId}]);assert.ok(receiptLost);assert.equal(inserts,1);
 const one=await rows();assert.deepEqual(one.map(x=>x.length),[1,1,1]);
 const [intentA,orderA,pinA]=one.map(x=>x[0]);
 assert.equal(intentA.operation_id,ca.operationId);assert.equal(orderA.id,orderId(ca.operationId));assert.equal(orderA.idempotency_key,ca.operationId);
 assert.equal(orderA.invitation_id,a.invitationId);assert.equal(orderA.revision_id,a.revisionId);assert.equal(orderA.state,'creating');
 assert.equal(orderA.amount_paisa,17239);assert.notEqual(orderA.amount_paisa,Number(bindings.PAYMENT_PRICE_PAISA));
 assert.equal(pinA.offer_version,1);assert.equal(pinA.order_id,orderA.id);assert.equal(pinA.amount_paisa,17239);
 assert.equal(pinA.paid_revision_id,a.revisionId);assert.equal(pinA.months,12);
 assert.equal(orderA.expires_at,orderA.created_at+30*60*1000); // existing transport interval, no quote expiry claim
 assert.deepEqual(await allocate(localEnv,deliveryEnv,ca),expected(ca));assert.deepEqual(await rows(),one);
 await assertOff({...ca,...b}); // same operation, different scope
 await assertOff(input(a,1)); // existing open order, no new receipt
 // Native write hold AFTER the actual final first-primary authority read.
 // Its source condition must fail successfully, not merely preflight denial.
 async function heldWrite(cmd,change){
  const started=deferred(),release=deferred();let authorityReads=0,writes=0,result,done;
  const facade={batch:db.batch.bind(db),withSession(mode){
   assert.equal(mode,'first-primary');const session=db.withSession(mode);
   return {prepare(sql){assert.match(sql,/FROM local_pricing_atomic_decisions/);return {bind(...args){return {async first(){
    const row=await session.prepare(sql).bind(...args).first();
    assert.equal(row.version,cmd.offerVersion);assert.equal(row.action,'publish');authorityReads++;return row;
   }}}}}};
  },prepare(sql){
   const native=db.prepare(sql);
   if(!sql.includes('INSERT INTO local_atomic_unpaid_order_intents'))return native;
   return {bind(...args){const target=native.bind(...args);return {async all(){
    assert.equal(authorityReads,1);writes++;started.resolve();await release.promise;
    result=await target.all();return result;
   }}}};
  }};
  const before=await rows();
  try{
   done=allocate({...localEnv,DB:facade},{...deliveryEnv,ATOMIC_PRICING_AUTHORITY:facade},cmd);
   await Promise.race([started.promise,done.then(()=>assert.fail('allocation settled before native write hold'))]);
   await change();
  }finally{release.resolve();}
  assert.deepEqual(await done,off);assert.equal(writes,1);assert.equal(authorityReads,1);
  assert.equal(result.success,true);assert.deepEqual(result.results,[]);
  assert.deepEqual(await rows(),before);
 }
 assert.equal((await executeNativePricing(env,proof,save(2,17239,34567))).status,201);
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 const stale=input(b,1);
 await heldWrite(stale,async()=>assert.deepEqual(await commit(env,proof,next),recorded(2,'publish')));
 await assertOff(stale);await assertOff(input(b,2)); // old materialization
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await assertOff(stale);await assertOff(ca); // old receipt not current; no new order
 // Two exact operations compete for the same open invitation. The native
 // single statement and existing unique-open index permit one operation.
 const b1=input(b,2),b2=input(b,2);
 const results=await Promise.all([allocate(localEnv,deliveryEnv,b1),allocate(localEnv,deliveryEnv,b2)]);
 const win=results.findIndex(x=>x.status==='allocation-recorded');assert.ok(win>=0);
 const winner=[b1,b2][win],loser=[b1,b2][1-win];assert.deepEqual(results[win],expected(winner));assert.deepEqual(results[1-win],off);
 const two=await rows();assert.deepEqual(two.map(x=>x.length),[2,2,2]);
 assert.deepEqual(two[0].find(x=>x.operation_id===ca.operationId),intentA);
 assert.deepEqual(two[1].find(x=>x.id===orderA.id),orderA);
 assert.deepEqual(two[2].find(x=>x.order_id===orderA.id),pinA);
 assert.deepEqual(await allocate(localEnv,deliveryEnv,winner),expected(winner));await assertOff(loser);assert.deepEqual(await rows(),two);
 // Existing v2 observed before withdrawal, then actual native current
 // decision changes while the conditional allocation is held.
 const cc=input(c,2),remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 await heldWrite(cc,async()=>assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw')));
 await assertOff(cc);await assertOff(winner);
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));await assertOff(cc);await assertOff(input(c,3));
 // A fresh current amount cannot make an older frozen draft current.
 assert.equal((await executeNativePricing(env,proof,save(3,18347,34567))).status,201);
 const fourth=publish(4,3);assert.equal((await call(fourth)).ok,true);
 assert.deepEqual(await commit(env,proof,fourth),recorded(4,'publish'));
 assert.deepEqual(await rel.materialize(4),materialized(4,'publish'));
 const current=await db.prepare('SELECT draft,draft_version FROM invitations WHERE id=?').bind(c.invitationId).first();
 await heldWrite(input(c,4),async()=>{
  const updated=await json(await app.fetch(origin+'/api/invitations/'+c.invitationId,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
   body:JSON.stringify({version:current.draft_version,draft:{...JSON.parse(current.draft),title:'Fictional newer private edit'}})}),200);
  assert.equal(updated.version,c.draftVersion+1);
 });
 await assertOff(input(c,4));assert.deepEqual(await rows(),two);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live'])assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0);
 for(const o of two[1]){assert.equal(o.state,'creating');assert.equal(o.provider_order_id,null);assert.equal(o.payment_session_id,null);assert.equal(o.paid_at,null);}
 assert.equal((await bucket.list()).objects.length,0);
 const evidence=await json(await app.fetch(origin+'/__fixture/evidence'),200);assert.deepEqual(evidence,{creates:0,confirmations:0,statusReads:0,captureReads:0});
 t.diagnostic('Same disposable APP D1 current atomic offer, native owner/private V1 frozen revision, one statement durable intent+actual unpaid order+pin from authoritative amount (not env), forced child rollback, lost ACK and receipt, operation replay/race, stale same-price publication and withdrawal after actual final read, current draft change rejects. No provider call, capture/entitlement/publication/guest access, egress, actual commercial eligibility, quote expiry or deployment.');
});
