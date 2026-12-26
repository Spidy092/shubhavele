import test from 'node:test';
import assert from 'node:assert/strict';
import {razorpayTestCheckoutQuote,razorpayTestRecoveryConfigured,sandboxCheckoutQuote} from '../workers/application/payments.mjs';

const offer='test-runtime.30.INR.12345';
const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
 PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:offer,
 PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-runtime',days:30}),
 RAZORPAY_TEST_MERCHANT_REF:'fictional-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_Fictional123',
 RAZORPAY_TEST_KEY_SECRET:'fictional_runtime_test_key'};
const calls=[];
const options={fetcher:(...args)=>{calls.push(args);throw Error('Readiness must never fetch')}};
test('explicit trusted local Razorpay TEST quote requires no Cashfree credentials and returns only canonical offer',()=>{
 assert.equal(sandboxCheckoutQuote(env),null);
 assert.deepEqual(razorpayTestCheckoutQuote(env,options),{amountPaisa:12345,currency:'INR',hostingOfferKey:offer});
 const result=razorpayTestCheckoutQuote({...env,APP_ORIGIN:'https://127.0.0.1:8788'},options);
 assert.deepEqual(result,{amountPaisa:12345,currency:'INR',hostingOfferKey:offer});
 assert.deepEqual(calls,[]);
});
test('default, no injected fetcher, mismatched configuration, or unsupported offer is unavailable',()=>{
 assert.equal(razorpayTestCheckoutQuote(env),null);
 assert.equal(razorpayTestCheckoutQuote(undefined,options),null);
 for(const change of [
  {PAYMENT_TEST_PROVIDER:undefined},{PAYMENT_TEST_PROVIDER:'cashfree_sandbox'},{PAYMENT_TEST_PROVIDER:'unknown'},
  {RAZORPAY_TEST_ENABLED:undefined},{RAZORPAY_TEST_ENABLED:'false'},{APP_ENV:'production'},
  {APP_ENV:'preview'},{AUTH_LOCAL_DEV:'false'},{APP_ORIGIN:'https://example.invalid'},
  {APP_ORIGIN:'http://localhost:8788'},{APP_ORIGIN:'https://localhost:443'},
  {RAZORPAY_TEST_MERCHANT_REF:''},{RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional123'},
  {RAZORPAY_TEST_KEY_SECRET:undefined},{TEST_HOSTING_OFFER:undefined},{TEST_HOSTING_OFFER:'bad'},
  {TEST_HOSTING_OFFER:'{"version":"test-runtime","days":31}'},{RAZORPAY_TEST_OFFER_KEY:'wrong'},
  {PAYMENT_PRICE_PAISA:'99'},{PAYMENT_PRICE_PAISA:'100000001'},{PAYMENT_PRICE_PAISA:'123.45'},
  {PAYMENT_PRICE_PAISA:'99999999999999999999999'}
 ])assert.equal(razorpayTestCheckoutQuote({...env,...change},options),null,JSON.stringify(change));
 assert.deepEqual(calls,[]);
});
test('existing legacy Cashfree quote unchanged and local Razorpay selection remains explicit',()=>{
 const cf={CASHFREE_CLIENT_ID:'fictional-cf',CASHFREE_CLIENT_SECRET:'fictional-cf-secret',CASHFREE_MODE:'sandbox',
 PAYMENT_PRICE_PAISA:'4900',APP_ORIGIN:'https://fixture.invalid'};
 assert.deepEqual(sandboxCheckoutQuote(cf),{amountPaisa:4900,currency:'INR'});
 assert.equal(razorpayTestCheckoutQuote(cf,options),null);
 for(const amount of [100,100000000]){
  const key='test-runtime.30.INR.'+amount;
  assert.deepEqual(razorpayTestCheckoutQuote({...env,PAYMENT_PRICE_PAISA:String(amount),RAZORPAY_TEST_OFFER_KEY:key},options),
   {amountPaisa:amount,currency:'INR',hostingOfferKey:key});
 }
 assert.deepEqual(calls,[]);
});

test('original recovery readiness is independent of newly selected provider and retired offer, no provider call',()=>{
 assert.equal(razorpayTestRecoveryConfigured(env,options),true);
 const retired={...env,PAYMENT_TEST_PROVIDER:'cashfree_sandbox',TEST_HOSTING_OFFER:undefined,
  PAYMENT_PRICE_PAISA:undefined,RAZORPAY_TEST_OFFER_KEY:undefined};
 assert.equal(razorpayTestCheckoutQuote(retired,options),null);
 assert.equal(razorpayTestRecoveryConfigured(retired,options),true);
 for(const change of [
  {RAZORPAY_TEST_ENABLED:'false'}, {APP_ENV:'production'}, {AUTH_LOCAL_DEV:'false'},
  {APP_ORIGIN:'https://other.invalid'}, {APP_ORIGIN:'https://localhost:443'},
  {RAZORPAY_TEST_MERCHANT_REF:''},{RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional'},
  {RAZORPAY_TEST_KEY_SECRET:undefined}
 ])assert.equal(razorpayTestRecoveryConfigured({...retired,...change},options),false);
 assert.equal(razorpayTestRecoveryConfigured(retired),false);
 assert.equal(razorpayTestRecoveryConfigured(undefined,options),false);
 assert.deepEqual(calls,[]);
});
