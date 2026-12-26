import test from 'node:test';
import assert from 'node:assert/strict';
import {createRazorpayTestTransport} from '../workers/application/providers/razorpay-test-transport.mjs';
// Entire fixture is invented, injected fetch only; it never invokes global fetch.
const cfg={enabled:true,provider:'razorpay',mode:'test',merchantRef:'fixture-merchant',keyId:'rzp_test_FictionalOnly01',keySecret:'fictional-placeholder-not-real'};
const pin={provider:'razorpay',mode:'test',merchantRef:'fixture-merchant',receipt:'fictional_receipt_01',amountPaisa:12345,currency:'INR',providerOrderId:'order_fixture01'};
const unknown={...pin,providerOrderId:null};
const unavailable={kind:'unavailable'};
const order=(changes={})=>({entity:'order',id:pin.providerOrderId,receipt:pin.receipt,amount:pin.amountPaisa,currency:'INR',amount_paid:pin.amountPaisa,amount_due:0,status:'paid',...changes});
const fresh=()=>order({status:'created',amount_paid:0,amount_due:pin.amountPaisa});
const payment=(changes={})=>({entity:'payment',id:'pay_fixture01',order_id:pin.providerOrderId,amount:pin.amountPaisa,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null,...changes});
const list=(...items)=>({entity:'collection',count:items.length,items});
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json'}});
function stub(...steps){
 const calls=[];
 const fetcher=async (url,init)=>{
  assert.equal(typeof url,'string');const u=new URL(url);const headers=new Headers(init.headers);
  assert.equal(u.origin,'https://api.razorpay.com');assert.equal(init.redirect,'error');
  assert.equal(headers.get('Authorization'),'Basic '+btoa(cfg.keyId+':'+cfg.keySecret));
  assert.equal(headers.get('Accept'),'application/json');assert.ok(init.signal instanceof AbortSignal);
  const body=init.method==='POST'?JSON.parse(init.body):null;
  if(body)assert.equal(headers.get('Content-Type'),'application/json');
  calls.push({path:u.pathname+u.search,method:init.method,body,signal:init.signal});
  const step=steps.shift();assert.ok(step,'unexpected injected request');
  return typeof step==='function'?step(url,init):step;
 };
 return {calls,api:createRazorpayTestTransport(cfg,fetcher)};
}
const candidate={kind:'order_candidate',providerOrderId:pin.providerOrderId};
test('no transport unless explicit owner-configured TEST-shaped context and injected fetch',async()=>{
 const never=()=>{throw Error('must not call')};
 for(const value of [{...cfg,enabled:false},{...cfg,mode:'live'},{...cfg,provider:'cashfree'},{...cfg,merchantRef:''},
  {...cfg,keyId:'rzp_live_FictionalOnly'},{...cfg,keyId:'test'},{...cfg,keySecret:''},{...cfg,keySecret:'contains space'},{...cfg,extra:1}])
  assert.equal(createRazorpayTestTransport(value,never),null);
 assert.equal(createRazorpayTestTransport(cfg),null);
 const {api,calls}=stub();
 for(const value of [{...unknown,mode:'live'},{...unknown,merchantRef:'other'},{...unknown,provider:'cashfree'},{...unknown,amountPaisa:1},{...unknown,currency:'USD'},{...unknown,receipt:'bad?value'},pin])
  assert.deepEqual(await api.createOrder(value),unavailable);
 for(const value of [unknown,{...pin,providerOrderId:'order_../other'},{...pin,receipt:'x'.repeat(41)}]){
  assert.deepEqual(await api.fetchOrder(value),unavailable);
  assert.deepEqual(await api.observeOrder(value),unavailable);
 }
 assert.deepEqual(await api.fetchPayment(pin,'not/payment'),unavailable);
 assert.equal(calls.length,0);
});
test('exact new TEST order payload uses immutable server quote and receipt; minimal result, no secret or retry',async()=>{
 const {api,calls}=stub(json({...fresh(),notes:{private:'not returned'}}));
 const original={...unknown};assert.deepEqual(await api.createOrder(original),candidate);assert.deepEqual(original,unknown);
 assert.deepEqual(calls.map(({path,method,body})=>({path,method,body})),[{path:'/v1/orders',method:'POST',body:{amount:12345,currency:'INR',receipt:pin.receipt,partial_payment:false}}]);
 assert.equal(calls.length,1);assert.equal(Object.isFrozen(api),true);
});
test('uncertain create never retries or falls back; explicit bounded same-receipt GET recovers exact candidate',async()=>{
 const contains=fresh();contains.id='order_other';contains.receipt=pin.receipt+'_suffix';
 const {api,calls}=stub(()=>{throw Error('fictional sensitive provider error')},json(list(contains,fresh())));
 assert.deepEqual(await api.createOrder(unknown),unavailable);
 assert.equal(calls.length,1);
 assert.deepEqual(await api.recoverOrder(unknown),candidate);
 assert.deepEqual(calls.map(c=>[c.method,c.path]),[['POST','/v1/orders'],['GET','/v1/orders?receipt='+pin.receipt+'&count=100&skip=0']]);
});
test('create/recover malformed, mismatch, duplicate or full page are unavailable; never another POST',async()=>{
 for(const response of [json(order()),json(fresh().amount),json(order({status:'created',amount_paid:0,amount_due:pin.amountPaisa,receipt:'bad'})),json({error:{description:'private'}},400),
   new Response('not json',{headers:{'content-type':'application/json'}})]){
  const {api,calls}=stub(response);assert.deepEqual(await api.createOrder(unknown),unavailable);assert.equal(calls.length,1);
 }
 for(const collection of [list(fresh(),{...fresh(),receipt:pin.receipt+'_suffix'}),list(),list(fresh(),{...fresh(),id:'order_other'}),
  {...list(fresh()),count:2},list(...Array.from({length:100},(_,i)=>({...fresh(),id:'order_fixture'+i,receipt:'other'+i}))) ]){
  const {api,calls}=stub(json(collection));assert.deepEqual(await api.recoverOrder(unknown),unavailable);
  assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');
 }
});
test('fetch exact known order and payment expose only allowlisted correlation facts',async()=>{
 const o=order(),p=payment();const {api,calls}=stub(json({...o,notes:{contact:'private'}}),json({...p,contact:'private',method:'hidden'}));
 assert.deepEqual(await api.fetchOrder(pin),{kind:'order_observation',order:o});
 assert.deepEqual(await api.fetchPayment(pin,p.id),{kind:'payment_observation',payment:p});
 assert.deepEqual(calls.map(c=>[c.method,c.path]),[['GET','/v1/orders/'+pin.providerOrderId],['GET','/v1/payments/'+p.id]]);
 const wrong=stub(json(order({id:'order_other'})),json(payment({order_id:'order_other'})));
 assert.deepEqual(await wrong.api.fetchOrder(pin),unavailable);assert.deepEqual(await wrong.api.fetchPayment(pin,p.id),unavailable);
});
test('capture candidate requires exact order, complete payment list and matching independent payment read',async()=>{
 const p=payment(),{api,calls}=stub(json(order()),json(list({...p,notes:'not returned'})),json({...p,email:'not returned'}));
 assert.deepEqual(await api.observeOrder(pin),{kind:'capture_candidate',providerOrderId:pin.providerOrderId,providerPaymentId:p.id});
 assert.deepEqual(calls.map(c=>[c.method,c.path]),[['GET','/v1/orders/'+pin.providerOrderId],['GET','/v1/orders/'+pin.providerOrderId+'/payments'],['GET','/v1/payments/'+p.id]]);
 for(const different of [payment({amount_refunded:1,refund_status:'partial'}),payment({order_id:'order_other'}),payment({id:'pay_other'}),payment({status:'authorized',captured:false})]){
  const bad=stub(json(order()),json(list(p)),json(different));assert.deepEqual(await bad.api.observeOrder(pin),unavailable);assert.equal(bad.calls.length,3);
 }
});
test('unknown, pending or partial/refunded/ambiguous observations do not trigger an individual capture lookup',async()=>{
 const p=payment(),attempt=order({status:'attempted',amount_paid:0,amount_due:pin.amountPaisa});
 for(const [o,items,expected] of [[attempt,list(),{kind:'review_required'}],[order(),list(),{kind:'review_required'}],
   [order(),list(payment({amount_refunded:1,refund_status:'partial'})),{kind:'review_required'}],
   [order(),list(p,payment({id:'pay_other'})),{kind:'review_required'}],
   [order(),list(payment({status:'authorized',captured:false})),{kind:'review_required'}],
   [order(),list(payment({amount:1})),unavailable],
   [order(),{...list(p),count:2},unavailable]]){
  const {api,calls}=stub(json(o),json(items));assert.deepEqual(await api.observeOrder(pin),expected);assert.equal(calls.length,2);
 }
});
test('bounded/sanitized responses hold on HTTP errors, non-JSON, oversized declaration or body',async()=>{
 for(const response of [json({sensitive:'never returned'},500),new Response('secret',{status:200,headers:{'content-type':'text/plain'}}),
  new Response('{}',{headers:{'content-type':'application/json','content-length':'262145'}}),
  new Response(' '.repeat(262145),{headers:{'content-type':'application/json'}})]){
  const {api,calls}=stub(response);assert.deepEqual(await api.fetchOrder(pin),unavailable);assert.equal(calls.length,1);
 }
});
test('response header and partial-body deadlines abort; no retry/fallback', {timeout:25000},async()=>{
 const h=stub(()=>new Promise(()=>{}));
 let bodyCancelled=false;
 const b=stub(()=>new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){bodyCancelled=true;}}),{headers:{'content-type':'application/json'}}));
 const start=Date.now();
 assert.deepEqual(await Promise.all([h.api.createOrder(unknown),b.api.fetchOrder(pin)]),[unavailable,unavailable]);
 assert.ok(Date.now()-start>=9000&&Date.now()-start<23000);
 assert.equal(h.calls.length,1);assert.equal(b.calls.length,1);
 assert.equal(h.calls[0].signal.aborted,true);assert.equal(b.calls[0].signal.aborted,true);assert.equal(bodyCancelled,true);
});

test('configuration and order pin are snapshotted before any awaited response; no change to original provider or quote',async()=>{
 const mutableConfig={...cfg},mutablePin={...unknown};let release;
 const gate=new Promise(r=>release=r);const requests=[];
 const api=createRazorpayTestTransport(mutableConfig,async(url,init)=>{requests.push({url,auth:new Headers(init.headers).get('Authorization'),body:JSON.parse(init.body)});await gate;return json(fresh())});
 const pending=api.createOrder(mutablePin);mutableConfig.mode='live';mutableConfig.keySecret='fictional-changed';mutableConfig.merchantRef='other';mutablePin.amountPaisa=100;mutablePin.receipt='other';mutablePin.provider='cashfree';release();
 assert.deepEqual(await pending,candidate);
 assert.deepEqual(requests,[{url:'https://api.razorpay.com/v1/orders',auth:'Basic '+btoa(cfg.keyId+':'+cfg.keySecret),body:{amount:pin.amountPaisa,currency:pin.currency,receipt:pin.receipt,partial_payment:false}}]);
});
test('redirect outcome and full payment collection are unavailable without second destination or lookup',async()=>{
 const r=stub(new Response('',{status:302,headers:{location:'https://not-approved.example.invalid/'}}));
 assert.deepEqual(await r.api.fetchOrder(pin),unavailable);assert.equal(r.calls.length,1);
 const p=stub(json(order()),json(list(...Array.from({length:100},(_,i)=>payment({id:'pay_fixture'+i})))));
 assert.deepEqual(await p.api.observeOrder(pin),unavailable);assert.equal(p.calls.length,2);
});


test('unresolved or possibly late-authorizing attempts hold before any relaunch; only exact never-attempted observation stays pending',async()=>{
 const neverAttempted=fresh();const attempted={...neverAttempted,status:'attempted'};
 const failed=payment({status:'failed',captured:false}),authorized=payment({status:'authorized',captured:false}),created=payment({status:'created',captured:false});
 for(const [o,items,expected] of [[neverAttempted,list(),{kind:'pending'}],[attempted,list(),{kind:'review_required'}],
  [attempted,list(failed),{kind:'review_required'}],[attempted,list(authorized),{kind:'review_required'}],
  [attempted,list(created),{kind:'review_required'}],[neverAttempted,list(failed),{kind:'review_required'}]]){
  const {api,calls}=stub(json(o),json(items));assert.deepEqual(await api.observeOrder(pin),expected);
  assert.deepEqual(calls.map(c=>[c.method,c.path]),[['GET','/v1/orders/'+pin.providerOrderId],['GET','/v1/orders/'+pin.providerOrderId+'/payments']]);
 }
});
