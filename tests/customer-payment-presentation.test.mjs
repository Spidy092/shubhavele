import test from 'node:test';
import assert from 'node:assert/strict';
import {customerPaymentPresentation as project} from '../public/app/customer-payment-presentation.js';
const id='00000000-0000-4000-8000-000000000001',orderId='shv_'+'a'.repeat(32),other='shv_'+'b'.repeat(32),scope={invitationId:id,orderId};
const base={orderId,invitationId:id,revisionId:'fictional-revision',status:'paid',amountPaisa:10000,currency:'INR',
 expiresAt:Date.parse('2030-01-01'),paymentSessionId:null,entitled:true,entitlementOrderId:orderId,duplicateCapture:false};
const current=p=>project({...base,...p},scope);
test('current paid order with matching entitlement preserves ordinary confirmation',()=>{
 assert.deepEqual(project(base,scope),{kind:'confirmed',heading:'Payment confirmed',message:'Payment confirmed. You do not need to pay again.'});
});
test('actual other-order entitlement never means this unconfirmed order was captured',()=>{
 for(const status of ['creating','active','paid_pending','expired','superseded']){
  const order={...base,status,entitlementOrderId:other};
  // Existing presentation branches on entitled and generically says confirmed.
  const oldWouldConfirm=order.entitled===true||order.status==='paid';
  assert.equal(oldWouldConfirm,true);
  const view=project(order,scope);
  assert.equal(view.kind,'other-order-entitlement');assert.equal(view.heading,'Invitation already paid');
  assert.match(view.message,/This order’s payment is not confirmed/);
  assert.doesNotMatch(view.message,/Payment confirmed|Refunded|eligible to publish/);
 }
});
test('actual independently recorded duplicate capture explicitly identifies separate entitlement, no refund claim',()=>{
 const view=current({entitlementOrderId:other,duplicateCapture:true});
 assert.equal(view.kind,'additional-payment');assert.equal(view.heading,'Additional payment recorded');
 assert.match(view.message,/A payment is recorded for this order/);
 assert.match(view.message,/A different order provides/);
 assert.match(view.message,/refund status is not confirmed here/);
 assert.doesNotMatch(view.message,/Refunded|guarantee|second entitlement|₹|Razorpay|Cashfree/);
});
test('recorded paid status but unconfirmed entitlement does not promise hosting',()=>{
 assert.deepEqual(current({entitled:false,entitlementOrderId:null}),{kind:'payment-without-entitlement',heading:'Payment recorded',message:'Payment is recorded for this order, but the invitation’s entitlement is not confirmed. Keep this order reference.'});
});
test('ordinary unpaid states retain existing targeted pending and resume copy via null override',()=>{
 for(const status of ['creating','active','paid_pending','expired','superseded'])assert.deepEqual(current({status,entitled:false,entitlementOrderId:null}),{kind:'unconfirmed',heading:'Payment not confirmed',message:null});
});
test('inconsistent duplicate/scope/status/entitlement fields fail unavailable rather than infer confirmation',()=>{
 const expected={kind:'unavailable',heading:'Payment status unavailable',message:'Payment status is unavailable. Check this order before paying.'};
 for(const patch of [{orderId:other},{invitationId:'foreign'},{status:'verified_paid'},{entitled:null},{entitlementOrderId:null},{entitlementOrderId:other},{duplicateCapture:true},{status:'active'},{status:'paid_pending',entitlementOrderId:other,duplicateCapture:true},{entitled:false},{entitled:false,entitlementOrderId:other},{duplicateCapture:undefined}]){
  assert.deepEqual(current(patch),expected);
 }
 for(const wrong of [{...scope,orderId:other},{...scope,invitationId:'another'},{invitationId:id},{orderId}])assert.deepEqual(project(base,wrong),expected);
 assert.deepEqual(project(null,scope),expected);
});
test('same interpretation for explicit TEST provider metadata and legacy, no provider or refund inference',()=>{
 const shape={...base,entitlementOrderId:other,duplicateCapture:true};
 assert.deepEqual(project({...shape,paymentProvider:'razorpay',paymentMode:'test',refund:'confirmed',hostingMonths:12},scope),project(shape,scope));
});
