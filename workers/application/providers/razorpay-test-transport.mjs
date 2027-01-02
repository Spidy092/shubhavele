// Unmounted Razorpay TEST server transport. Never instantiate from a browser,
// callback, or arbitrary settings. The controller must independently establish
// the authorized isolated TEST merchant binding and immutable server order pin.
import {recoverRazorpayTestOrder,observeRazorpayTestOrder} from './razorpay-test-observation.mjs';
const provider='razorpay',mode='test',base='https://api.razorpay.com/v1/';
const maxBody=256*1024,deadlineMs=10000;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const opaque=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const receipt=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x);
const orderId=x=>opaque(x)&&/^order_[A-Za-z0-9]+$/.test(x);
const paymentId=x=>opaque(x)&&/^pay_[A-Za-z0-9]+$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const amount=x=>integer(x)&&x>=100&&x<=100000000; // existing local quote bounds
const unavailable=()=>({kind:'unavailable'});
const safeError=()=>Error('Razorpay TEST observation unavailable');
function discard(body){try{void body?.cancel().catch(()=>{})}catch{}}
async function boundedJson(response,signal){
 if(!(response instanceof Response)||!response.ok||response.redirected||signal.aborted||
   !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
  discard(response?.body);throw safeError();
 }
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBody)){
  discard(response.body);throw safeError();
 }
 if(!response.body)throw safeError();
 const reader=response.body.getReader(),chunks=[];let size=0,done=false;
 const abortRead=()=>{try{void reader.cancel().catch(()=>{})}catch{}};
 signal.addEventListener('abort',abortRead,{once:true});
 if(signal.aborted)abortRead();
 try{
  for(;;){
   const part=await reader.read();
   if(signal.aborted)throw safeError();
   if(part.done){done=true;break;}
   if(!(part.value instanceof Uint8Array)||part.value.byteLength>maxBody-size)throw safeError();
   size+=part.value.byteLength;chunks.push(part.value);
  }
  const bytes=new Uint8Array(size);let at=0;
  for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }finally{
  signal.removeEventListener('abort',abortRead);
  if(!done)abortRead();
  try{reader.releaseLock()}catch{}
 }
}
function normalizeOrder(row){
 if(!object(row)||row.entity!=='order'||!orderId(row.id)||!receipt(row.receipt)||
   !amount(row.amount)||row.currency!=='INR'||!integer(row.amount_paid)||!integer(row.amount_due)||
   row.amount_paid>row.amount||row.amount_due!==row.amount-row.amount_paid||
   !['created','attempted','paid'].includes(row.status))return null;
 return {entity:'order',id:row.id,receipt:row.receipt,amount:row.amount,currency:row.currency,
  amount_paid:row.amount_paid,amount_due:row.amount_due,status:row.status};
}
function normalizePayment(row){
 if(!object(row)||row.entity!=='payment'||!paymentId(row.id)||!orderId(row.order_id)||
   !amount(row.amount)||row.currency!=='INR'||!['created','authorized','captured','refunded','failed'].includes(row.status)||
   typeof row.captured!=='boolean'||!integer(row.amount_refunded)||row.amount_refunded>row.amount||
   ![null,'partial','full'].includes(row.refund_status))return null;
 return {entity:'payment',id:row.id,order_id:row.order_id,amount:row.amount,currency:row.currency,
  status:row.status,captured:row.captured,amount_refunded:row.amount_refunded,refund_status:row.refund_status};
}
function normalizeCollection(row,project){
 // The documented Orders listing is paged. Hold at the full page boundary,
 // rather than guessing completeness or doing unbounded cross-merchant reads.
 if(!object(row)||row.entity!=='collection'||!Array.isArray(row.items)||
   !integer(row.count)||row.count!==row.items.length||row.count>=100)return null;
 const items=row.items.map(project);return items.every(Boolean)?{entity:'collection',count:items.length,items}:null;
}
const matchOrder=(row,pin)=>row&&row.id===pin.providerOrderId&&row.receipt===pin.receipt&&row.amount===pin.amountPaisa&&row.currency===pin.currency;
const matchPayment=(row,pin,id)=>row&&row.id===id&&row.order_id===pin.providerOrderId&&row.amount===pin.amountPaisa&&row.currency===pin.currency;

// No global fetch fallback. Passing a correctly shaped key ID is not proof
// of TEST access: the owner/config adapter must supply this exact isolated
// credential set, and the trusted server caller must authorize every action.
export function createRazorpayTestTransport(config,fetchImpl){
 if(!exact(config,['enabled','provider','mode','merchantRef','keyId','keySecret'])||
   config.enabled!==true||config.provider!==provider||config.mode!==mode||!opaque(config.merchantRef)||
   typeof config.keyId!=='string'||config.keyId.length>128||!/^rzp_test_[A-Za-z0-9]+$/.test(config.keyId)||
   typeof config.keySecret!=='string'||!/^[A-Za-z0-9_-]{1,256}$/.test(config.keySecret)||
   typeof fetchImpl!=='function')return null;
 const merchantRef=config.merchantRef,authorization='Basic '+btoa(config.keyId+':'+config.keySecret);
 const context={provider,mode,merchantRef,complete:true};
 const pinCopy=(value,known)=>{
  if(!exact(value,['provider','mode','merchantRef','receipt','amountPaisa','currency','providerOrderId'])||
    value.provider!==provider||value.mode!==mode||value.merchantRef!==merchantRef||!receipt(value.receipt)||
    !amount(value.amountPaisa)||value.currency!=='INR'||(known?!orderId(value.providerOrderId):value.providerOrderId!==null))return null;
  return {...value};
 };
 const authFailed=Symbol();
 async function request(path,body){
  const controller=new AbortController();let timer;
  // Race also bounds a badly behaved injected transport; abort remains wired
  // to native fetch/body. Never retry here, especially after an unknown POST.
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null)},deadlineMs)});
  const operation=(async()=>{
   try{
    const headers={Accept:'application/json',Authorization:authorization,...(body?{'Content-Type':'application/json'}:{})};
    const r=await fetchImpl(base+path,{method:body?'POST':'GET',headers,redirect:'error',cache:'no-store',
      signal:controller.signal,...(body?{body:JSON.stringify(body)}:{})});
    if(controller.signal.aborted){discard(r?.body);return null;}
    if(r?.status===401){discard(r.body);return authFailed;}
    return await boundedJson(r,controller.signal);
   }catch{return null;}
  })();
  try{return await Promise.race([operation,deadline]);}
  finally{clearTimeout(timer);}
 }
 async function getOrder(pin){
  const row=normalizeOrder(await request('orders/'+pin.providerOrderId));
  return matchOrder(row,pin)?row:null;
 }
 async function getPayment(pin,id){
  if(!paymentId(id))return null;
  const row=normalizePayment(await request('payments/'+id));
  return matchPayment(row,pin,id)?row:null;
 }
 async function createOrder(value){
  const pin=pinCopy(value,false);if(!pin)return unavailable();
  const response=await request('orders',{amount:pin.amountPaisa,currency:pin.currency,receipt:pin.receipt,partial_payment:false});
  if(response===authFailed)return {kind:'authentication_failed'};
  const row=normalizeOrder(response);
  // A new successful create acknowledgement must be an unused order.
  if(!row||row.status!=='created'||row.amount_paid!==0)return unavailable();
  return recoverRazorpayTestOrder(pin,{...context,orders:{entity:'collection',count:1,items:[row]}});
 }
 async function recoverOrder(value){
  const pin=pinCopy(value,false);if(!pin)return unavailable();
  const params=new URLSearchParams({receipt:pin.receipt,count:'100',skip:'0'});
  const orders=normalizeCollection(await request('orders?'+params),normalizeOrder);
  return orders?recoverRazorpayTestOrder(pin,{...context,orders}):unavailable();
 }
 async function fetchOrder(value){
  const pin=pinCopy(value,true);if(!pin)return unavailable();
  const row=await getOrder(pin);
  return row?{kind:'order_observation',order:row}:unavailable();
 }
 async function fetchPayment(value,id){
  const pin=pinCopy(value,true);if(!pin||!paymentId(id))return unavailable();
  const row=await getPayment(pin,id);
  return row?{kind:'payment_observation',payment:row}:unavailable();
 }
 async function observeOrder(value){
  const pin=pinCopy(value,true);if(!pin)return unavailable();
  const order=await getOrder(pin);if(!order)return unavailable();
  const payments=normalizeCollection(await request('orders/'+pin.providerOrderId+'/payments'),normalizePayment);
  if(!payments)return unavailable();
  const result=observeRazorpayTestOrder(pin,{...context,order,payments});
  if(result.kind!=='capture_candidate')return result;
  // Corroborate the projected captured fact with an individual payment read.
  // If it has changed, hold. This is still not an entitlement or grant.
  const direct=await getPayment(pin,result.providerPaymentId);
  const listed=payments.items.find(row=>row.id===result.providerPaymentId);
  if(!direct||!listed||JSON.stringify(direct)!==JSON.stringify(listed))return unavailable();
  return result;
 }
 return Object.freeze({createOrder,recoverOrder,fetchOrder,fetchPayment,observeOrder});
}
