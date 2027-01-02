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
// NONSHIPPING targeted recovery from actual committed synthetic settlement; no real provider or payment route.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const digest=html=>createHash('sha256').update(html).digest('hex');
async function exactWrapper(){
 const bytes=await readFile(resolve(root,'tests/customer-atomic-local-settlement.workerd.test.mjs'));
 const blob=createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 assert.equal(blob,'324bab7d458b046a0a4be3c8dda54b27363e16c3');
 const original=bytes.toString('utf8'),begin='const wrapper=String.raw'+String.fromCharCode(96),end=String.fromCharCode(96)+';\nasync function ddl';
 const a=original.indexOf(begin),b=original.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a);assert.equal(original.indexOf(begin,a+1),-1);
 let wrapper=original.slice(a+begin.length,b);
 const substitute=(from,to)=>{assert.equal(wrapper.split(from).length,2,from.slice(0,100));wrapper=wrapper.replace(from,()=>to);};
 substitute('let fakeFetch;','let fakeFetch;let committedCuts=0,committedHolds=0;');
 substitute("if(path==='/__fixture/transport'&&req.method==='GET')return Response.json(transport);","if(path==='/__fixture/transport'&&req.method==='GET')return Response.json(transport);\n if(path==='/__fixture/settlement-fault-counts'&&req.method==='GET')return Response.json({committedCuts,committedHolds});");
 substitute("'capture-multiple','duplicate-capture','hold'];","'capture-multiple','duplicate-capture','hold','lost-settlement-ack','postcommit-hold'];");
 substitute("try{return Response.json(await settleLocalAtomicCheckout(env,scope,{localAtomicCheckout:cap}));}", `// Only the real settlement batch, not the existing native read/authority batches,
 // can lose its acknowledgement or pause after the committed native effects.
 let local=env;
 if(mode==='lost-settlement-ack'||mode==='postcommit-hold'){
  const native=env.DB,marks=new WeakSet();
  const db=new Proxy(native,{get(target,key){
   if(key==='prepare')return sql=>{
    const statement=target.prepare(sql);
    if(!sql.includes('WITH exact_order AS MATERIALIZED')||!sql.includes('INSERT INTO payment_captures'))return statement;
    return {bind(...args){const bound=statement.bind(...args);marks.add(bound);return bound;}};
   };
   if(key==='batch')return async statements=>{
    const captured=statements.filter(statement=>marks.has(statement));
    const result=await target.batch(statements);
    if(!captured.length)return result;
    if(captured.length!==1||!Array.isArray(result)||result.some(x=>x?.success!==true))throw Error('fixture native capture not committed');
    if(mode==='lost-settlement-ack'){committedCuts++;throw Error('fictional lost committed settlement acknowledgement');}
    committedHolds++;
    const released=await env.FENCE.fetch('https://fence.fixture.invalid/held',{method:'POST'});
    if(released.status!==204)throw Error('fixture postcommit fence unavailable');
    return result;
   };
   const value=target[key];return typeof value==='function'?value.bind(target):value;
  }});
  local={...env,DB:db};
 }
 try{return Response.json(await settleLocalAtomicCheckout(local,scope,{localAtomicCheckout:cap}));}`);
 return wrapper;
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
test('committed synthetic settlement acknowledgement loss and postcommit current session scope preserve the exact paid native order',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',
  TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME:'local-v1',TEST_CUSTOMER_ATOMIC_SETTLEMENT:'local-v1',
  TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled',TEST_HOSTING_CALENDAR_FIXED_BRIDGE:'local-v1',
  TEST_HOSTING_CALENDAR_FIRST_EMITTER:'local-v1',TEST_HOSTING_CALENDAR_WITHDRAWAL:'local-v1',
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:await exactWrapper(),resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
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
 

 const counts=()=>json(app.fetch(origin+'/__fixture/settlement-fault-counts'),200);
 const ownOrder=async(x,cookie=owner.cookie)=>json(await app.fetch(origin+x.api+'/orders',{headers:{cookie}}),200);
 const expectPaid=async(x,original,cookie=owner.cookie)=>{
  const {order}=await ownOrder(x,cookie);
  assert.equal(order.orderId,original.order.id);assert.equal(order.invitationId,x.id);assert.equal(order.revisionId,original.order.revision_id);
  assert.equal(order.status,'paid');assert.equal(order.entitled,true);assert.equal(order.amountPaisa,17239);assert.equal(order.currency,'INR');
  assert.equal(Object.hasOwn(order,'paymentSessionId'),false);return order;
 };
 const noRead=(x,cookie,status,code)=>json(app.fetch(origin+x.api+'/orders',{headers:cookie?{cookie}:{}}),status).then(v=>assert.equal(v.error,code));
 await denied(A);await denied(B);
 assert.deepEqual((await financial()).map(x=>x.length),[2,2,2,0,0,0,0,0]);
 for(const [x,data] of [[A,a],[B,b]]){const fake=await mark(x,data);assert.equal(fake.status,303);await fake.body?.cancel();}
 const fakeBefore=await evidence();assert.deepEqual(fakeBefore,{creates:2,confirmations:2,statusReads:0,captureReads:0});
 assert.deepEqual(await counts(),{committedCuts:0,committedHolds:0});
 // A's genuine native payment capture batch commits; only the response to
 // the trusted local helper is lost. No browser/provider confirmation replay.
 const lostResponse=await settle(A,a,'lost-settlement-ack');
 assert.deepEqual(await json(lostResponse,409),{error:'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE'});
 assert.deepEqual(await counts(),{committedCuts:1,committedHolds:0});
 const afterLoss=await financial(),[intents,orders,pins,captures,entitlements,jobs,live,register]=afterLoss;
 assert.deepEqual(afterLoss.map(x=>x.length),[2,2,2,1,1,1,0,0]);
 assert.deepEqual(pins.find(x=>x.order_id===a.order.id),a.pin);
 assert.deepEqual(intents.find(x=>x.order_id===a.order.id),a.intent);
 assert.equal(captures[0].provider_payment_id,'880');assert.equal(captures[0].order_id,a.order.id);
 assert.equal(captures[0].amount_paisa,17239);assert.equal(entitlements[0].order_id,a.order.id);assert.equal(entitlements[0].invitation_id,A.id);
 assert.equal(jobs[0].generation,1);assert.equal(jobs[0].request_key,'purchase:'+a.order.id);assert.equal(jobs[0].revision_id,a.order.revision_id);
 assert.equal(jobs[0].work_state,'queued');assert.equal(jobs[0].expires_at,null);
 assert.equal(orders.find(x=>x.id===a.order.id).state,'paid');assert.deepEqual(orders.find(x=>x.id===b.order.id),b.order);
 assert.deepEqual(await evidence(),{...fakeBefore,statusReads:1,captureReads:1});
 const paidA=await expectPaid(A,a),afterReadback=await state(),providerA=await evidence();
 // Ordinary sanitized owner read and exact synthetic replay. No second
 // transport proof and no duplicate native capture or entitlement.
 await noRead(A,'',401,'sign_in_required');await noRead(A,other.cookie,404,'not_found');
 const replay=await settle(A,a,'lost-settlement-ack');
 assert.deepEqual(await json(replay,409),{error:'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE'});
 assert.deepEqual(await expectPaid(A,a),paidA);assert.deepEqual(await state(),afterReadback);assert.deepEqual(await evidence(),providerA);
 assert.deepEqual(await counts(),{committedCuts:1,committedHolds:0});
 // Run only A's actual sole queued generation, then necessary canonical
 // fixed-calendar bridge as already supported; no new publication request.
 async function publishExact(x,original){
  const financialBefore=await rows(financialNames.slice(0,5)),provider=await evidence();
  await json(await run(x,original),200);
  const firstObject=await bucket.get('live/'+x.publicId+'/index.html');assert.ok(firstObject);
  assert.equal(firstObject.customMetadata.kind,'calendar-first-live-v1');
  const receipt=await db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(x.id).first();
  const activation=JSON.parse(receipt.activation_json),raw=JSON.parse(receipt.receipt_json);
  assert.equal(activation.firstSuccess.orderId,original.order.id);assert.equal(activation.soldTerm.paidRevisionId,original.order.revision_id);
  assert.equal(activation.expiresAtMs,addHostingCalendarMonthsIst(firstObject.uploaded.getTime(),12));
  assert.equal(raw.sha256,digest(await firstObject.text()));
  await json(await run(x,original),200);
  const status=await json(await app.fetch(origin+x.api+'/publication',{headers:{cookie:owner.cookie}}),200);
  assert.equal(status.entitled,true);assert.equal(status.liveGeneration,2);assert.equal(status.hostingExpiresAt,activation.expiresAtMs);
  assert.equal(new URL(status.url,origin).href,stable(x));
  const fixed=await bucket.get('live/'+x.publicId+'/index.html'),html=await fixed.text();
  const visitor=await guest.fetch(stable(x));assert.equal(visitor.status,200);assert.equal(await visitor.text(),html);
  assert.match(html,new RegExp(x.title));assert.deepEqual(await rows(financialNames.slice(0,5)),financialBefore);
  assert.deepEqual(await evidence(),provider);
  return {html,metadata:fixed.customMetadata,etag:fixed.etag};
 }
 const aLive=await publishExact(A,a);await denied(B);
 // B's actual capture commits while initial session is valid. Hold AFTER
 // native success, expire only that exact fictional session before final
 // helper return. Payment truth remains committed; stale private response
 // must never claim current verified-session authority.
 const providerBeforeB=await evidence(),h={ready:deferred(),release:deferred(),taken:false};fence=h;
 const oldCookie=owner.cookie,oldSession=owner.sessionId,pending=settle(B,b,'postcommit-hold');
 let timer,atHold;
 try{
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve({kind:'timeout'}),15000);});
  const reached=await Promise.race([h.ready.promise.then(()=>({kind:'held'})),pending.then(response=>({kind:'early',response})),timeout]);
  if(reached.kind==='early')throw Error('settlement returned before actual postcommit hold: '+reached.response.status+' '+await reached.response.text());
  assert.equal(reached.kind,'held');
  assert.deepEqual(await counts(),{committedCuts:1,committedHolds:1});
  atHold=await financial();assert.deepEqual(atHold.map(x=>x.length),[2,2,2,2,2,3,1,1]);
  const paidB=atHold[1].find(x=>x.id===b.order.id);assert.equal(paidB.state,'paid');assert.equal(paidB.payment_session_id,null);
  assert.equal(atHold[3].find(x=>x.order_id===b.order.id).provider_payment_id,'881');
  assert.equal(atHold[4].find(x=>x.invitation_id===B.id).order_id,b.order.id);
  assert.equal(atHold[5].find(x=>x.invitation_id===B.id).request_key,'purchase:'+b.order.id);
  assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind('2000-01-01T00:00:00.000Z',oldSession,owner.id).run()).meta.changes,1);
 }finally{clearTimeout(timer);h.release.resolve();fence=null;}
 const staleResponse=await pending,staleStatus=staleResponse.status,staleBody=await staleResponse.json();
 // Report exact observed native behavior but delay the causal privacy
 // assertion until all independent recovery oracles complete.
 t.diagnostic('Postcommit expired session helper response: '+JSON.stringify({status:staleStatus,hasOrderId:Object.hasOwn(staleBody,'orderId'),paid:staleBody.status==='paid',error:staleBody.error??null}));
 assert.deepEqual(await financial(),atHold);
 await noRead(B,oldCookie,401,'sign_in_required');await noRead(B,other.cookie,404,'not_found');
 assert.deepEqual(await evidence(),{...providerBeforeB,statusReads:providerBeforeB.statusReads+1,captureReads:providerBeforeB.captureReads+1});
 owner=await signIn(owner.email,owner.password);assert.notEqual(owner.sessionId,oldSession);
 const paidB=await expectPaid(B,b),providerB=await evidence(),committed=await state();
 assert.deepEqual(await json(await settle(B,b,'postcommit-hold'),409),{error:'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE'});
 assert.deepEqual(await expectPaid(B,b),paidB);
 assert.deepEqual(await state(),committed);assert.deepEqual(await evidence(),providerB);
 assert.deepEqual(await counts(),{committedCuts:1,committedHolds:1});
 const bLive=await publishExact(B,b);assert.notEqual(aLive.html,bLive.html);
 const originalGuest=await guest.fetch(stable(A));assert.equal(originalGuest.status,200);assert.equal(await originalGuest.text(),aLive.html);
 const originalObject=await bucket.get('live/'+A.publicId+'/index.html');assert.equal(originalObject.etag,aLive.etag);assert.deepEqual(originalObject.customMetadata,aLive.metadata);
 assert.deepEqual(await evidence(),providerB);assert.deepEqual((await financial()).map(x=>x.length),[2,2,2,2,2,4,2,2]);
 assert.deepEqual(outgoing,[]);
 // An expired session must not receive private success from this local
 // direct helper. Existing legacy GET and committed transaction unchanged.
 assert.equal(staleStatus,409,'postcommit session expiry must suppress private settlement success');
 assert.deepEqual(staleBody,{error:'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE'});
});