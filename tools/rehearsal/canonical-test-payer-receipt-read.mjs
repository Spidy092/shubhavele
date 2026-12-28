// Isolated review-only canonical TEST payer receipt facts. No HTTP route,
// payment/provider operation, custody action, fiscal invoice or authorization.
// Uses the existing synthetic authoritative billing-session contract only;
// a real session/identity bridge is not supplied or inferred here.
const FIXTURE_DB=0x53565043; // SVPC, set only by disposable test setup.
const fixtureId=v=>typeof v==='string'&&v.length<=96&&/^fixture-[a-z0-9][a-z0-9-]*$/.test(v)&&!/\s/.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>=0;
const amount=v=>Number.isSafeInteger(v)&&v>=100;
const keys=['kind','payer','permission','active','validUntil'];
const ownData=(o,k)=>Object.hasOwn(Object.getOwnPropertyDescriptor(o,k)??{},'value');
const unavailable=()=>({status:'unavailable'});
function viewerOK(v,now){
 return stamp(now)&&v&&typeof v==='object'&&!Array.isArray(v)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>ownData(v,k))&&
  v.kind==='synthetic-authoritative-billing-session'&&fixtureId(v.payer)&&
  v.permission==='own-receipts:read'&&v.active===true&&stamp(v.validUntil)&&v.validUntil>now;
}
// The canonical optional Razorpay TEST schema already has an immutable
// payer_subject. No invitation owner join (nor historical owner backfill).
// The current checkout/order/entitlement routes intentionally remain unchanged.
const SQL=`SELECT o.id AS purchase,o.amount_paisa,o.currency,o.created_at,o.paid_at,
 c.amount_paisa AS capture_amount,c.currency AS capture_currency,c.verified_at,
 CASE WHEN c.order_id=o.id AND c.provider=o.provider AND c.provider_mode=o.provider_mode
  AND c.merchant_ref=o.merchant_ref AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency
  AND c.external_payment_id IS NOT NULL
  AND c.provider_payment_id='razorpay:test:'||o.merchant_ref||':'||c.external_payment_id
 THEN 1 ELSE 0 END AS capture_bound
 FROM payment_orders o JOIN payment_captures c ON c.order_id=o.id
 WHERE o.id=? AND o.payer_subject=? AND o.provider='razorpay' AND o.provider_mode='test'
 AND o.state='paid' AND o.paid_at IS NOT NULL AND o.merchant_ref IS NOT NULL
 AND o.provider_receipt IS NOT NULL AND o.provider_order_id IS NOT NULL
 ORDER BY c.verified_at,c.provider_payment_id LIMIT 101`;
export function readCanonicalTestPayerReceiptFacts(db,viewer,purchase,now){
 try{
  if(!viewerOK(viewer,now)||!fixtureId(purchase)||
   db?.prepare('PRAGMA application_id').get().application_id!==FIXTURE_DB)return unavailable();
  const rows=db.prepare(SQL).all(purchase,viewer.payer);
  if(!rows.length||rows.length>100)return unavailable(); // never imply truncated capture history is complete
  const first=rows[0],{amount_paisa,currency,created_at,paid_at}=first;
  if(first.purchase!==purchase||!amount(amount_paisa)||currency!=='INR'||!stamp(created_at)||!stamp(paid_at)||
   paid_at<created_at||paid_at>now)return unavailable();
  if(rows.some(r=>r.purchase!==purchase||r.amount_paisa!==amount_paisa||r.currency!==currency||r.created_at!==created_at||r.paid_at!==paid_at||
    r.capture_bound!==1||r.capture_amount!==amount_paisa||r.capture_currency!==currency||
    !stamp(r.verified_at)||r.verified_at<created_at||r.verified_at>now))return unavailable();
  // Complete stored confirmed TEST capture facts, not invoice, refund,
  // settlement, entitlement, paid-site rights, or real provider verification.
  // Equal-value distinct capture rows stay distinct; no aggregate charge claim.
  return {status:'available',facts:{kind:'synthetic-recorded-receipt-facts',purchase,amountPaisa:amount_paisa,currency,
   recordedPaidAt:paid_at,captures:rows.map(r=>({amountPaisa:r.capture_amount,currency:r.capture_currency,verifiedAt:r.verified_at}))}};
 }catch{return unavailable();}
}
