// Presentation only: caller supplies the exact current owner-scoped order and
// invitation identities from its existing verified selection/readback fence.
// This never decides checkout, entitlement, publication, refund or provider action.
const orderIdPattern=/^shv_[a-f0-9]{32}$/;
const states=new Set(['creating','active','paid_pending','paid','expired','superseded']);
const validOrderId=value=>typeof value==='string'&&orderIdPattern.test(value);
const result=(kind,heading,message)=>Object.freeze({kind,heading,message});
const unavailable=()=>result('unavailable','Payment status unavailable','Payment status is unavailable. Check this order before paying.');
export function customerPaymentPresentation(order,{invitationId,orderId}={}){
 if(typeof invitationId!=='string'||!invitationId||!validOrderId(orderId)||
    !order||typeof order!=='object'||Array.isArray(order)||
    order.invitationId!==invitationId||order.orderId!==orderId||!states.has(order.status)||
    typeof order.entitled!=='boolean'||typeof order.duplicateCapture!=='boolean')return unavailable();
 const related=order.entitlementOrderId;
 if(order.entitled?!validOrderId(related):related!==null)return unavailable();
 const other=order.entitled&&related!==order.orderId;
 // Match the actual orderResult derivation, not a browser alias or guess.
 if(order.duplicateCapture!==(order.status==='paid'&&other))return unavailable();
 if(order.status!=='paid'&&order.entitled&&!other)return unavailable();
 if(order.duplicateCapture)return result('additional-payment','Additional payment recorded',
  'A payment is recorded for this order. A different order provides this invitation’s hosting entitlement. Keep this order reference; refund status is not confirmed here.');
 if(other)return result('other-order-entitlement','Invitation already paid',
  'This invitation is already paid through another order. This order’s payment is not confirmed. Keep this order reference if you expected a payment.');
 if(order.status==='paid'){
  if(!order.entitled)return result('payment-without-entitlement','Payment recorded',
   'Payment is recorded for this order, but the invitation’s entitlement is not confirmed. Keep this order reference.');
  return result('confirmed','Payment confirmed','Payment confirmed. You do not need to pay again.');
 }
 // Preserve the existing specific pending, resume and ended-order messages.
 // Null message asks the mounted caller to keep its existing scoped unpaid copy.
 return result('unconfirmed','Payment not confirmed',null);
}
