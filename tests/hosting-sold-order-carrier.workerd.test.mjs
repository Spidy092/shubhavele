import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createPaymentOrder,reconcilePaymentOrder} from '../workers/application/payments.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as read} from './fixtures/hosting-sold-order-carrier.mjs';
const T=1850000000000,SECRET='fictional-sandbox-secret';
function testGateway() {
  const orders = new Map();
  const calls = [];
  let sequence = 3200;
  const impl = {
    orders,
    calls,
    throwAfterPost: false,
    lookupFails: false,
    capture(orderId, providerPaymentId = "884000001", overrides = {}) {
      const order = orders.get(orderId);
      assert.ok(order);
      order.order_status = "PAID";
      const payment = { order_id: orderId, cf_payment_id: providerPaymentId, payment_status: "SUCCESS",
        payment_amount: order.order_amount, payment_currency: "INR", is_captured: true, ...overrides };
      order.payments.push(payment);
      return payment;
    },
    async fetcher(url, options) {
      const path = new URL(url);
      assert.equal(path.origin,"https://sandbox.cashfree.com");
      assert.equal(options.redirect,"error");
      assert.equal(options.headers["x-api-version"],"2025-01-01");
      assert.equal(options.headers["x-client-id"],"fictional-id");
      assert.equal(options.headers["x-client-secret"],SECRET);
      calls.push({ path: path.pathname, ...options });
      if (path.pathname === "/pg/orders" && options.method === "POST") {
        const body = JSON.parse(options.body);
        if (orders.has(body.order_id)) return Response.json({error:"conflict"}, {status:409});
        const order = { ...body, cf_order_id: String(sequence++), order_status: "ACTIVE",
          payment_session_id: "session_" + body.order_id, payments: [] };
        orders.set(body.order_id,order);
        if (impl.throwAfterPost) throw new Error("connection lost after provider wrote order");
        return Response.json(order);
      }
      if (impl.lookupFails) return Response.json({}, {status:503});
      const [,pg,kind,orderId,sub,paymentId] = path.pathname.split("/");
      assert.equal(pg,"pg"); assert.equal(kind,"orders");
      const order = orders.get(orderId);
      if (!order) return Response.json({}, {status:404});
      if (sub !== "payments") return Response.json(order);
      if (!paymentId) return Response.json(order.payments);
      const match = order.payments.find(p=>String(p.cf_payment_id)===paymentId);
      return match ? Response.json(match) : Response.json({}, {status:404});
    },
  };
  return impl;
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
test('actual local paid order carrier pins immutable calendar offer before capture without starting hosting; legacy remains unchanged',async t=>{
 const worker=(name,id)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:id}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('private','fictional-calendar-order'),worker('public','fictional-calendar-offer')]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','private'),publicDB=await mf.getD1Database('DB','public');
 for(const f of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(DB,'workers/application/migrations/'+f);
 await ddl(DB,'tests/fixtures/hosting-sold-order-carrier.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const input=n=>({invitationId:'inv-'+n,revisionId:'rev-'+n,ownerId:'fictional-owner-'+n,customerPhone:'9999999999'});
 for(let n=1;n<=4;n++){
  const i=input(n);
  await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu','{}',?,?)").bind(i.invitationId,i.ownerId,'public-'+n,T,T).run();
  await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(i.revisionId,i.invitationId,T).run();
 }
 const g=testGateway();let now=T;
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',CASHFREE_MODE:'sandbox',
 CASHFREE_CLIENT_ID:'fictional-id',CASHFREE_CLIENT_SECRET:SECRET,PAYMENT_PRICE_PAISA:'4900',TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled'};
 const opts={now:()=>now,fetcher:g.fetcher};
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'}),offerId='standard-invitation';
 const offer=(expectedVersion,price)=>({action:'publish',operationId:crypto.randomUUID(),expectedVersion,terms:{currency:'INR',sellingAmountPaisa:price,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}});
 assert.equal((await store.apply(offerId,offer(0,4900))).ok,true);
 const first=await createPaymentOrder(env,input(1),opts);assert.equal(first.status,'active');assert.equal(first.entitled,false);
 const scope=(n,order)=>({invitationId:input(n).invitationId,orderId:order.orderId,paidRevisionId:input(n).revisionId,ownerId:input(n).ownerId});
 const s=scope(1,first),unavailable={status:'unavailable'};
 assert.deepEqual(await pin({...env,TEST_HOSTING_SOLD_ORDER_CARRIER:'off'},s,store,offerId,1),unavailable);
 assert.deepEqual(await pin({...env,APP_ENV:'production'},s,store,offerId,1),unavailable);
 assert.deepEqual(await pin(env,{...s,ownerId:input(2).ownerId},store,offerId,1),unavailable);
 assert.deepEqual(await pin(env,s,store,offerId,2),unavailable);
 assert.deepEqual(await read(env,s),unavailable);
 assert.deepEqual(await pin(env,s,store,offerId,1),{status:'pinned-before-capture',offerRevision:offerId+':v1'});
 assert.deepEqual(await pin(env,s,store,offerId,1),{status:'pinned-before-capture',offerRevision:offerId+':v1'});
 assert.deepEqual(await read(env,s),unavailable);
 const originalPin=await DB.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(first.orderId).first();
 assert.equal(originalPin.offer_version,1);assert.equal(originalPin.amount_paisa,4900);
 assert.equal((await store.apply(offerId,offer(1,5900))).ok,true);
 assert.deepEqual(await pin(env,s,store,offerId,2),unavailable);
 now+=60_000;g.capture(first.orderId,'884000001');
 const paid=await reconcilePaymentOrder(env,{orderId:first.orderId,ownerId:s.ownerId},opts);
 assert.equal(paid.status,'paid');assert.equal(paid.entitled,true);
 const expected={status:'awaiting-first-publication',soldTerm:{contract:'hosting-sold-term/v1',kind:'calendar-months',invitationId:s.invitationId,orderId:s.orderId,offerRevision:offerId+':v1',paidRevisionId:s.paidRevisionId,purchasedAtMs:now,months:12,calendar:'Asia/Kolkata'}};
 assert.deepEqual(await read(env,s),expected);
 assert.deepEqual(await read(env,{...s,paidRevisionId:'rev-2'}),unavailable);
 assert.deepEqual(await pin(env,s,store,offerId,2),unavailable);
 const order=await DB.prepare('SELECT * FROM payment_orders WHERE id=?').bind(first.orderId).first();
 const job=await DB.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(s.invitationId).first();
 assert.equal(order.hosting_days,null);assert.equal(order.hosting_offer,null);assert.equal(order.paid_at,now);
 assert.equal(job.expires_at,null);assert.equal(job.work_state,'queued');
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM publication_live').first()).n,0);
 assert.deepEqual(await DB.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(first.orderId).first(),originalPin);
 await assert.rejects(DB.prepare('UPDATE local_hosting_calendar_order_pin SET offer_version=2 WHERE order_id=?').bind(first.orderId).run(),/immutable/i);
 await assert.rejects(DB.prepare('DELETE FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(first.orderId).run(),/immutable/i);
 // A separate existing legacy-days order retains actual persisted purchase expiry.
 const legacyEnv={...env,TEST_HOSTING_OFFER:JSON.stringify({version:'test-legacy',days:30})};
 const legacy=await createPaymentOrder(legacyEnv,{...input(2),hostingOfferKey:'test-legacy.30.INR.4900'},opts),ls=scope(2,legacy);
 assert.deepEqual(await pin(env,ls,store,offerId,2),unavailable);
 now+=60_000;g.capture(legacy.orderId,'884000002');
 assert.equal((await reconcilePaymentOrder(legacyEnv,{orderId:legacy.orderId,ownerId:ls.ownerId},opts)).entitled,true);
 const old=await DB.prepare('SELECT * FROM payment_orders WHERE id=?').bind(legacy.orderId).first();
 const oldJob=await DB.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(ls.invitationId).first();
 assert.equal(old.hosting_days,30);assert.equal(old.paid_at,now);assert.equal(oldJob.expires_at,now+30*86400000);
 assert.equal((await read(env,ls)).status,'legacy-retained');assert.equal((await read(env,ls)).soldTerm.expiresAtMs,oldJob.expires_at);
 // A no-days paid order lacking explicit prior carrier is not inferred as calendar.
 const missing=await createPaymentOrder(env,input(3),opts),ms=scope(3,missing);
 now+=60_000;g.capture(missing.orderId,'884000003');
 assert.equal((await reconcilePaymentOrder(env,{orderId:missing.orderId,ownerId:ms.ownerId},opts)).entitled,true);
 assert.deepEqual(await read(env,ms),unavailable);
 assert.deepEqual(await pin(env,ms,store,offerId,2),unavailable);
 assert.deepEqual(await read(env,s),expected); // no current-price or later clock inference
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM local_hosting_calendar_order_pin').first()).n,1);
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM publication_live').first()).n,0);
 t.diagnostic('Actual synthetic native order/capture/entitlement: exact pre-capture V1 pin, paid but awaiting first publication (no expiry), later V2 cannot change sold term; legacy 30-day persisted expiry unchanged; missing/reassigned carrier unavailable. Existing null-expiry product job never run; shipping needs distinct new publisher integration.');
});
