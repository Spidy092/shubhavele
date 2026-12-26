import test from 'node:test';
import assert from 'node:assert/strict';
import { createRazorpayTestCheckout } from '../public/app/razorpay-test-checkout.js';

// No real SDK, browser-global constructor, network, identity, credentials or
// payment. Fake DOM script lifecycle and constructor are fully injected.
const appId='shv_'+'a'.repeat(32), otherApp='shv_'+'b'.repeat(32);
const keyId='rzp_test_FictionalOnly', rpId='order_FictionalOnly';
const quote={amountPaisa:19900,currency:'INR'};
const order={orderId:appId,invitationId:'fictional-invitation',revisionId:'fictional-revision',
  paymentProvider:'razorpay',paymentMode:'test',status:'active',entitled:false,paymentSessionId:null,entitlementOrderId:null,duplicateCapture:false,expiresAt:Date.now()+600000,...quote,
  checkout:{provider:'razorpay',mode:'test',keyId,providerOrderId:rpId,...quote}};
const proof={razorpay_order_id:rpId,razorpay_payment_id:'pay_FictionalOnly',razorpay_signature:'a'.repeat(64)};
const deferred=()=>{let resolve,reject;const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail});return {promise,resolve,reject}};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture({loadDeadlineMs=30,checkDeadlineMs=30,verifyResult,reconcileResult,constructError=false,openError=false}={}){
 const scripts=[],instances=[],calls=[],sdk={};let scope=true,openCount=0;
 class Script extends EventTarget{
  remove(){this.removed=true}
 }
 const doc={createElement(tag){assert.equal(tag,'script');return new Script()},head:{append(script){scripts.push(script)}}};
 class Checkout {
  constructor(options){if(constructError)throw Error('fictional constructor error');this.options=options;this.handlers={};instances.push(this)}
  on(name,fn){this.handlers[name]=fn}
  open(){openCount++;if(openError)throw Error('fictional open error')}
 }
 const controller=createRazorpayTestCheckout({doc,sdk,loadDeadlineMs,checkDeadlineMs});
 const current=pin=>scope&&pin.ownerId==='fictional-owner'&&pin.invitationId===order.invitationId&&pin.orderId===appId&&pin.providerOrderId===rpId&&pin.amountPaisa===quote.amountPaisa;
 const receipt=(status='active',entitled=false)=>({...order,checkout:undefined,status,entitled,entitlementOrderId:entitled?appId:null});
 const args={order,ownerId:'fictional-owner',invitationId:order.invitationId,displayedQuote:quote,eligible:true,isCurrent:current,
  verify:async input=>{calls.push(['verify',input]);return verifyResult===undefined?receipt('paid',true):await verifyResult},
  reconcile:async input=>{calls.push(['reconcile',input]);return reconcileResult===undefined?receipt():await reconcileResult}};
 const launch=overrides=>controller.launch({...args,...overrides});
 const fresh=()=>launch({order:structuredClone(order)});
 const load=async()=>{assert.equal(scripts.at(-1).src,'https://checkout.razorpay.com/v1/checkout.js');sdk.Razorpay=Checkout;scripts.at(-1).dispatchEvent(new Event('load'));await tick();return instances.at(-1)};
 return {launch,fresh,load,scripts,instances,calls,receipt,clearScope:()=>{scope=false},openCount:()=>openCount};
}

test('only exact server TEST active order, reviewed INR quote and current owner scope can request SDK',async()=>{
 const f=fixture();
 for(const changed of [
  {eligible:false},{displayedQuote:{...quote,amountPaisa:20000}},{invitationId:'other'},{ownerId:'bad/owner'},
  {order:{...order,paymentProvider:'cashfree_sandbox'}},{order:{...order,paymentMode:'live'}},
  {order:{...order,checkout:{...order.checkout,keyId:'rzp_live_FictionalOnly'}}},
  {order:{...order,checkout:{...order.checkout,providerOrderId:'bad/id'}}},
  {order:{...order,checkout:{...order.checkout,amountPaisa:20000}}},
  {order:{...order,checkout:{...order.checkout,currency:'USD'}}},
  {order:{...order,amountPaisa:1.5}},{order:{...order,status:'paid_pending'}},{order:{...order,entitled:true}},
  {order:{...order,paymentSessionId:'legacy_session'}},{order:{...order,orderId:'not_an_app_order'}},
  {order:{...order,checkout:undefined}},{order:{...order,expiresAt:Date.now()-1}},
  {order:{...order,checkout:{...order.checkout,secret:'fictional-extra'}}},
  {order:{...order,entitlementOrderId:appId}},{verify:null},
 ]) assert.equal((await f.launch(changed)).kind,'unavailable');
 assert.equal((await f.launch({isCurrent:()=>false})).kind,'stale');
 assert.deepEqual(f.scripts,[]);assert.deepEqual(f.calls,[]);
});

test('valid success uses exactly pinned constructor and sanitized evidence, never callback authority',async()=>{
 const f=fixture();const p=f.launch();
 assert.equal((await f.launch()).kind,'busy');assert.equal(f.scripts.length,1);
 const modal=await f.load();assert.equal(f.openCount(),1);
 assert.deepEqual(Object.keys(modal.options).sort(),['amount','currency','handler','key','modal','name','order_id','retry']);
 assert.equal(modal.options.key,keyId);assert.equal(modal.options.order_id,rpId);
 assert.equal(modal.options.name,'Shubhavele');assert.equal(modal.options.amount,quote.amountPaisa);assert.equal(modal.options.currency,'INR');
 assert.deepEqual(modal.options.retry,{enabled:false});
 assert.equal((await f.launch()).kind,'busy');
 modal.options.handler({...proof,paid:true,amount:999999,secret:'fictional-ignored-extra'});
 modal.options.handler(proof);modal.options.modal.ondismiss();modal.handlers['payment.failed']({});
 const result=await p;assert.equal(result.kind,'checked');assert.equal(result.order.status,'paid');assert.equal(result.order.entitled,true);
 assert.deepEqual(f.calls,[['verify',{orderId:appId,evidence:proof}]]);
 assert.equal(Object.hasOwn(result.order,'checkout'),false);
 assert.equal(Object.hasOwn(result.order,'razorpay_signature'),false);
});

test('malformed or wrong order handler only checks current application status, no proof or paid claim',async()=>{
 for(const bad of [{...proof,razorpay_order_id:'order_Different'},{...proof,razorpay_payment_id:'bad/id'},{...proof,razorpay_signature:'bad'},{get razorpay_order_id(){throw Error('fictional callback getter')}}]){
  const f=fixture();const p=f.launch();const modal=await f.load();modal.options.handler(bad);
  const r=await p;assert.equal(r.kind,'checked');assert.equal(r.order.entitled,false);assert.equal(r.order.status,'active');
  assert.deepEqual(f.calls,[['reconcile',{orderId:appId,reason:'unconfirmed'}]]);
 }
});

test('dismiss and failure use a single same-order reconciliation; failure cannot reopen while old modal is present',async()=>{
 const d=deferred(),f=fixture({reconcileResult:d.promise,checkDeadlineMs:80});const p=f.launch();const m=await f.load();
 m.handlers['payment.failed']({error:{description:'fictional provider data',metadata:{order_id:'other'}}});
 m.handlers['payment.failed']({});assert.equal((await f.launch()).kind,'busy');
 d.resolve(f.receipt());const r=await p;assert.equal(r.kind,'checked');assert.equal(r.order.entitled,false);
 assert.equal((await f.launch()).kind,'busy');m.options.modal.ondismiss();
 assert.deepEqual(f.calls,[['reconcile',{orderId:appId,reason:'failed'}]]);
 assert.deepEqual(await f.launch(),{kind:'pending'});
 const next=f.fresh();await tick();assert.equal(f.openCount(),2);assert.equal(f.scripts.length,1);
 f.instances.at(-1).options.modal.ondismiss();assert.equal((await next).kind,'checked');
 assert.deepEqual(f.calls,[['reconcile',{orderId:appId,reason:'failed'}],['reconcile',{orderId:appId,reason:'dismissed'}]]);
});

test('stale scope before SDK finishes or after modal opens never opens another modal or sends stale proof',async()=>{
 const a=fixture();const p=a.launch();a.clearScope();await a.load();assert.equal((await p).kind,'stale');assert.equal(a.openCount(),0);assert.deepEqual(a.calls,[]);
 const b=fixture();const q=b.launch();const m=await b.load();b.clearScope();m.options.handler(proof);
 assert.equal((await q).kind,'stale');assert.deepEqual(b.calls,[]);
 const d=deferred(),c=fixture({verifyResult:d.promise});const t=c.launch();const modal=await c.load();modal.options.handler(proof);
 c.clearScope();d.resolve(c.receipt('paid',true));assert.equal((await t).kind,'stale');assert.equal(c.calls.length,1);
});

test('SDK timeout/load error or absent constructor removes script, no auto retry or fallback',async()=>{
 const f=fixture({loadDeadlineMs:15});const p=f.launch();const old=f.scripts[0];
 assert.equal((await p).kind,'pending');assert.equal(old.removed,true);assert.deepEqual(f.calls,[]);
 old.dispatchEvent(new Event('load'));assert.equal(f.openCount(),0);
 assert.deepEqual(await f.launch(),{kind:'pending'});
 const q=f.fresh();const retry=f.scripts[1];retry.dispatchEvent(new Event('error'));assert.equal((await q).kind,'pending');assert.equal(retry.removed,true);
 const t=f.fresh();const absent=f.scripts[2];absent.dispatchEvent(new Event('load'));assert.equal((await t).kind,'pending');assert.equal(absent.removed,true);
 const u=f.fresh();const modal=await f.load();modal.options.modal.ondismiss();assert.equal((await u).kind,'checked');assert.equal(f.openCount(),1);
});

test('verification error, wrong-scope receipt and delayed check do not claim payment or release duplicate launch prematurely',async()=>{
 const bad=fixture({verifyResult:Promise.resolve({...order,status:'paid',entitled:true,entitlementOrderId:otherApp,orderId:otherApp})});
 const p=bad.launch();const m=await bad.load();m.options.handler(proof);assert.deepEqual(await p,{kind:'pending'});
 const late=deferred(),f=fixture({verifyResult:late.promise,checkDeadlineMs:15});const q=f.launch();const modal=await f.load();modal.options.handler(proof);
 assert.deepEqual(await q,{kind:'pending'});assert.equal((await f.launch()).kind,'busy');late.reject(Error('fictional transport lost'));await tick();
 assert.equal(f.calls.length,1);assert.deepEqual(await f.launch(),{kind:'pending'});const next=f.fresh();await tick();f.instances.at(-1).options.modal.ondismiss();assert.equal((await next).kind,'checked');
 const rejected=deferred(),g=fixture({verifyResult:rejected.promise});const t=g.launch();const z=await g.load();z.options.handler(proof);rejected.reject(Error('fictional verification denied'));assert.deepEqual(await t,{kind:'pending'});
 assert.deepEqual(g.calls,[['verify',{orderId:appId,evidence:proof}]]);
});

test('constructor or ambiguous open error checks existing order only; no duplicate modal on uncertain open',async()=>{
 const a=fixture({constructError:true});const p=a.launch();await a.load();assert.equal((await p).kind,'checked');assert.equal(a.openCount(),0);
 assert.deepEqual(a.calls,[['reconcile',{orderId:appId,reason:'unavailable'}]]);
 const b=fixture({openError:true});const q=b.launch();const m=await b.load();assert.equal((await q).kind,'checked');assert.equal((await b.launch()).kind,'busy');
 m.options.modal.ondismiss();assert.deepEqual(b.calls,[['reconcile',{orderId:appId,reason:'unavailable'}]]);
});

test('a valid handler remains pending unless exact server receipt says paid; old completion cannot affect a fresh modal',async()=>{
 const f=fixture({verifyResult:{...order,status:'paid_pending',entitled:false}});
 const p=f.launch();const first=await f.load();first.options.handler({...proof,paid:true,entitled:true});
 const pending=await p;assert.equal(pending.kind,'checked');assert.equal(pending.order.status,'paid_pending');assert.equal(pending.order.entitled,false);
 assert.deepEqual(await f.launch(),{kind:'pending'});
 const q=f.fresh();await tick();const second=f.instances.at(-1);assert.notEqual(second,first);
 first.options.handler(proof);first.options.modal.ondismiss();first.handlers['payment.failed']({});
 assert.equal((await f.fresh()).kind,'busy');assert.equal(f.openCount(),2);
 second.options.modal.ondismiss();assert.equal((await q).kind,'checked');
 assert.deepEqual(f.calls,[['verify',{orderId:appId,evidence:proof}],['reconcile',{orderId:appId,reason:'dismissed'}]]);
});
test('invalid canonical entitlement, revision, amount, mode or expiry never yields checked receipt',async()=>{
 for(const wrong of [
   {status:'paid',entitled:true,entitlementOrderId:null},
   {status:'paid',entitled:true,entitlementOrderId:otherApp,duplicateCapture:false},
   {revisionId:'wrong-revision'}, {amountPaisa:20000}, {paymentMode:'live'}, {expiresAt:order.expiresAt+1},
 ]){
  const f=fixture({verifyResult:{...order,...wrong}});
  const p=f.launch();const modal=await f.load();modal.options.handler(proof);
  assert.deepEqual(await p,{kind:'pending'});
 }
});
