// Private integration only: two real local SQLite stores, application payment schema,
// first-party consent module and mock delivery. No browser identifier is minted from
// the local preference toggles; test-side authorities explicitly supply their stamps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID as id} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {activeSurface,createLocalConsent,classifyArrival} from '../public/privacy/local-consent.mjs';
import {openSyntheticIntake} from '../tools/marketing/synthetic-intake.mjs';
import {openMockAdsOutbox} from '../tools/marketing-attribution/outbox.mjs';
import {openSandboxMarketingReceipts} from '../tools/marketing-attribution/verified-payment-source.mjs';

test('reject → analytics only → marketing only → reject: no backwards attribution, no secret persists, private links excluded',()=>{
 const entries=new Map(),trace=[],storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
 const ctrl=createLocalConsent({surface:'catalogue',storage,arrival:()=>{trace.push('source-read');return {search:'?utm_source=fb&utm_source=instagram&utm_campaign=FICTIONAL-PRIVATE&utm_term=SECRET&fbclid=SECRET',referrer:'https://www.google.com/search?q=SECRET'}}});
 assert.equal(ctrl.record('catalogue_browse'),false);assert.deepEqual(trace,[]);assert.equal(entries.size,0);
 assert.equal(ctrl.choose({analytics:false,marketing:false}),true);assert.equal(ctrl.snapshot().attribution,null);assert.deepEqual(trace,[]);
 ctrl.choose({analytics:true,marketing:false});assert.equal(ctrl.record('catalogue_filter'),true);assert.equal(ctrl.snapshot().counts.catalogue_view,1);assert.deepEqual(trace,[]);
 ctrl.choose({analytics:false,marketing:true});assert.equal(ctrl.record('catalogue_filter'),false);
 assert.deepEqual(ctrl.snapshot().counts,{});assert.deepEqual(ctrl.snapshot().attribution,{channel:'other',medium:'unspecified',campaign:'unlisted'});assert.deepEqual(trace,['source-read']);
 const editor=createLocalConsent({surface:'customer-editor',storage,arrival:()=>{throw Error('private editor must never inspect URL or referrer')}});
 assert.equal(editor.snapshot().attribution,null);
 ctrl.choose({analytics:false,marketing:false});editor.refresh();assert.equal(ctrl.snapshot().attribution,null);assert.equal(entries.size,1);assert.doesNotMatch(JSON.stringify([...entries]),/PRIVATE|SECRET|fbclid|instagram|google/);
 const url=(path,search='',hash='')=>({hostname:'127.0.0.1',pathname:path,search,hash});
 for(const [u,decl] of [[url('/i/id'),'catalogue'],[url('/desk/'),'customer-editor'],[url('/app/','?code=fictional'),'customer-editor'],[url('/','','#review-code'),'catalogue'],[url('/','?token=fixture'),'catalogue']])assert.equal(activeSurface(u,decl),null);
 assert.equal(classifyArrival('', 'https://instagram.com.example.invalid/?utm_source=fb').channel,'other');
});

const noticeVersion='fixture-notice-qa', clock=1780000000000;
async function rig(t){
 const dir=await mkdtemp(join(tmpdir(),'shv-mkt-journey-')),tenant=id(),consentRef=id(),bindings=new Map(),contexts=new WeakSet();
 const c={tenant,consentRef,noticeVersion,consentRevision:1,withdrawn:false,analytics_storage:false,ad_storage:false,ad_user_data:false,ad_personalization:false};
 let meta=false; const consent=()=>({...c,meta_ads:meta});
 const ctx=surface=>{const x={tenant,surface};contexts.add(x);return x;};
 const app=join(dir,'application.sqlite'),db=new DatabaseSync(app);
 db.exec("CREATE TABLE invitations(id TEXT PRIMARY KEY);CREATE TABLE revisions(id TEXT PRIMARY KEY);INSERT INTO invitations VALUES('inv');INSERT INTO revisions VALUES('rev');");
 db.exec(await readFile(new URL('../workers/application/migrations/0003_payments.sql',import.meta.url),'utf8'));
 const pay=openSandboxMarketingReceipts(app,(tn,ref)=>tn===tenant?bindings.get(ref):undefined);
 const intake=openSyntheticIntake({file:join(dir,'intake.sqlite'),allowedTenants:[tenant],noticeVersion,now:()=>clock+20,authorizeContext:x=>contexts.has(x),readConsent:(tn,ref)=>tn===tenant&&ref===consentRef?{...c}:undefined,
 readMetaChoiceAtCollection:(tn,ref,revision)=>tn===tenant&&ref===consentRef&&revision===c.consentRevision?{tenant,consentRef,consentRevision:revision,noticeVersion,meta_ads:meta}:null,
 readReceipt:(tn,ref)=>{const e=pay.read(tn,ref);return e?{tenant,eventKey:e.eventKey,conversionRef:ref,consentRef,consentRevision:e.consentRevision,noticeVersion:e.noticeVersion,name:e.name,state:'captured',independentlyVerified:true,channel:'direct',environment:'synthetic'}:undefined;}});
 const out=openMockAdsOutbox(join(dir,'outbox.sqlite'),{enabled:true,tenant,noticeVersion,readConsent:(tn,ref)=>tn===tenant&&ref===consentRef?consent():undefined,readConsentAtEvent:(tn,key)=>tn===tenant?intake.consentAtEvent(ctx('internal_destination'),key,'ads'):undefined,
 readPublicEvent:(tn,key)=>tn===tenant?intake.eventFor(ctx('internal_destination'),key,'ads'):undefined,readVerifiedPurchase:pay.read,now:()=>clock+100,policy:{leaseMs:10,retryMs:20,maxAttempts:3}});
 t.after(async()=>{out.close();intake.close();pay.close();db.close();await rm(dir,{recursive:true,force:true});});
 const body=(name)=>({eventKey:id(),consentRef,noticeVersion,consentRevision:c.consentRevision,name});
 const drain=()=>{for(let i=0;i<5;i++){const j=out.claim();if(!j)return;out.deliver(j);}assert.fail('unexpected delivery count');};
 return {c,ctx,intake,out,body,drain,db,tenant,bindings,meta:v=>meta=v};
}

test('checkout is public intent only; reject and protected events do not feed either queue, and a later provider opt-in cannot backfill',async t=>{
 const x=await rig(t),ev=x.body('checkout_started');
 assert.equal(x.intake.observe(x.ctx('public_template'),ev),'held');assert.equal(x.out.enqueuePublic(ev.eventKey),'suppressed');
 Object.assign(x.c,{analytics_storage:true,ad_storage:true,ad_user_data:true,consentRevision:2});
 const b=x.body('checkout_started');assert.equal(x.intake.observe(x.ctx('private_studio'),b),'held');
 assert.equal(x.intake.observe(x.ctx('public_template'),{...b,url:'https://example.invalid/?token=QA'}),'held');
 assert.equal(x.intake.observe(x.ctx('public_template'),b),'recorded');assert.equal(x.intake.observe(x.ctx('public_template'),b),'duplicate');
 x.meta(true);assert.equal(x.out.enqueuePublic(b.eventKey),'suppressed');assert.equal(x.out.enqueueVerifiedPurchase(b.eventKey),'suppressed');
 const fresh=x.body('checkout_started');assert.equal(x.intake.observe(x.ctx('public_template'),fresh),'recorded');
 assert.equal(x.out.enqueuePublic(fresh.eventKey),'queued');x.drain();
 const sent=x.out.readMockNetwork();assert.equal(sent.length,2);assert.ok(sent.every(s=>s.provider.startsWith('meta_')));assert.equal(sent[0].event_id??sent[0].options.eventID,sent[1].event_id??sent[1].options.eventID);
 const report=x.intake.report(x.ctx('internal_report'));assert.equal(report.counts.checkout_started,2);assert.equal(report.counts.purchase_confirmed,0);assert.equal(report.deniedVisits,null);
});

test('verified sandbox capture + entitlement → one private conversion; wrong amount, retries and withdrawal between claim and delivery',async t=>{
 const x=await rig(t);Object.assign(x.c,{ad_storage:true,ad_user_data:true});x.meta(true);
 const b={...x.body('purchase_confirmed'),conversionRef:id()};x.bindings.set(b.conversionRef,{tenant:x.tenant,receipt:b.conversionRef,eventKey:b.eventKey,consentRef:b.consentRef,consentRevision:1,noticeVersion,eventTime:clock,orderId:'fictional-order'});
 x.db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES('fictional-order','inv','rev',8900,'INR','cashfree_sandbox','fixture','paid',?,?,?)").run(clock-100,clock+10,clock);
 x.db.prepare("INSERT INTO payment_captures VALUES('fictional-provider-id','fictional-order',8800,'INR',?)").run(clock);
 x.db.prepare("INSERT INTO entitlements VALUES('inv','fictional-order',?)").run(clock);
 const billing=x.ctx('server_billing');assert.equal(x.intake.confirm(billing,b),'held');assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'suppressed');
 x.db.exec('UPDATE payment_captures SET amount_paisa=8900');
 assert.equal(x.intake.confirm(x.ctx('public_template'),b),'held');assert.equal(x.intake.confirm(billing,{...b,eventKey:id()}),'held');assert.equal(x.intake.confirm(billing,b),'recorded');assert.equal(x.intake.confirm(billing,b),'duplicate');
 assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'queued');assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'existing');
 // Ads-only has one eligible verified purchase, but zero first-party measured purchases.
 assert.equal(x.intake.report(x.ctx('internal_report')).counts.purchase_confirmed,0);
 const lease=x.out.claim();assert.ok(lease);x.c.withdrawn=true;++x.c.consentRevision;
 assert.equal(x.intake.syncConsent(x.ctx('consent_service'),b.consentRef),'checked');
 x.out.deliver(lease);x.drain();assert.deepEqual(x.out.readMockNetwork(),[]);
 assert.equal(x.intake.eventFor(x.ctx('internal_destination'),b.eventKey,'ads'),null);
 assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'suppressed');
});

test('a paid and entitled order with all three temporal checks projects one Google mock; no later Meta grant, no order or browser identifier',async t=>{
 const x=await rig(t);Object.assign(x.c,{analytics_storage:true,ad_storage:true,ad_user_data:true});
 const b={...x.body('purchase_confirmed'),conversionRef:id()};
 x.bindings.set(b.conversionRef,{tenant:x.tenant,receipt:b.conversionRef,eventKey:b.eventKey,consentRef:b.consentRef,consentRevision:1,noticeVersion,eventTime:clock,orderId:'fictional-unshared-order'});
 x.db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES('fictional-unshared-order','inv','rev',100,'INR','cashfree_sandbox','fixture','paid',?,?,?)").run(clock-100,clock+10,clock);
 x.db.prepare("INSERT INTO payment_captures VALUES('fictional-unshared-id','fictional-unshared-order',100,'INR',?)").run(clock);
 x.db.prepare("INSERT INTO entitlements VALUES('inv','fictional-unshared-order',?)").run(clock);
 assert.equal(x.intake.confirm(x.ctx('server_billing'),b),'recorded');x.meta(true); // AFTER recording, not valid for this purchase
 assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'queued');x.drain();
 assert.equal(x.out.enqueueVerifiedPurchase(b.conversionRef),'existing');x.drain();
 const sent=x.out.readMockNetwork();assert.equal(sent.length,1);assert.equal(sent[0].provider,'google_ads');
 assert.equal(sent[0].transaction_id,b.eventKey);assert.equal(sent[0].consent.ad_personalization,'denied');
 for(const marker of [x.tenant,b.consentRef,b.conversionRef,'fictional-unshared'])assert.ok(!JSON.stringify(sent).includes(marker));
 assert.equal(x.intake.report(x.ctx('internal_report')).counts.purchase_confirmed,1);
});
