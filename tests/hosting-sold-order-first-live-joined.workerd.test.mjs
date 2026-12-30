import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createPaymentOrder,reconcilePaymentOrder} from '../workers/application/payments.mjs';
import {promoteArtifact,liveKey} from '../workers/application/publication.mjs';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as read} from './fixtures/hosting-sold-order-carrier.mjs';
import {prepareFirstCalendarArtifact,registerCalendarFirst,publishCalendarFirst,finalizeCalendarFirst} from './fixtures/hosting-calendar-first-live-rehearsal.mjs';
const secret='fictional-sandbox-secret';
const digest=html=>createHash('sha256').update(html).digest('hex');
function fictionalGateway(){
 const orders=new Map();let writes=0,reads=0;
 return {get writes(){return writes},get reads(){return reads},
  capture(id,number){const o=orders.get(id);assert.ok(o);o.order_status='PAID';o.payments=[{order_id:id,cf_payment_id:number,payment_status:'SUCCESS',payment_amount:o.order_amount,payment_currency:'INR',is_captured:true}]},
  async fetcher(url,opts){
   const u=new URL(url);assert.equal(u.origin,'https://sandbox.cashfree.com');assert.equal(opts.redirect,'error');
   assert.equal(opts.headers['x-client-secret'],secret);
   if(u.pathname==='/pg/orders'&&opts.method==='POST'){
    const body=JSON.parse(opts.body);assert.equal(orders.has(body.order_id),false);writes++;
    const row={...body,cf_order_id:String(4300+writes),order_status:'ACTIVE',payment_session_id:'fixture_'+body.order_id,payments:[]};
    orders.set(body.order_id,row);return Response.json(row);
   }
   reads++;const [,pg,kind,id,sub]=u.pathname.split('/');assert.equal(pg,'pg');assert.equal(kind,'orders');
   const row=orders.get(id);return row?Response.json(sub==='payments'?row.payments:row):Response.json({}, {status:404});
  }};
}
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await readFile(new URL('../'+path,import.meta.url),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
const row=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const rows=(db,sql,...v)=>db.prepare(sql).bind(...v).all().then(r=>r.results);
test('joined native C07 local paid calendar carrier → exact first R2 receipt → gated guest → same-link fixed expiry republish; legacy unchanged',async t=>{
 const stub=(name,id,bucket)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:id},...(bucket?{r2Buckets:{PUBLISHED_HTML:bucket}}:{})});
 const delivery=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
 const guestWorker=(name,bindings={})=>({name,compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:delivery}],r2Buckets:{PUBLISHED_HTML:'joined-live'},bindings});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  stub('private','joined-private','joined-live'),stub('public','joined-public'),
  guestWorker('default-guest'),guestWorker('local-guest',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'})
 ]}));t.after(()=>runtime.dispose());
 const DB=await runtime.getD1Database('DB','private'),publicDB=await runtime.getD1Database('DB','public'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','private');
 const defaultGuest=await runtime.getWorker('default-guest'),localGuest=await runtime.getWorker('local-guest');
 for(const f of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(DB,'workers/application/migrations/'+f);
 for(const f of ['hosting-sold-order-carrier.sql','hosting-calendar-first-live-rehearsal.sql'])await ddl(DB,'tests/fixtures/'+f);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const start=Date.now()-120_000;let now=start;
 const input=n=>({invitationId:'joined-inv-'+n,revisionId:'joined-rev-'+n,ownerId:'fictional-owner-'+n,customerPhone:'9999999999'});
 const publicId=n=>'fictional-c07-joined-public-'+n;
 for(let n=1;n<=2;n++){
  const i=input(n);
  await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu','{}',?,?)").bind(i.invitationId,i.ownerId,publicId(n),start,start).run();
  await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(i.revisionId,i.invitationId,start).run();
 }
 const g=fictionalGateway(),env={DB,PUBLISHED_HTML:bucket,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
 CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'fictional-id',CASHFREE_CLIENT_SECRET:secret,PAYMENT_PRICE_PAISA:'4900',TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled'};
 const opts={now:()=>now,fetcher:g.fetcher};
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'}),offerId='standard-invitation';
 const offer=(expectedVersion,price)=>({action:'publish',operationId:crypto.randomUUID(),expectedVersion,terms:{currency:'INR',sellingAmountPaisa:price,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}});
 assert.equal((await store.apply(offerId,offer(0,4900))).ok,true);
 const order=await createPaymentOrder(env,input(1),opts);
 const scope=(n,o)=>({invitationId:input(n).invitationId,orderId:o.orderId,paidRevisionId:input(n).revisionId,ownerId:input(n).ownerId});
 const s=scope(1,order);assert.equal((await pin(env,s,store,offerId,1)).status,'pinned-before-capture');
 assert.equal((await store.apply(offerId,offer(1,5900))).ok,true);
 now+=30_000;g.capture(order.orderId,'884000011');assert.equal((await reconcilePaymentOrder(env,{orderId:s.orderId,ownerId:s.ownerId},opts)).entitled,true);
 const pending=await read(env,s);assert.equal(pending.status,'awaiting-first-publication');assert.equal(pending.soldTerm.offerRevision,offerId+':v1');
 assert.equal(pending.soldTerm.purchasedAtMs,now);assert.equal(pending.soldTerm.months,12);assert.equal(pending.soldTerm.calendar,'Asia/Kolkata');
 assert.equal(Object.hasOwn(pending.soldTerm,'expiresAtMs'),false);assert.equal(await bucket.head(liveKey(publicId(1))),null);
 const purchaseJob=await row(DB,'SELECT * FROM publication_jobs WHERE invitation_id=?',s.invitationId);assert.equal(purchaseJob.expires_at,null);assert.equal(purchaseJob.work_state,'queued');
 // Real legacy payment/entitlement stays its original recorded day term.
 const legacyEnv={...env,TEST_HOSTING_OFFER:JSON.stringify({version:'test-legacy',days:30})};
 const legacy=await createPaymentOrder(legacyEnv,{...input(2),hostingOfferKey:'test-legacy.30.INR.4900'},opts),ls=scope(2,legacy);
 now+=30_000;g.capture(legacy.orderId,'884000012');assert.equal((await reconcilePaymentOrder(legacyEnv,{orderId:ls.orderId,ownerId:ls.ownerId},opts)).entitled,true);
 const legacyPaid=await read(env,ls),legacyRow=await row(DB,'SELECT * FROM payment_orders WHERE id=?',ls.orderId),legacyJob=await row(DB,'SELECT * FROM publication_jobs WHERE invitation_id=?',ls.invitationId);
 assert.equal(legacyPaid.status,'legacy-retained');assert.equal(legacyPaid.soldTerm.expiresAtMs,now+30*86400000);
 const paymentBefore=await rows(DB,'SELECT * FROM payment_orders ORDER BY id'),capturesBefore=await rows(DB,'SELECT * FROM payment_captures ORDER BY provider_payment_id'),entitlementsBefore=await rows(DB,'SELECT * FROM entitlements ORDER BY invitation_id');
 const carrierBefore=await rows(DB,'SELECT * FROM local_hosting_calendar_order_pin'),providerBefore={writes:g.writes,reads:g.reads};
 // First live artifact is prepared from the exact stored sold carrier, NOT from
 // today’s V2 offer, paid_at expiry arithmetic, or product null-expiry queue.
 const publicUrl='https://localhost/i/'+publicId(1)+'/',html='<!doctype html><html lang="en"><title>Joined fictional invitation</title><p>First paid invitation.</p></html>';
 const artifact=await prepareFirstCalendarArtifact({soldTerm:pending.soldTerm,publicId:publicId(1),revisionId:s.paidRevisionId,rendered:html});
 const payload={invitationId:s.invitationId,orderId:s.orderId,artifact};
 assert.equal((await registerCalendarFirst(env,{soldTerm:pending.soldTerm,artifact})).status,'awaiting-first-publication');
 const readReceipt=()=>row(DB,'SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?',s.invitationId);
 const noGuest=async worker=>{const r=await worker.fetch(publicUrl);assert.equal(r.status,404);await r.body?.cancel()};
 const snapshot=async()=>{const obj=await bucket.get(liveKey(publicId(1)));return obj?{uploaded:obj.uploaded.getTime(),version:obj.version,etag:obj.httpEtag,metadata:obj.customMetadata,html:await obj.text()}:null};
 const wrap=put=>({...env,PUBLISHED_HTML:{head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),put}});
 await assert.rejects(publishCalendarFirst(wrap(async()=>{throw Error('fixture first put failed')}),payload),/first put failed/);
 assert.equal(await snapshot(),null);assert.equal((await readReceipt()).activation_json,null);await noGuest(defaultGuest);await noGuest(localGuest);
 // Native R2 did commit, but ACK is lost. Exact local gate serves independently
 // with 12-month India cutoff; default-off reader refuses this first kind.
 await assert.rejects(publishCalendarFirst(wrap(async(...args)=>{const o=await bucket.put(...args);assert.ok(o);throw Error('fixture first put acknowledgement lost')}),payload),/acknowledgement lost/);
 const first=await snapshot();assert.equal(first.html,artifact.html);assert.equal(first.metadata.kind,'calendar-first-live-v1');assert.equal((await readReceipt()).activation_json,null);
 assert.ok(first.uploaded>pending.soldTerm.purchasedAtMs);assert.equal(Object.hasOwn(first.metadata,'expiresAt'),false);
 await noGuest(defaultGuest);let guest=await localGuest.fetch(publicUrl);assert.equal(guest.status,200);assert.equal(await guest.text(),first.html);
 const recorded=(await publishCalendarFirst(env,payload)).activation;
 assert.equal(recorded.firstSuccess.firstSucceededAtMs,first.uploaded);assert.equal(recorded.expiresAtMs,addHostingCalendarMonthsIst(first.uploaded,12));
 assert.notEqual(recorded.expiresAtMs,addHostingCalendarMonthsIst(pending.soldTerm.purchasedAtMs,12));
 assert.deepEqual(await snapshot(),first);const privateReceipt=await readReceipt();
 assert.deepEqual((await finalizeCalendarFirst(env,payload)).activation,recorded);
 const fixed=await snapshot();assert.equal(fixed.metadata.expiresAt,String(recorded.expiresAtMs));assert.equal(fixed.metadata.generation,'2');
 guest=await defaultGuest.fetch(publicUrl);assert.equal(guest.status,200);assert.equal(await guest.text(),fixed.html);
 // An actual ordinary generation CAS on the same URL after the explicit
 // bridge uses a separately saved fictional revision and EXACT prior expiry.
 const rev='joined-rev-1-later';await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,2,'{}',?)").bind(rev,s.invitationId,Date.now()).run();
 const esc=v=>encodeURIComponent(v).replaceAll('-','%2D');
 const nextHtml='<!doctype html>\n<!-- sv:1:'+esc(publicId(1))+':3:live:'+esc(rev)+':'+recorded.expiresAtMs+' -->\n<html lang="en"><title>Joined fictional revised invitation</title><p>Revised content, same hosted link.</p></html>';
 const next={publicId:publicId(1),generation:3,kind:'live',revisionId:rev,expiresAt:recorded.expiresAtMs,html:nextHtml,sha256:digest(nextHtml)};
 assert.equal((await promoteArtifact(bucket,next)).outcome,'done');const republished=await snapshot();
 assert.equal(republished.metadata.expiresAt,String(recorded.expiresAtMs));assert.equal(republished.metadata.revisionId,rev);
 guest=await defaultGuest.fetch(publicUrl);assert.equal(guest.status,200);assert.equal(await guest.text(),nextHtml);
 assert.equal((await promoteArtifact(bucket,next)).outcome,'done');assert.deepEqual(await snapshot(),republished);
 // Replaying first publication cannot reset after a newer revision replaced it.
 await assert.rejects(publishCalendarFirst(env,payload),/calendar-existing-object-conflict/);
 assert.deepEqual(await snapshot(),republished);assert.deepEqual(await readReceipt(),privateReceipt);
 assert.deepEqual(await rows(DB,'SELECT * FROM payment_orders ORDER BY id'),paymentBefore);
 assert.deepEqual(await rows(DB,'SELECT * FROM payment_captures ORDER BY provider_payment_id'),capturesBefore);
 assert.deepEqual(await rows(DB,'SELECT * FROM entitlements ORDER BY invitation_id'),entitlementsBefore);
 assert.deepEqual(await rows(DB,'SELECT * FROM local_hosting_calendar_order_pin'),carrierBefore);
 assert.deepEqual({writes:g.writes,reads:g.reads},providerBefore);
 assert.deepEqual(await row(DB,'SELECT * FROM payment_orders WHERE id=?',ls.orderId),legacyRow);
 assert.deepEqual(await row(DB,'SELECT * FROM publication_jobs WHERE invitation_id=?',ls.invitationId),legacyJob);
 assert.deepEqual(await read(env,ls),legacyPaid);
 assert.deepEqual(await row(DB,'SELECT * FROM publication_jobs WHERE invitation_id=?',s.invitationId),purchaseJob);
 assert.equal((await row(DB,'SELECT COUNT(*) n FROM publication_live')).n,0); // no product publication runner
 t.diagnostic('Joined actual disposable D1 order/capture/entitlement + immutable carrier + native R2 failure/lost ACK/first receipt + actual gated R2-only guest + fixed-expiry same URL ordinary republish/no duplicate charge. Legacy row/job unchanged. No product publisher or actual provider.');
});
