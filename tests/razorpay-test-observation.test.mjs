import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverRazorpayTestOrder,observeRazorpayTestOrder} from '../workers/application/providers/razorpay-test-observation.mjs';

// Fictional inputs only. Trusted provenance and complete transport would be
// independently established in the future runtime, not by these strings.
const p={provider:'razorpay',mode:'test',merchantRef:'fictional-merchant',receipt:'fixture_receipt_01',amountPaisa:12345,currency:'INR',providerOrderId:'order_fixture01'};
const ctx={provider:p.provider,mode:p.mode,merchantRef:p.merchantRef,complete:true};
const unknown={...p,providerOrderId:null};
const order=(changes={})=>({entity:'order',id:p.providerOrderId,receipt:p.receipt,amount:p.amountPaisa,currency:'INR',amount_paid:p.amountPaisa,amount_due:0,status:'paid',...changes});
const payment=(changes={})=>({entity:'payment',id:'pay_fixture01',order_id:p.providerOrderId,amount:p.amountPaisa,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null,...changes});
const list=(...items)=>({entity:'collection',count:items.length,items});
const read=(o=order(),payments=list(payment()),context=ctx)=>({...context,order:o,payments});
const recover=(...rows)=>({...ctx,orders:list(...rows)});
const invalid={kind:'unavailable'},review={kind:'review_required'},pending={kind:'pending'};
const candidate={kind:'capture_candidate',providerOrderId:p.providerOrderId,providerPaymentId:'pay_fixture01'};
const failed=payment({id:'pay_failed01',status:'failed',captured:false});
const authorized=payment({id:'pay_authorized01',status:'authorized',captured:false});

test('known full matching TEST observation returns only the candidate IDs; inputs unchanged and exact replay stable',()=>{
 const observation=read({...order(),notes:{fictionalPrivate:'do not project'}},list(failed,{...payment(),contact:'fictional-do-not-project'}));
 const before=JSON.stringify({p,observation});
 assert.deepEqual(observeRazorpayTestOrder(p,observation),candidate);
 assert.deepEqual(observeRazorpayTestOrder(p,observation),candidate);
 assert.equal(JSON.stringify({p,observation}),before);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(payment(),payment()))),candidate);
});
test('existing direct sandbox quote bounds remain inclusive; no implicit zero or new product price',()=>{
 for(const value of [100,100000000]){
  const pin={...p,amountPaisa:value};
  const observation=read(order({amount:value,amount_paid:value}),list(payment({amount:value})));
  assert.deepEqual(observeRazorpayTestOrder(pin,observation),candidate);
 }
});
test('provider, TEST mode, merchant, malformed pin and incomplete collection fail closed',()=>{
 for(const pin of [{...p,provider:'cashfree'},{...p,mode:'live'},{...p,merchantRef:''},{...p,providerOrderId:null},
  {...p,amountPaisa:0},{...p,amountPaisa:99},{...p,amountPaisa:1.5},{...p,amountPaisa:100000001},{...p,amountPaisa:Number.MAX_SAFE_INTEGER+1},
  {...p,currency:'USD'},{...p,receipt:'x'.repeat(41)},{...p,receipt:'invoice?1'},{...p,extra:1}])
  assert.deepEqual(observeRazorpayTestOrder(pin,read()),invalid);
 for(const changed of [{...ctx,provider:'cashfree'},{...ctx,mode:'live'},{...ctx,merchantRef:'other-merchant'},{...ctx,complete:false},{...ctx,complete:undefined},{...ctx,extra:true}])
  assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(payment()),changed)),invalid);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),{...list(payment()),count:2})),invalid);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(...Array(101).fill(payment())))),invalid);
});
test('immutable order and fetched payment response mismatches deny',()=>{
 for(const o of [order({id:'order_other'}),order({receipt:'another_receipt'}),order({amount:12346}),order({currency:'USD'}),
  order({amount_paid:12344,amount_due:0}),order({amount_due:1}),order({status:'unknown'}),order({entity:'payment'})])
  assert.deepEqual(observeRazorpayTestOrder(p,read(o)),invalid);
 for(const pay of [payment({id:'not-a-payment'}),payment({order_id:'order_other'}),payment({amount:12344}),payment({currency:'USD'}),
  payment({status:'unknown'}),payment({captured:'true'}),payment({captured:false}),payment({amount_refunded:null}),payment({entity:'order'})])
  assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(pay))),invalid);
});
test('paid alone, pending or late authorized, partial capture and refund never yield a capture candidate',()=>{
 const open=order({status:'attempted',amount_paid:0,amount_due:p.amountPaisa});
 assert.deepEqual(observeRazorpayTestOrder(p,read(open,list(failed,authorized))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order({status:'created',amount_paid:0,amount_due:p.amountPaisa}),list())),pending);
 assert.deepEqual(observeRazorpayTestOrder(p,read(open,list(payment()))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list())),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(authorized))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(failed))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order({status:'paid',amount_paid:1,amount_due:p.amountPaisa-1}),list(payment()))),review);
 for(const pay of [payment({amount_refunded:1,refund_status:'partial'}),
  payment({status:'refunded',amount_refunded:p.amountPaisa,refund_status:'full'}),
  payment({refund_status:'partial'})])
  assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(pay))),review);
});
test('more than one distinct capture or outstanding attempt needs review; conflicting duplicate IDs are unavailable',()=>{
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(payment(),payment({id:'pay_fixture02'})))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(payment(),authorized))),review);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(payment(),payment({status:'failed',captured:false})))),invalid);
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(authorized,payment({id:authorized.id})))),invalid);
});
test('lost acknowledgement recovery requires one exact receipt match in a complete same-merchant TEST observation',()=>{
 const exact=order({status:'created',amount_paid:0,amount_due:p.amountPaisa});
 const contains=order({id:'order_other',receipt:p.receipt+'_suffix'});
 const response=recover(contains,exact);
 const before=JSON.stringify(response);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,response),{kind:'order_candidate',providerOrderId:p.providerOrderId});
 assert.equal(JSON.stringify(response),before);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(contains)),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(exact,exact)),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(exact,order({id:'order_other'}))),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(order({amount:1}))),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(order({currency:'USD'}))),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,{...response,merchantRef:'other'}),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,{...response,mode:'live'}),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,{...response,complete:false}),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(p,response),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,{...response,orders:{...response.orders,count:3}}),invalid);
});

test('lost acknowledgement recovery rejects repeated provider ID anywhere, even one exact and one nonmatching receipt',()=>{
 const exact=order({status:'created',amount_paid:0,amount_due:p.amountPaisa});
 const sameIdDifferentReceipt={...exact,receipt:p.receipt+'_suffix'};
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(exact,sameIdDifferentReceipt)),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(sameIdDifferentReceipt,exact)),invalid);
 const unrelated=order({id:'order_other',receipt:'unrelated'});
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(exact,unrelated,{...unrelated,receipt:'different'})),invalid);
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(exact,unrelated,unrelated)),invalid);
});
test('lost acknowledgement recovery rejects paid/due contradiction and partial nonpaid state, but coherent paid identity remains a candidate only',()=>{
 const cases=[order({amount_paid:1,amount_due:p.amountPaisa-1}),order({amount_paid:0,amount_due:p.amountPaisa}),
  order({status:'attempted'}),order({status:'created',amount_paid:0,amount_due:p.amountPaisa}),
  order({status:'attempted',amount_paid:1,amount_due:p.amountPaisa-1})];
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(cases[3])),{kind:'order_candidate',providerOrderId:p.providerOrderId});
 assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(order())),{kind:'order_candidate',providerOrderId:p.providerOrderId});
 for(const row of [cases[0],cases[1],cases[2],cases[4]])assert.deepEqual(recoverRazorpayTestOrder(unknown,recover(row)),invalid);
});

test('existing-order pending is only a coherent never-attempted order; unresolved or possibly late-authorizing attempts hold',()=>{
 const neverAttempted=order({status:'created',amount_paid:0,amount_due:p.amountPaisa});
 const attempted={...neverAttempted,status:'attempted'};
 const createdPayment=payment({id:'pay_created01',status:'created',captured:false});
 assert.deepEqual(observeRazorpayTestOrder(p,read(neverAttempted,list())),pending);
 for(const [o,items] of [[attempted,list(authorized)],[attempted,list(createdPayment)],[attempted,list(failed)],
  [attempted,list(failed,authorized)],[attempted,list()],[neverAttempted,list(authorized)],
  [neverAttempted,list(createdPayment)],[neverAttempted,list(failed)]])
  assert.deepEqual(observeRazorpayTestOrder(p,read(o,items)),review);
 // A previous failed attempt cannot authorize another checkout, but the
 // independently confirmed unique full capture remains its own candidate.
 assert.deepEqual(observeRazorpayTestOrder(p,read(order(),list(failed,payment()))),candidate);
});
