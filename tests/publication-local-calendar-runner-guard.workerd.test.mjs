import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {runPublicationJobs} from '../workers/application/publication.mjs';
import {createPaymentOrder,reconcilePaymentOrder} from '../workers/application/payments.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {pinLocalCalendarOrder as pin,readLocalPaidHostingSoldTerm as read} from './fixtures/hosting-sold-order-carrier.mjs';
const T=Date.now()-300000,SECRET='fictional-sandbox-secret';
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

async function fixture(t,sidecar=true){
 const raw=await readFile(new URL('../workers/delivery/index.mjs',import.meta.url),'utf8');
 const worker=(name,id)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:id}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {...worker('private','fictional-calendar-order'),r2Buckets:{PUBLISHED_HTML:'fictional-calendar-runner-live'}},
  worker('public','fictional-calendar-offer'),
  {name:'guest',compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'delivery.mjs',contents:raw}],r2Buckets:{PUBLISHED_HTML:'fictional-calendar-runner-live'}}
 ]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','private'),publicDB=await mf.getD1Database('DB','public'),bucket=await mf.getR2Bucket('PUBLISHED_HTML','private'),guest=await mf.getWorker('guest');
 for(const f of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(DB,'workers/application/migrations/'+f);
 if(sidecar)await ddl(DB,'tests/fixtures/hosting-sold-order-carrier.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const input=n=>({invitationId:'fictional-runner-inv-'+n,revisionId:'fictional-runner-rev-'+n,ownerId:'fictional-runner-owner-'+n,customerPhone:'9999999999'});
 const publicId=n=>'fictional-runner-public-'+n;
 for(let n=1;n<=5;n++){
  const i=input(n);
  await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu','{}',?,?)")
   .bind(i.invitationId,i.ownerId,publicId(n),T,T).run();
  await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(i.revisionId,i.invitationId,T).run();
 }
 const g=testGateway();let now=T,renderCount=0;
 const storageCalls=[];
 const PUBLISHED_HTML={
  async get(key,...rest){storageCalls.push('get');return bucket.get(key,...rest)},
  async head(key,...rest){storageCalls.push('head');return bucket.head(key,...rest)},
  async put(key,value,options){storageCalls.push('put');return bucket.put(key,value,options)}
 };
 const env={DB,PUBLISHED_HTML,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',CASHFREE_MODE:'sandbox',
  CASHFREE_CLIENT_ID:'fictional-id',CASHFREE_CLIENT_SECRET:SECRET,PAYMENT_PRICE_PAISA:'4900',TEST_HOSTING_SOLD_ORDER_CARRIER:'enabled'};
 const options={now:()=>now,fetcher:g.fetcher};
 const store=publicStore({DB:publicDB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'}),offerId='standard-invitation';
 const offer={action:'publish',operationId:crypto.randomUUID(),expectedVersion:0,terms:{currency:'INR',sellingAmountPaisa:4900,referenceAmountPaisa:null,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}};
 assert.equal((await store.apply(offerId,offer)).ok,true);
 const paid=async(n,{pinBefore=false,legacy=false,enabled=true}={})=>{
  const config={...env,TEST_HOSTING_SOLD_ORDER_CARRIER:enabled?'enabled':'off',...(legacy?{TEST_HOSTING_OFFER:JSON.stringify({version:'test-legacy',days:30})}:{})};
  const i=input(n),created=await createPaymentOrder(config,{...i,...(legacy?{hostingOfferKey:'test-legacy.30.INR.4900'}:{})},options);
  assert.equal(created.status,'active');
  const scope={invitationId:i.invitationId,orderId:created.orderId,paidRevisionId:i.revisionId,ownerId:i.ownerId};
  if(pinBefore)assert.deepEqual(await pin(env,scope,store,offerId,1),{status:'pinned-before-capture',offerRevision:offerId+':v1'});
  now+=1000;g.capture(created.orderId,'88400000'+n);
  const result=await reconcilePaymentOrder(config,{orderId:created.orderId,ownerId:i.ownerId},options);
  assert.equal(result.entitled,true);assert.equal(result.status,'paid');
  return {scope,config,paidAt:now};
 };
 const job=n=>DB.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation').bind(input(n).invitationId).all().then(r=>r.results);
 const observed=n=>DB.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(input(n).invitationId).first();
 const run=async(config=env)=>runPublicationJobs(config,{render:async()=>{renderCount++;return '<!doctype html><html lang="en"><title>Fictional legacy runner</title><p>Local only</p></html>'}});
 const guestRead=async(n,status)=>{const r=await guest.fetch('https://localhost/i/'+publicId(n)+'/');assert.equal(r.status,status);await r.body?.cancel();};
 const live=n=>bucket.head('live/'+publicId(n)+'/index.html');
 const history=n=>bucket.head('history/'+publicId(n)+'/1/index.html');
 return {DB,env,bucket,paid,job,observed,run,guestRead,live,history,storageCalls,renderCount:()=>renderCount};
}
async function assertHeld(f,n,reason){
 const jobs=await f.job(n);assert.equal(jobs.length,1);const j=jobs[0];
 assert.equal(j.generation,1);assert.equal(j.work_state,'retry');assert.equal(j.attempts,1);
 assert.equal(j.expires_at,null);assert.equal(j.last_error,reason);assert.equal(j.lease_id,null);assert.equal(j.lease_until,null);assert.equal(j.finished_at,null);
 assert.equal(await f.observed(n),null);assert.equal(await f.live(n),null);assert.equal(await f.history(n),null);await f.guestRead(n,404);
}

test('actual local runner holds exact claimed calendar sidecar and unknown null without R2/render; finite and historical default legacy remain unchanged',async t=>{
 const f=await fixture(t);
 const known=await f.paid(1,{pinBefore:true});
 const sold=await read(f.env,known.scope);assert.equal(sold.status,'awaiting-first-publication');
 assert.equal((await f.job(1))[0].work_state,'queued');assert.equal((await f.job(1))[0].expires_at,null);
 const pinBefore=await f.DB.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(known.scope.orderId).first();
 assert.deepEqual(await f.run(known.config),{retry:1});
 await assertHeld(f,1,'calendar-local-publication-carrier-required');
 assert.equal(f.renderCount(),0);assert.deepEqual(f.storageCalls,[]);
 assert.deepEqual(await f.DB.prepare('SELECT * FROM local_hosting_calendar_order_pin WHERE order_id=?').bind(known.scope.orderId).first(),pinBefore);
 const unknown=await f.paid(2);
 assert.equal((await read(f.env,unknown.scope)).status,'unavailable');
 assert.deepEqual(await f.run(unknown.config),{retry:1});
 await assertHeld(f,2,'calendar-local-paid-scope-unverified');
 assert.equal(f.renderCount(),0);assert.deepEqual(f.storageCalls,[]);
 // Explicit paid pin for another order/revision cannot be reused. Native
 // existing immutable insert prevents substitution; no unsafe fallback.
 const third=await f.paid(3,{legacy:true});
 const expiry=(await f.job(3))[0].expires_at;
 assert.equal(expiry,third.paidAt+30*86400000);
 assert.deepEqual(await f.run(third.config),{done:1});
 assert.equal((await f.job(3))[0].work_state,'done');
 assert.equal((await f.observed(3)).expires_at,expiry);
 const finite=await f.live(3);assert.equal(finite.customMetadata.expiresAt,String(expiry));
 assert.ok(await f.history(3));await f.guestRead(3,200);
 const count=f.renderCount();assert.equal(count,1);
 // Existing historical default null path remains unchanged with the local
 // sidecar gate OFF. This is an isolated regression fixture, not a new
 // calendar entitlement or an approved indefinite production offer.
 const historical=await f.paid(4,{enabled:false});
 assert.equal((await f.job(4))[0].expires_at,null);
 assert.deepEqual(await f.run(historical.config),{done:1});
 assert.equal((await f.job(4))[0].work_state,'done');assert.equal((await f.observed(4)).expires_at,null);
 const old=await f.live(4);assert.equal(old.customMetadata.expiresAt,undefined);assert.ok(await f.history(4));await f.guestRead(4,200);
 assert.equal(f.renderCount(),count+1);
});

test('actual local runner with explicit carrier gate but absent sidecar schema fails closed without guest writes',async t=>{
 const f=await fixture(t,false),unknown=await f.paid(5);
 assert.deepEqual(await f.run(unknown.config),{retry:1});
 await assertHeld(f,5,'calendar-local-paid-scope-unavailable');
 assert.equal(f.renderCount(),0);assert.deepEqual(f.storageCalls,[]);
});
