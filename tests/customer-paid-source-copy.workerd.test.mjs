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
// NONSHIPPING local-only paid-source copy. Existing native synthetic settlement and
// publisher are used only to establish the exact original owned funded invitation.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const digest=html=>createHash('sha256').update(html).digest('hex');
import {readTemplateDraftCopyPlan,copyTemplateDraft,readLocalPaidTemplateDraftCopyPlan,copyLocalPaidTemplateDraft} from '../workers/application/template-draft-copy.mjs';
async function exactWrapper(){
 const original=await readFile(resolve(root,'tests/customer-atomic-local-settlement.workerd.test.mjs'),'utf8');
 const begin='const wrapper=String.raw'+String.fromCharCode(96),end=String.fromCharCode(96)+';\nasync function ddl';
 const a=original.indexOf(begin),b=original.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a);assert.equal(original.indexOf(begin,a+1),-1);
 return original.slice(a+begin.length,b);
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
test('native verified paid source creates a separate unpaid text-only draft without touching original funded delivery',{timeout:120000},async t=>{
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
 const A=await makeDraft('Fictional atomic first publication'),B=await makeDraft('Fictional active order hold');
 const copySql=await readFile(resolve(root,'workers/application/optional-migrations/template-draft-copy/0001.sql'),'utf8');
 await db.batch(copySql.split(/^-- @statement\s*$/m).slice(1).map(x=>db.prepare(x.replace(/^\s*--.*$/gm,'').trim())));
 const copyEnv={...bindings,DB:db,INVITATION_DESIGN_COPY_LOCAL:'true',INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL:'local-v1'};
 const request=new Request(origin+'/api/invitations/'+A.id+'/design-copy');
 const scoped={request,ownerId:owner.id,sessionId:owner.sessionId,sourceId:A.id,sourceVersion:A.version,targetTemplateId:'classic-ivory'};
 const problem=(status,code)=>e=>e?.status===status&&e.code===code;
 const oldPlan=await readTemplateDraftCopyPlan(copyEnv,scoped);
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan(copyEnv,scoped),problem(409,'design_copy_source_unavailable'));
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
 await denied(A);await denied(B);
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan(copyEnv,{...scoped,sourceId:B.id,sourceVersion:B.version}),problem(409,'design_copy_source_unavailable'));
 const fake=await mark(A,a);assert.equal(fake.status,303);await fake.body?.cancel();
 const paid=await json(await settle(A,a),200);
 assert.equal(paid.orderId,a.order.id);assert.equal(paid.status,'paid');assert.equal(paid.entitled,true);
 const prepayCopy={...scoped,reviewed:true,copyIntentId:crypto.randomUUID(),planRef:oldPlan.planRef};
 await assert.rejects(copyTemplateDraft(copyEnv,prepayCopy),problem(409,'design_copy_source_unavailable'));
 await assert.rejects(copyLocalPaidTemplateDraft(copyEnv,prepayCopy),problem(409,'design_copy_plan_changed'));
 const pendingPlan=await readLocalPaidTemplateDraftCopyPlan(copyEnv,scoped);
 assert.equal(pendingPlan.sourceKind,'paid-current-saved-draft');
 assert.notEqual(pendingPlan.planRef,oldPlan.planRef);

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
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan(copyEnv,scoped),problem(409,'design_copy_source_changed'));
 const currentScope={...scoped,sourceVersion:sourceAfter.version};
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan({...copyEnv,INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL:''},currentScope),problem(404,'not_found'));
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan({...copyEnv,APP_ENV:'production'},currentScope),problem(404,'not_found'));
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan({...copyEnv,TEAM_TEST_ONLY:'true'},currentScope),problem(404,'not_found'));
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan(copyEnv,{...currentScope,ownerId:other.id,sessionId:other.sessionId}),problem(404,'not_found'));
 await assert.rejects(readLocalPaidTemplateDraftCopyPlan(copyEnv,{...currentScope,sessionId:other.sessionId}),problem(401,'verified_sign_in_required'));
 const originalState=await state(),historyBefore=await rows(['invitation_design_copy_receipts']),gatewayBefore=await evidence();
 const plan=await readLocalPaidTemplateDraftCopyPlan(copyEnv,currentScope);
 assert.deepEqual(Object.keys(plan).sort(),['planRef','sourceId','sourceKind','sourceTemplateId','sourceVersion','staysInOriginal','targetPins','targetTemplateId','willCopy']);
 assert.equal(plan.sourceKind,'paid-current-saved-draft');assert.equal(plan.sourceId,A.id);assert.equal(plan.sourceVersion,sourceAfter.version);
 assert.deepEqual(plan.targetPins,{schema:1,template:1,renderer:1});assert.equal(plan.targetTemplateId,'classic-ivory');
 assert.ok(plan.staysInOriginal.fields.includes('mapUrl')&&plan.staysInOriginal.fields.includes('coverImageAssetId'));
 assert.ok(plan.staysInOriginal.sections.some(x=>x.id==='retain'));assert.ok(plan.willCopy.sections.some(x=>x.id==='carry'));
 const planJson=JSON.stringify(plan);for(const value of [a.order.id,a.order.revision_id,asset,owner.id,'Current private saved text only'])assert.ok(!planJson.includes(value));
 assert.deepEqual(await state(),originalState);assert.deepEqual(await rows(['invitation_design_copy_receipts']),historyBefore);
 const apply={...currentScope,reviewed:true,copyIntentId:crypto.randomUUID(),planRef:plan.planRef};
 await assert.rejects(copyLocalPaidTemplateDraft(copyEnv,{...apply,reviewed:false}),problem(400,'invalid_design_copy_request'));
 await assert.rejects(copyLocalPaidTemplateDraft(copyEnv,{...apply,planRef:oldPlan.planRef}),problem(409,'design_copy_plan_changed'));
 // Actual native batch seam: insert conflicting open order after exact paid
 // plan read but before receipt claim, with only fictional inert order state.
 const raceOrder='shv_'+crypto.randomUUID().replaceAll('-',''),raceKey=crypto.randomUUID(),at=Date.now();
 let raceCount=0;
 const raceDB={prepare:db.prepare.bind(db),async batch(statements){
  assert.equal((await db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'active',?,?)").bind(raceOrder,A.id,a.order.revision_id,raceKey,at,at+60000).run()).meta.changes,1);
  raceCount++;return db.batch(statements);
 }};
 try{await assert.rejects(copyLocalPaidTemplateDraft({...copyEnv,DB:raceDB},apply),problem(409,'design_copy_source_unavailable'));}
 finally{await db.prepare('DELETE FROM payment_orders WHERE id=?').bind(raceOrder).run();}
 assert.equal(raceCount,1);assert.deepEqual(await state(),originalState);assert.deepEqual(await rows(['invitation_design_copy_receipts']),historyBefore);
 // A second held native batch changes the current owner (fictional DB only).
 // Previously verified owner/session cannot create a copy from the new owner's draft.
 let ownerRace=0;
 const ownerDB={prepare:db.prepare.bind(db),async batch(statements){
  assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(other.id,A.id,owner.id).run()).meta.changes,1);
  ownerRace++;return db.batch(statements);
 }};
 try{await assert.rejects(copyLocalPaidTemplateDraft({...copyEnv,DB:ownerDB},apply),problem(404,'not_found'));}
 finally{assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(owner.id,A.id,other.id).run()).meta.changes,1);}
 assert.equal(ownerRace,1);assert.deepEqual(await state(),originalState);assert.deepEqual(await rows(['invitation_design_copy_receipts']),historyBefore);
 // A third held native batch expires the exact previously verified session.
 // It must create no receipt or target, even with a valid historical paid row.
 const nativeSession=await db.prepare('SELECT * FROM session WHERE id=? AND userId=?').bind(owner.sessionId,owner.id).first();
 let expired=0;
 const expireDB={prepare:db.prepare.bind(db),async batch(statements){
  assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind('2000-01-01T00:00:00.000Z',owner.sessionId,owner.id).run()).meta.changes,1);
  expired++;return db.batch(statements);
 }};
 try{await assert.rejects(copyLocalPaidTemplateDraft({...copyEnv,DB:expireDB},apply),problem(401,'verified_sign_in_required'));}
 finally{await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind(nativeSession.expiresAt,owner.sessionId,owner.id).run();}
 assert.equal(expired,1);assert.deepEqual(await state(),originalState);assert.deepEqual(await rows(['invitation_design_copy_receipts']),historyBefore);
 // Exactly one native receipt and a new unpaid draft. Simulate only loss of
 // the acknowledged committed native batch; the exact retry recovers it.
 let lost=0;const lostDB={prepare:db.prepare.bind(db),async batch(statements){const result=await db.batch(statements);assert.ok(result.every(x=>x.success));lost++;throw Error('fictional lost paid-copy acknowledgement');}};
 await assert.rejects(copyLocalPaidTemplateDraft({...copyEnv,DB:lostDB},apply));
 assert.equal(lost,1);
 const copied=await copyLocalPaidTemplateDraft(copyEnv,apply);assert.equal(copied.replayed,true);assert.equal(copied.version,1);assert.notEqual(copied.invitationId,A.id);
 const after=await state();assert.deepEqual(await copyLocalPaidTemplateDraft(copyEnv,apply),copied);assert.deepEqual(await state(),after);
 const receipts=(await rows(['invitation_design_copy_receipts']))[0];assert.equal(receipts.length,1);assert.equal(receipts[0].created_invitation_id,copied.invitationId);
 assert.equal(receipts[0].source_invitation_id,A.id);assert.equal(receipts[0].source_version,sourceAfter.version);
 const target=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(copied.invitationId).first();
 assert.equal(target.owner_id,owner.id);assert.equal(target.template_id,'classic-ivory');assert.equal(target.draft_version,1);assert.notEqual(target.public_id,A.publicId);
 const detail=await json(await app.fetch(origin+'/api/invitations/'+target.id,{headers:{cookie:owner.cookie}}),200);
 assert.equal(detail.draft.title,'Current private saved text only');assert.equal(detail.draft.mapUrl,'');assert.equal(detail.draft.coverImageAssetId,'');
 assert.deepEqual(detail.draft.sections.map(x=>x.id),['carry']);assert.equal(detail.draft.sections[0].text,'Current version wording');
 assert.deepEqual(detail.draft._versions,{schema:1,template:1,renderer:1});
 assert.equal(await db.prepare('SELECT COUNT(*) n FROM invitations').first().then(x=>x.n),3);
 for(const table of ['revisions','payment_orders','entitlements','publication_jobs','publication_live','preview_grants','media']){
  assert.equal((await db.prepare('SELECT count(*) n FROM '+table+' WHERE invitation_id=?').bind(target.id).first()).n,0,table);
 }
 // No financial/frozen/history/media/capability changes or actual guest bytes changed.
 assert.deepEqual(after[0][0].filter(i=>i.id!==target.id),originalState[0][0]);
 assert.deepEqual(after[0].slice(1),originalState[0].slice(1));
 assert.deepEqual(after.slice(1),originalState.slice(1));
 const same=await bucket.get('live/'+A.publicId+'/index.html');assert.equal(await same.text(),fixedHtml);
 assert.deepEqual(same.customMetadata,fixed.customMetadata);assert.equal(same.etag,fixed.etag);
 const finalGuest=await guest.fetch(stable(A));assert.equal(finalGuest.status,200);assert.equal(await finalGuest.text(),fixedHtml);
 await denied({publicId:target.public_id});assert.deepEqual(await evidence(),gatewayBefore);assert.deepEqual(outgoing,[]);
 t.diagnostic('Current saved paid-source copy only: actual same paid frozen original and independent guest unchanged; one separate unpaid target text-only, expired-session/active-order batch fence and committed lost-ACK receipt. No route or production.');
});