import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createPaymentOrder,readPaymentOrder,readInvitationCheckout,resumePaymentOrder,reconcilePaymentOrder,reconcilePendingPayments,verifyRazorpayCheckout} from '../workers/application/payments.mjs';

// Existing common writer only, disposable native D1, injected fictional
// provider responses and clock. No app router, real identity, actual provider
// requests, external storage or publication worker.
const paths=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const load=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const base=(await Promise.all(paths.map(p=>load('workers/application/migrations/'+p)))).flatMap(x=>x.replace(/^\s*--.*$/gm,'').split(';').map(v=>v.trim()).filter(Boolean));
const migration=(await load('workers/application/optional-migrations/razorpay-test/0001.sql')).split(/^-- @statement\s*$/m).slice(1).map(v=>v.trim()).filter(Boolean);
const T=1850000000000, SECRET='fictional_runtime_test_key', OFFER='test-runtime.30.INR.12345';
const input=n=>({invitationId:'inv-'+n,revisionId:'rev-'+n,ownerId:'fictional-owner-'+n,customerPhone:'9999999999',hostingOfferKey:OFFER});
const resume=(n,orderId)=>({...input(n),orderId});
const fail=(p,code)=>assert.rejects(p,x=>x?.code===code);
const collection=items=>({entity:'collection',count:items.length,items});
function gateway(){
 const orders=new Map(),payments=new Map(),calls=[];
 let next=0,lost=false,hold=null;
 const fetcher=async(url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.razorpay.com');assert.equal(options.redirect,'error');
  calls.push({method:options.method,path:u.pathname,query:u.search});
  if(u.pathname==='/v1/orders'&&options.method==='POST'){
   const body=JSON.parse(options.body);assert.deepEqual(Object.keys(body).sort(),['amount','currency','partial_payment','receipt']);
   assert.equal(body.amount,12345);assert.equal(body.currency,'INR');assert.equal(body.partial_payment,false);
   const order={entity:'order',id:'order_fixture'+(++next),receipt:body.receipt,amount:body.amount,currency:'INR',amount_paid:0,amount_due:body.amount,status:'created'};
   orders.set(order.id,order);
   if(lost){lost=false;throw Error('fictional lost acknowledgement');}
   if(hold){const release=hold;hold=null;await release.promise;}
   return Response.json(order);
  }
  if(u.pathname==='/v1/orders'&&options.method==='GET')return Response.json(collection([...orders.values()].filter(o=>o.receipt===u.searchParams.get('receipt'))));
  const parts=u.pathname.split('/');
  if(parts[2]==='orders'){
   const o=orders.get(parts[3]);if(!o)return Response.json({}, {status:404});
   if(parts[4]==='payments')return Response.json(collection([...payments.values()].filter(p=>p.order_id===o.id)));
   return Response.json(o);
  }
  if(parts[2]==='payments')return payments.has(parts[3])?Response.json(payments.get(parts[3])):Response.json({}, {status:404});
  throw Error('unexpected fixture request');
 };
 const capture=(providerOrderId,providerPaymentId)=>{
  const o=orders.get(providerOrderId);assert.ok(o);
  Object.assign(o,{amount_paid:o.amount,amount_due:0,status:'paid'});
  payments.set(providerPaymentId,{entity:'payment',id:providerPaymentId,order_id:o.id,amount:o.amount,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null});
 };
 return {fetcher,calls,orders,payments,capture,lostNext(){lost=true},holdNext(){let resolve;const promise=new Promise(r=>resolve=r);hold={promise};return resolve},postCount:()=>calls.filter(c=>c.method==='POST').length};
}
const callback=(providerOrderId,providerPaymentId,secret=SECRET)=>({razorpay_order_id:providerOrderId,razorpay_payment_id:providerPaymentId,razorpay_signature:createHmac('sha256',secret).update(providerOrderId+'|'+providerPaymentId).digest('hex')});
test('existing common payment runtime: Razorpay TEST ordinary local order, recovery and canonical atomic settlement',{timeout:180000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'fixture',modules:true,script:"export default {fetch(){return new Response('schema fixture only')}}",compatibilityDate:'2026-12-10',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','fixture'), g=gateway();
 const batch=sql=>DB.batch(sql.map(x=>DB.prepare(x)));
 const all=async(q,...a)=>(await DB.prepare(q).bind(...a).all()).results;
 const one=(q,...a)=>DB.prepare(q).bind(...a).first();
 const count=async(table,id=null)=> (await one('SELECT count(*) AS n FROM '+table+(id?' WHERE invitation_id=?':''),...(id?[id]:[]))).n;
 await batch(base);await batch(migration);
 await batch(Array.from({length:6},(_,i)=>{const n=i+1;return [
  "INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES ('inv-"+n+"','fictional-owner-"+n+"','public-"+n+"','naadu','{}',"+T+","+T+")",
  "INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES ('rev-"+n+"','inv-"+n+"',1,'{}',"+T+")"
 ];}).flat());
 let now=T;
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
  PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-runtime',days:30}),
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:OFFER,
  RAZORPAY_TEST_MERCHANT_REF:'fictional-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_Fictional123',RAZORPAY_TEST_KEY_SECRET:SECRET};
 const opts={now:()=>now,fetcher:g.fetcher};
 const verify=(n,o,cb,e=env)=>verifyRazorpayCheckout(e,{orderId:o.orderId,ownerId:input(n).ownerId,callback:cb},opts);
 // No provider selection from request or production; missing gate/offer and
 // wrong existing owner are denied before provider call or stored order.
 await fail(createPaymentOrder({...env,APP_ENV:'production'},input(1),opts),'RAZORPAY_TEST_UNAVAILABLE');
 await fail(createPaymentOrder(env,input(1),{now:()=>now}),'RAZORPAY_TEST_UNAVAILABLE');
 await fail(createPaymentOrder({...env,RAZORPAY_TEST_OFFER_KEY:'wrong'},input(1),opts),'hosting_offer_changed');
 await fail(createPaymentOrder(env,{...input(1),ownerId:'fictional-owner-2'},opts),'INVITATION_REVISION_NOT_FOUND');
 assert.equal(g.calls.length,0);assert.equal(await count('payment_orders'),0);
 const a=await createPaymentOrder(env,{...input(1),provider:'cashfree_sandbox',amountPaisa:1},opts);
 assert.equal(a.paymentProvider,'razorpay');assert.equal(a.paymentMode,'test');assert.equal(a.status,'active');assert.equal(a.amountPaisa,12345);assert.equal(a.entitled,false);assert.equal(a.paymentSessionId,null);
 assert.deepEqual(a.checkout,{provider:'razorpay',mode:'test',keyId:'rzp_test_Fictional123',providerOrderId:'order_fixture1',amountPaisa:12345,currency:'INR'});
 assert.equal(JSON.stringify(a).includes(SECRET),false);
 const saved=await one('SELECT * FROM payment_orders WHERE id=?',a.orderId);
 assert.equal(saved.provider_receipt,a.orderId);assert.equal(saved.payer_subject,input(1).ownerId);assert.equal(saved.merchant_ref,'fictional-merchant');assert.equal(saved.revision_id,input(1).revisionId);assert.equal(saved.hosting_days,30);
 assert.equal((await readPaymentOrder(env,{orderId:a.orderId,ownerId:input(1).ownerId})).checkout,undefined);
 assert.equal((await readInvitationCheckout(env,input(1))).checkout,undefined);
 await fail(readPaymentOrder(env,{orderId:a.orderId,ownerId:input(2).ownerId}),'PAYMENT_ORDER_NOT_FOUND');
 const repeat=await createPaymentOrder(env,input(1),opts);assert.equal(repeat.orderId,a.orderId);assert.equal(g.postCount(),1);
 // Current provider preference changes; explicit recovery stays on stored
 // original provider, never sends an existing Razorpay row to Cashfree.
 const cf={...env,PAYMENT_TEST_PROVIDER:'cashfree_sandbox',CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'fictional-cf',CASHFREE_CLIENT_SECRET:'fictional-cf-secret'};
 await fail(createPaymentOrder(cf,input(1),opts),'PAYMENT_ORDER_ALREADY_OPEN');
 const past=await resumePaymentOrder(cf,resume(1,a.orderId),opts);assert.equal(past.checkout.providerOrderId,a.checkout.providerOrderId);
 const beforeWrong=g.calls.length;
 await fail(resumePaymentOrder({...env,RAZORPAY_TEST_MERCHANT_REF:'other-merchant'},resume(1,a.orderId),opts),'RAZORPAY_TEST_UNAVAILABLE');
 assert.equal(g.calls.length,beforeWrong);
 const bad=callback(a.checkout.providerOrderId,'pay_fixture1','wrong-fictional-key');
 await fail(verify(1,a,bad),'RAZORPAY_CALLBACK_INVALID');assert.equal(g.calls.length,beforeWrong);
 const good=callback(a.checkout.providerOrderId,'pay_fixture1');
 // A signed browser callback alone is not a capture; no state effect yet.
 await fail(verify(1,a,good),'RAZORPAY_PAYMENT_UNCONFIRMED');
 assert.equal(await count('entitlements'),0);assert.equal(await count('publication_jobs'),0);
 assert.equal((await one('SELECT count(*) AS n FROM payment_captures')).n,0);
 assert.equal((await one("SELECT state FROM payment_orders WHERE id=?",a.orderId)).state,'paid_pending');
 g.capture(a.checkout.providerOrderId,'pay_fixture1');now+=1000;
 const settled=await verify(1,a,good);
 assert.equal(settled.entitled,true);assert.equal(settled.status,'paid');assert.equal(settled.checkout,undefined);
 const audit=await one('SELECT * FROM payment_captures WHERE order_id=?',a.orderId);
 assert.equal(audit.provider_payment_id,'razorpay:test:fictional-merchant:pay_fixture1');assert.equal(audit.external_payment_id,'pay_fixture1');
 assert.deepEqual(await one('SELECT * FROM entitlements WHERE invitation_id=?','inv-1'),{invitation_id:'inv-1',order_id:a.orderId,granted_at:now});
 const job=await one('SELECT * FROM publication_jobs WHERE invitation_id=?','inv-1');
 assert.equal(job.request_key,'purchase:'+a.orderId);assert.equal(job.revision_id,input(1).revisionId);assert.equal(job.expires_at,now+30*86400000);
 await fail(verify(1,a,good),'RAZORPAY_CALLBACK_INVALID');
 const rechecked=await reconcilePaymentOrder(env,{orderId:a.orderId,ownerId:input(1).ownerId},opts);assert.equal(rechecked.entitled,true);
 assert.equal(await count('entitlements'),1);assert.equal(await count('publication_jobs'),1);
 assert.equal((await one('SELECT count(*) AS n FROM payment_captures')).n,1);
 // Lost create acknowledgment: one durable order and receipt; no second
 // provider POST. Explicit recovery independently reads known order.
 g.lostNext();await fail(createPaymentOrder(env,input(2),opts),'RAZORPAY_ORDER_UNAVAILABLE');
 const lostRow=await one('SELECT * FROM payment_orders WHERE invitation_id=?','inv-2');assert.equal(lostRow.provider_order_id,null);
 const recovered=await resumePaymentOrder(env,resume(2,lostRow.id),opts);assert.equal(recovered.orderId,lostRow.id);assert.equal(recovered.checkout.providerOrderId,'order_fixture2');assert.equal(g.postCount(),2);
 now=lostRow.expires_at+1;
 const elapsed=await resumePaymentOrder(env,resume(2,lostRow.id),opts);assert.equal(elapsed.checkout,undefined);
 const elapsedNew=await createPaymentOrder(env,input(2),opts);assert.equal(elapsedNew.orderId,lostRow.id);assert.equal(elapsedNew.checkout,undefined);assert.equal(g.postCount(),2);
 // D1 native transaction abort at publication insertion preserves audit and
 // entitlement: this is a fictional existing batch writer, not publishing.
 const b=await createPaymentOrder(env,input(3),opts);g.capture(b.checkout.providerOrderId,'pay_fixture3');now+=1000;
 await DB.prepare("CREATE TRIGGER fixture_abort_job BEFORE INSERT ON publication_jobs WHEN NEW.invitation_id='inv-3' BEGIN SELECT RAISE(ABORT,'fixture abort'); END").run();
 await assert.rejects(verify(3,b,callback(b.checkout.providerOrderId,'pay_fixture3')));
 assert.equal(await count('entitlements','inv-3'),0);assert.equal(await count('publication_jobs','inv-3'),0);
 assert.equal((await one('SELECT count(*) AS n FROM payment_captures WHERE order_id=?',b.orderId)).n,0);
 assert.equal((await one('SELECT state FROM payment_orders WHERE id=?',b.orderId)).state,'active');
 await DB.prepare('DROP TRIGGER fixture_abort_job').run();
 const repaired=await verify(3,b,callback(b.checkout.providerOrderId,'pay_fixture3'));assert.equal(repaired.entitled,true);
 assert.equal(await count('entitlements','inv-3'),1);assert.equal(await count('publication_jobs','inv-3'),1);
 // Concurrent first requests reserve one canonical row and one POST.
 const release=g.holdNext(), firstPromise=createPaymentOrder(env,input(4),opts);
 let firstSeen=false;for(let i=0;i<100;i++){if(g.postCount()===4){firstSeen=true;break}await new Promise(r=>setTimeout(r,20));}
 assert.ok(firstSeen);
 const secondPromise=createPaymentOrder(env,input(4),opts);let second;
 try{second=await secondPromise}finally{release()}
 const firstOrder=await firstPromise;
 assert.equal(second.orderId,firstOrder.orderId);assert.equal(g.postCount(),4);assert.equal(await count('payment_orders','inv-4'),1);
 assert.equal(await count('entitlements','inv-4'),0);
 assert.deepEqual(await all('PRAGMA foreign_key_check'),[]);
});

test('scheduled local reconciliation selects only exact configured TEST merchant and recovers captured order',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'schedule-fixture',modules:true,script:"export default {fetch(){return new Response('schema fixture only')}}",compatibilityDate:'2026-12-10',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','schedule-fixture'),g=gateway();
 const batch=sql=>DB.batch(sql.map(x=>DB.prepare(x)));
 await batch(base);await batch(migration);
 await batch([
  "INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES ('inv-5','fictional-owner-5','public-5','naadu','{}',"+T+","+T+")",
  "INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES ('rev-5','inv-5',1,'{}',"+T+")"
 ]);
 let now=T;
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
  PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-runtime',days:30}),
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:OFFER,
  RAZORPAY_TEST_MERCHANT_REF:'fictional-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_Fictional123',RAZORPAY_TEST_KEY_SECRET:SECRET};
 const opts={now:()=>now,fetcher:g.fetcher,limit:1};
 const a=await createPaymentOrder(env,input(5),opts);
 g.capture(a.checkout.providerOrderId,'pay_fixture5');now+=31000;
 const before=g.calls.length;
 const wrong=await reconcilePendingPayments({...env,RAZORPAY_TEST_MERCHANT_REF:'other-merchant'},opts);
 assert.deepEqual(wrong,{checked:0,errors:0,configured:true});
 assert.equal(g.calls.length,before);
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM entitlements').first()).n,0);
 // Provider preference for new orders can change; existing persisted TEST
 // binding still selects its original merchant during scheduled recovery.
 const checked=await reconcilePendingPayments({...env,PAYMENT_TEST_PROVIDER:'cashfree_sandbox'},opts);
 assert.deepEqual(checked,{checked:1,errors:0,configured:true});
 assert.equal(g.postCount(),1);
 assert.equal((await readPaymentOrder(env,{orderId:a.orderId,ownerId:input(5).ownerId})).entitled,true);
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM payment_captures').first()).n,1);
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM publication_jobs').first()).n,1);
 assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
});

test('new offer never reuses changed quote; callback mismatch and unresolved attempt remain generic without handoff',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'peer-fixture',modules:true,script:"export default {fetch(){return new Response('schema fixture only')}}",compatibilityDate:'2026-12-10',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','peer-fixture'),g=gateway();
 const batch=sql=>DB.batch(sql.map(x=>DB.prepare(x)));
 await batch(base);await batch(migration);
 await batch(Array.from({length:3},(_,i)=>{const n=i+1;return [
  "INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES ('inv-"+n+"','fictional-owner-"+n+"','public-"+n+"','naadu','{}',"+T+","+T+")",
  "INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES ('rev-"+n+"','inv-"+n+"',1,'{}',"+T+")"
 ];}).flat());
 let now=T;
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
  PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-runtime',days:30}),
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:OFFER,
  RAZORPAY_TEST_MERCHANT_REF:'fictional-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_Fictional123',RAZORPAY_TEST_KEY_SECRET:SECRET};
 const opts={now:()=>now,fetcher:g.fetcher};
 const changedOffer='test-runtime-v2.60.INR.23456';
 const newer={...env,PAYMENT_PRICE_PAISA:'23456',TEST_HOSTING_OFFER:JSON.stringify({version:'test-runtime-v2',days:60}),RAZORPAY_TEST_OFFER_KEY:changedOffer};
 const result=async p=>{try {const v=await p;return {code:'ok',handoff:Boolean(v.checkout)}} catch(e){return {code:e.code,handoff:false}}};
 const a=await createPaymentOrder(env,input(1),opts);
 const beforeOffer=g.calls.length, changed=await result(createPaymentOrder(newer,{...input(1),hostingOfferKey:changedOffer},opts));
 const changedCalls=g.calls.length-beforeOffer;
 const original=await resumePaymentOrder(newer,resume(1,a.orderId),opts);
 assert.equal(original.orderId,a.orderId);assert.equal(original.amountPaisa,12345);assert.equal(original.checkout.providerOrderId,a.checkout.providerOrderId);
 // Deterministic losing INSERT: pause only this fictional alternate caller
 // just before actual D1 INSERT RETURNING; the ordinary original offer wins.
 let started,release;const entered=new Promise(r=>started=r),resumeInsert=new Promise(r=>release=r);
 const wrapped={prepare(sql){const statement=DB.prepare(sql);if(!sql.includes('INSERT INTO payment_orders')||!sql.includes('RETURNING *'))return statement;
  return {bind(...args){const bound=statement.bind(...args);return {async first(){started();await resumeInsert;return bound.first()}}}};
 },batch:DB.batch.bind(DB)};
 const loser=result(createPaymentOrder({...newer,DB:wrapped},{...input(3),hostingOfferKey:changedOffer},opts));
 await entered;
 let winner;try{winner=await createPaymentOrder(env,input(3),opts)}finally{release()}
 const atWinner=g.calls.length, lost=await loser, lostCalls=g.calls.length-atWinner;
 assert.equal(winner.amountPaisa,12345);assert.equal(g.postCount(),2);
 // Two deliberately fictional owners with separate canonical orders.
 const b=await createPaymentOrder(env,input(2),opts);
 g.capture(a.checkout.providerOrderId,'pay_peer1');now+=1000;
 await verifyRazorpayCheckout(env,{orderId:a.orderId,ownerId:input(1).ownerId,callback:callback(a.checkout.providerOrderId,'pay_peer1')},opts);
 const beforeCallback=g.calls.length;
 const verify=(n,o,cb)=>result(verifyRazorpayCheckout(env,{orderId:o.orderId,ownerId:input(n).ownerId,callback:cb},opts));
 const otherPrior=await verify(2,b,callback(b.checkout.providerOrderId,'pay_peer1','fictional_wrong_key'));
 const otherUnknown=await verify(2,b,callback(b.checkout.providerOrderId,'pay_unknown','fictional_wrong_key'));
 const ownPriorBad=await verify(1,a,callback(a.checkout.providerOrderId,'pay_peer1','fictional_wrong_key'));
 const ownReplay=await verify(1,a,callback(a.checkout.providerOrderId,'pay_peer1'));
 assert.equal(g.calls.length,beforeCallback);
 assert.equal((await readPaymentOrder(env,{orderId:a.orderId,ownerId:input(1).ownerId})).entitled,true);
 // A nonpaid attempted order with unresolved authorized attempt cannot
 // expose another checkout or replace the original order.
 const outstandingOrder=g.orders.get(b.checkout.providerOrderId);outstandingOrder.status='attempted';
 g.payments.set('pay_unresolved',{entity:'payment',id:'pay_unresolved',order_id:outstandingOrder.id,amount:outstandingOrder.amount,currency:'INR',status:'authorized',captured:false,amount_refunded:0,refund_status:null});
 const unresolved=await result(resumePaymentOrder(env,resume(2,b.orderId),opts));
 const remaining=await DB.prepare("SELECT state FROM payment_orders WHERE id=?").bind(b.orderId).first();
 assert.equal(g.postCount(),3);
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM entitlements').first()).n,1);
 const expectedInvalid={code:'RAZORPAY_CALLBACK_INVALID',handoff:false};
 const observed={changed,changedCalls,lost,lostCalls,otherPrior,otherUnknown,ownPriorBad,ownReplay,unresolved,unresolvedState:remaining.state};
 console.log('Ordinary fictional peer regression:',JSON.stringify(observed));
 assert.deepEqual(observed,{
  changed:{code:'hosting_offer_changed',handoff:false},changedCalls:0,
  lost:{code:'hosting_offer_changed',handoff:false},lostCalls:0,
  otherPrior:expectedInvalid,otherUnknown:expectedInvalid,ownPriorBad:expectedInvalid,ownReplay:expectedInvalid,
  unresolved:{code:'RAZORPAY_PAYMENT_UNCONFIRMED',handoff:false},unresolvedState:'paid_pending'
 });
});
