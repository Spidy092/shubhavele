// Pure, unmounted TEST response-correlation prerequisite, not a gateway.
// The caller must independently establish the configured merchant/test mode,
// trustworthy complete provider observations, and immutable local order pin.
// Matching strings here are NOT authentication, signature or capture proof;
// never pass browser/webhook fields as the trusted provider observation.
const provider='razorpay',mode='test';
const opaque=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const receipt=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(value);
const orderId=value=>opaque(value)&&/^order_[A-Za-z0-9]+$/.test(value);
const paymentId=value=>opaque(value)&&/^pay_[A-Za-z0-9]+$/.test(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
// Existing direct sandbox quote bounds, not a new price or a provider limit.
const amount=value=>integer(value)&&value>=100&&value<=100000000;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const unavailable=()=>({kind:'unavailable'});
const review=()=>({kind:'review_required'});

function validPin(pin){
 return exact(pin,['provider','mode','merchantRef','receipt','amountPaisa','currency','providerOrderId'])&&
  pin.provider===provider&&pin.mode===mode&&opaque(pin.merchantRef)&&receipt(pin.receipt)&&
  amount(pin.amountPaisa)&&pin.currency==='INR'&&(pin.providerOrderId===null||orderId(pin.providerOrderId));
}
function validObservation(pin,observation,keys){
 return exact(observation,['provider','mode','merchantRef','complete',...keys])&&
  observation.provider===provider&&observation.mode===mode&&observation.merchantRef===pin.merchantRef&&
  observation.complete===true;
}
function collection(value){
 // This bounded shape is not a pagination proof. A trusted caller must
 // establish completion; a truncated or unavailable read cannot be reused.
 return object(value)&&value.entity==='collection'&&Array.isArray(value.items)&&
  integer(value.count)&&value.count===value.items.length&&value.count<=100;
}
function validOrder(row,pin,knownId=null){
 return object(row)&&row.entity==='order'&&orderId(row.id)&&
  (knownId===null||row.id===knownId)&&row.receipt===pin.receipt&&
  row.amount===pin.amountPaisa&&row.currency===pin.currency&&
  integer(row.amount_paid)&&integer(row.amount_due)&&row.amount_paid<=pin.amountPaisa&&
  row.amount_due===pin.amountPaisa-row.amount_paid&&
  ['created','attempted','paid'].includes(row.status);
}

// Recovery of a lost create acknowledgement, never a new order or attach.
// The trusted caller has obtained the complete receipt-filtered collection
// in the *same* merchant/test scope. A contains-filter is not an exact match.
export function recoverRazorpayTestOrder(pin,observation){
 if(!validPin(pin)||pin.providerOrderId!==null||
    !validObservation(pin,observation,['orders'])||!collection(observation.orders))return unavailable();
 const rows=observation.orders.items;
 if(rows.some(row=>!object(row)||row.entity!=='order'||!orderId(row.id)||typeof row.receipt!=='string'))return unavailable();
 // Reject a repeated provider order ID anywhere, even if just one row
 // matches the exact receipt. A unique complete observation is required.
 if(new Set(rows.map(row=>row.id)).size!==rows.length)return unavailable();
 const found=rows.filter(row=>row.receipt===pin.receipt);
 if(found.length!==1||!validOrder(found[0],pin))return unavailable();
 const row=found[0];
 // This direct full-payment contract cannot recover contradictory paid/due
 // facts or a partial amount. A coherent paid identity remains only an ID.
 if(row.status==='paid'?(row.amount_paid!==pin.amountPaisa||row.amount_due!==0):row.amount_paid!==0)return unavailable();
 return {kind:'order_candidate',providerOrderId:row.id};
}

function paymentObservation(row,pin){
 if(!object(row)||row.entity!=='payment'||!paymentId(row.id)||row.order_id!==pin.providerOrderId||
   row.amount!==pin.amountPaisa||row.currency!==pin.currency||
   !['created','authorized','captured','refunded','failed'].includes(row.status)||
   typeof row.captured!=='boolean'||!integer(row.amount_refunded)||row.amount_refunded>pin.amountPaisa||
   ![null,'partial','full'].includes(row.refund_status))return null;
 return {id:row.id,status:row.status,captured:row.captured,amountRefunded:row.amount_refunded,refundStatus:row.refund_status};
}

// Correlate the exact known provider order and independently fetched payment
// collection. Return only a candidate fact for an authorized future ledger;
// never mutate, fulfill, grant entitlement, create/refund/capture or retry.
export function observeRazorpayTestOrder(pin,observation){
 if(!validPin(pin)||pin.providerOrderId===null||
    !validObservation(pin,observation,['order','payments'])||
    !validOrder(observation.order,pin,pin.providerOrderId)||!collection(observation.payments))return unavailable();
 const rows=new Map();
 for(const raw of observation.payments.items){
  const item=paymentObservation(raw,pin);
  if(!item)return unavailable();
  const previous=rows.get(item.id);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(item))return unavailable();
  rows.set(item.id,item);
 }
 const payments=[...rows.values()],order=observation.order;
 // A paid order can remain paid after a refund; neither it nor an
 // authorized/failed webhook is evidence of a full retained capture.
 if(payments.some(p=>p.amountRefunded!==0||p.refundStatus!==null||p.status==='refunded'))return review();
 if(payments.some(p=>p.captured!==(p.status==='captured')))return unavailable();
 const captures=payments.filter(p=>p.status==='captured');
 const outstanding=payments.some(p=>p.status==='created'||p.status==='authorized');
 if(order.status!=='paid'){
  // A failed attempt can later be authorized. No terminal evidence lives
  // here. Only a coherent never-attempted order with no observed payments
  // may remain pending for a separately authorized handoff.
  return order.status==='created'&&order.amount_paid===0&&payments.length===0
   ?{kind:'pending'}:review();
 }
 if(order.amount_paid!==pin.amountPaisa||order.amount_due!==0||captures.length!==1||outstanding)return review();
 return {kind:'capture_candidate',providerOrderId:pin.providerOrderId,providerPaymentId:captures[0].id};
}
