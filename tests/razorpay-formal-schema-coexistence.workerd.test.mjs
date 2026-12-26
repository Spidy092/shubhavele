import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {emptyInvitation} from '../workers/shared/invitations.mjs';
import {emptyNaaduFormalV8Draft,normalizeNaaduFormalV8Draft,formalNaaduV8Review} from '../workers/shared/naadu-formal-v8.mjs';
import {createPaymentOrder,readPaymentOrder,readInvitationCheckout,resumePaymentOrder,razorpayTestCheckoutQuote,razorpayTestRecoveryConfigured} from '../workers/application/payments.mjs';

// Disposable mixed optional schema only. Pre-recorded fictional metadata,
// actual local common writer with injected synthetic pending order responses,
// no real account, provider, capture, entitlement, public action or egress.
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const mainPaths=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const simple=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const annotated=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const base=(await Promise.all(mainPaths.map(p=>load('workers/application/migrations/'+p)))).flatMap(simple);
const formal=annotated(await load('workers/application/optional-migrations/formal-invitation-review/0001.sql'));
const payment=annotated(await load('workers/application/optional-migrations/razorpay-test/0001.sql'));
const hosting=simple(await load('workers/application/optional-migrations/hosting-reminders/0001.sql'));
const T=1850000000000, legacyId='shv_'+'1'.repeat(32);
const legacyColumns='id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,provider_order_id,payment_session_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days';
const receiptId='00000000-0000-4000-8000-000000000001';
const formalId='fixture-formal-project', formalOwner='fictional-formal-owner';
const old={...emptyInvitation('naadu'),title:'Fictional legacy unpaid invitation',_versions:{schema:1,template:1,renderer:1}};
const candidate={...emptyInvitation('classic-ivory'),title:'Fictional local TEST invitation',_versions:{schema:1,template:4,renderer:4}};
const formalDraft=normalizeNaaduFormalV8Draft({...emptyNaaduFormalV8Draft(),title:'Fictional stored formal receipt',
 sections:[{id:'formal-one',type:'text',enabled:true,title:'Fictional wording',text:'Fictional reviewed text'}],
 formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional person',role:'Host',honorific:''}],functionIds:[]}]},{projectId:formalId});
const marker=await formalNaaduV8Review(formalDraft,{projectId:formalId});assert.equal(marker.status,'ready');
const digest=createHash('sha256').update(JSON.stringify(formalDraft)).digest('hex');
const batch=(db,sql)=>db.batch(sql.map(x=>db.prepare(x)));
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
const all=async(db,q,...a)=>(await db.prepare(q).bind(...a).all()).results;

async function seed(db){
 await batch(db,base);await batch(db,formal);
 for(const [id,owner,revision,draft] of [['legacy-inv','fictional-legacy-owner','legacy-rev',old],['test-inv','fictional-test-owner','test-rev',candidate],[formalId,formalOwner,'',formalDraft]]){
  await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,owner,'public-'+id,draft.templateId,JSON.stringify(draft),T,T);
  if(revision)await run(db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)',revision,id,1,JSON.stringify(draft),T);
 }
 // Already recorded inert test-only receipt metadata. This does not call
 // a host approval/session route or produce a permission or a grant.
 await run(db,'INSERT INTO formal_invitation_reviews VALUES(?,?,?,?,?,?,?,?,?,?,?)',receiptId,formalId,formalOwner,1,2,8,8,digest,digest,JSON.stringify(marker.markers),T);
 await run(db,'INSERT INTO payment_orders('+legacyColumns+') VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  legacyId,'legacy-inv','legacy-rev',12345,'INR','cashfree_sandbox','legacy-key','active','1001','fictional-legacy-session',T,T+600000,0,null,'legacy-fixture',30);
}
const savedReceipt=db=>first(db,'SELECT * FROM formal_invitation_reviews WHERE receipt_id=?',receiptId);
const oldRow=db=>first(db,'SELECT '+legacyColumns+' FROM payment_orders WHERE id=?',legacyId);
const schema=db=>all(db,'SELECT name,type,tbl_name,sql FROM sqlite_schema ORDER BY name');
const count=async(db,table)=>(await first(db,'SELECT count(*) n FROM '+table)).n;

test('actual native formal receipt and optional canonical TEST payment schema coexist; guarded other consumer remains atomic',{timeout:120000},async t=>{
 const outbound=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'mixed-fixture',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'positive',GUARDED:'guarded'},outboundService:'denied'},
  {name:'denied',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',compatibilityDate:'2026-12-10',
   serviceBindings:{DENY(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[])});
 const db=await mf.getD1Database('DB','mixed-fixture'), guarded=await mf.getD1Database('GUARDED','mixed-fixture');
 await seed(db);
 const originalReceipt=await savedReceipt(db),originalOrder=await oldRow(db);
 const originalDraft=await first(db,'SELECT * FROM invitations WHERE id=?',formalId);
 const legacyInput={orderId:legacyId,ownerId:'fictional-legacy-owner'};
 const before=await readPaymentOrder({DB:db},legacyInput);
 assert.equal(before.entitled,false);assert.equal(before.paymentSessionId,'fictional-legacy-session');assert.equal(before.paymentProvider,undefined);
 const priorSummary=await readInvitationCheckout({DB:db},{invitationId:'legacy-inv',ownerId:'fictional-legacy-owner'});
 assert.equal(priorSummary.paymentSessionId,undefined);
 await batch(db,payment);
 assert.deepEqual(await oldRow(db),originalOrder);assert.deepEqual(await savedReceipt(db),originalReceipt);
 assert.deepEqual(await first(db,'SELECT * FROM invitations WHERE id=?',formalId),originalDraft);
 assert.deepEqual(await readPaymentOrder({DB:db},legacyInput),before);
 assert.deepEqual(await readInvitationCheckout({DB:db},{invitationId:'legacy-inv',ownerId:'fictional-legacy-owner'}),priorSummary);
 assert.deepEqual(await first(db,'SELECT provider_mode,merchant_ref,provider_receipt,payer_subject FROM payment_orders WHERE id=?',legacyId),
  {provider_mode:'sandbox',merchant_ref:null,provider_receipt:null,payer_subject:null});
 await assert.rejects(run(db,'UPDATE formal_invitation_reviews SET reviewed_at=? WHERE receipt_id=?',T+1,receiptId),/immutable/);

 const calls=[];let remote=null;
 const fetcher=async(url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.razorpay.com');assert.equal(options.redirect,'error');
  calls.push({method:options.method,path:u.pathname});
  if(u.pathname==='/v1/orders'&&options.method==='POST'){
   assert.equal(remote,null);
   const body=JSON.parse(options.body);
   assert.deepEqual(Object.keys(body).sort(),['amount','currency','partial_payment','receipt']);
   assert.equal(body.amount,12345);assert.equal(body.currency,'INR');assert.equal(body.partial_payment,false);
   remote={entity:'order',id:'order_FixtureCoexist1',receipt:body.receipt,amount:12345,currency:'INR',amount_paid:0,amount_due:12345,status:'created'};
   return Response.json(remote);
  }
  if(u.pathname==='/v1/orders/order_FixtureCoexist1'&&options.method==='GET')return Response.json(remote);
  if(u.pathname==='/v1/orders/order_FixtureCoexist1/payments'&&options.method==='GET')return Response.json({entity:'collection',count:0,items:[]});
  throw Error('Unexpected synthetic transport request');
 };
 const fixtureEnv={DB:db,APP_ENV:'development',APP_ORIGIN:'https://localhost:8788',AUTH_LOCAL_DEV:'true',PAYMENT_TEST_PROVIDER:'razorpay',
  RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:'test-fixture-coexist.30.INR.12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-fixture-coexist',days:30}),
  PAYMENT_PRICE_PAISA:'12345',RAZORPAY_TEST_MERCHANT_REF:'fictional-coexist-binding',RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalCoexist',RAZORPAY_TEST_KEY_SECRET:'fictional-local-placeholder'};
 const opts={now:()=>T,fetcher};
 const input={invitationId:'test-inv',ownerId:'fictional-test-owner',revisionId:'test-rev',hostingOfferKey:'test-fixture-coexist.30.INR.12345',customerPhone:'9999999999'};
 assert.equal(razorpayTestCheckoutQuote(fixtureEnv),null);
 assert.equal(razorpayTestRecoveryConfigured({...fixtureEnv,APP_ENV:'production'},opts),false);
 await assert.rejects(createPaymentOrder(fixtureEnv,input,{now:()=>T}),x=>x?.code==='RAZORPAY_TEST_UNAVAILABLE');
 assert.equal(calls.length,0);
 assert.deepEqual(razorpayTestCheckoutQuote(fixtureEnv,opts),{amountPaisa:12345,currency:'INR',hostingOfferKey:input.hostingOfferKey});
 const created=await createPaymentOrder(fixtureEnv,input,opts);
 assert.equal(created.paymentProvider,'razorpay');assert.equal(created.paymentMode,'test');assert.equal(created.status,'active');assert.equal(created.entitled,false);
 assert.equal(created.paymentSessionId,null);assert.equal(created.revisionId,input.revisionId);assert.equal(created.amountPaisa,12345);
 assert.equal(created.checkout.providerOrderId,remote.id);assert.match(created.orderId,/^shv_[a-f0-9]{32}$/);
 const pinned=await first(db,'SELECT * FROM payment_orders WHERE id=?',created.orderId);
 assert.deepEqual([pinned.invitation_id,pinned.revision_id,pinned.payer_subject,pinned.provider,pinned.provider_mode,pinned.merchant_ref,pinned.provider_receipt,pinned.amount_paisa,pinned.hosting_days],
  [input.invitationId,input.revisionId,input.ownerId,'razorpay','test','fictional-coexist-binding',created.orderId,12345,30]);
 const publicRead=await readInvitationCheckout({DB:db},{invitationId:input.invitationId,ownerId:input.ownerId});
 assert.equal(publicRead.paymentProvider,'razorpay');assert.equal(publicRead.checkout,undefined);assert.equal(publicRead.paymentSessionId,undefined);
 const resumed=await resumePaymentOrder({...fixtureEnv,PAYMENT_TEST_PROVIDER:undefined},{invitationId:input.invitationId,ownerId:input.ownerId,orderId:created.orderId},opts);
 assert.equal(resumed.orderId,created.orderId);assert.deepEqual(resumed.checkout,created.checkout);
 assert.equal(calls.filter(c=>c.method==='POST').length,1);
 assert.deepEqual(await oldRow(db),originalOrder);assert.deepEqual(await savedReceipt(db),originalReceipt);
 assert.deepEqual(await first(db,'SELECT * FROM invitations WHERE id=?',formalId),originalDraft);
 assert.equal(await count(db,'payment_orders'),2);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live'])assert.equal(await count(db,table),0,table);
 assert.deepEqual(await all(db,'PRAGMA foreign_key_check'),[]);

 // Exact installed source-only hosting reminder consumer, alongside the
 // formal receipt schema: the migration must stop before any rename or copy.
 // No reminder method, hosting state transition or receipt write is called.
 await seed(guarded);await batch(guarded,hosting);
 const guardReceipt=await savedReceipt(guarded),guardOrder=await oldRow(guarded),guardSchema=await schema(guarded);
 await assert.rejects(batch(guarded,payment));
 assert.deepEqual(await schema(guarded),guardSchema);assert.deepEqual(await oldRow(guarded),guardOrder);
 assert.deepEqual(await savedReceipt(guarded),guardReceipt);
 assert.equal((await first(guarded,"SELECT count(*) n FROM sqlite_schema WHERE name LIKE '_razorpay_%'")).n,0);
 assert.deepEqual(await all(guarded,'PRAGMA foreign_key_check'),[]);
 assert.deepEqual(outbound,[]);
 t.diagnostic('Mixed six base + formal receipt + canonical TEST schema: exact legacy read and formal receipt retained, one fictional pending create/resume, no capture/entitlement/job; exact other installed consumer holds schema atomically.');
});

