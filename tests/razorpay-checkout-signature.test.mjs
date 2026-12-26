import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifyRazorpayTestCheckoutSignature as verify} from '../workers/application/providers/razorpay-checkout-signature.mjs';

// All IDs/keys/receipts are invented. Native Node WebCrypto executes the
// Worker-compatible module; independent Node HMAC supplies expected bytes.
const pin = Object.freeze({
  provider: 'razorpay', mode: 'test', merchantRef: 'fictional-merchant',
  receipt: 'fictional-receipt', amountPaisa: 1200, currency: 'INR',
  providerOrderId: 'order_FictionalOne',
});
const config = Object.freeze({
  provider: 'razorpay', mode: 'test', merchantRef: pin.merchantRef,
  keySecret: 'fictional-signature-fixture-not-a-provider-key',
});
const pay = 'pay_FictionalOne';
const mac = (order = pin.providerOrderId, payment = pay, secret = config.keySecret) =>
  createHmac('sha256', secret).update(order + '|' + payment, 'utf8').digest('hex');
const callback = Object.freeze({
  razorpay_order_id: pin.providerOrderId, razorpay_payment_id: pay, razorpay_signature: mac(),
});
const receiptState = Object.freeze({kind: 'unclaimed', providerOrderId: pin.providerOrderId, providerPaymentId: pay});
const candidate = {kind: 'authenticated_callback', providerOrderId: pin.providerOrderId, providerPaymentId: pay};
const unavailable = {kind: 'unavailable'};

test('independent HMAC vectors authenticate only exact server-pinned TEST callback IDs', async () => {
  assert.deepEqual(await verify(pin, config, callback, receiptState), candidate);
  assert.deepEqual(await verify(pin, config, {...callback, razorpay_signature: mac().toUpperCase()}, receiptState), candidate);
  const other = 'pay_FictionalTwo';
  assert.deepEqual(await verify(pin, config, {...callback, razorpay_payment_id: other, razorpay_signature: mac(pin.providerOrderId, other)},
    {...receiptState, providerPaymentId: other}), {...candidate, providerPaymentId: other});
  assert.deepEqual(Object.keys(candidate).sort(), ['kind', 'providerOrderId', 'providerPaymentId']);
});

test('absent or mismatched immutable order/provider/merchant/currency pin fails closed', async () => {
  for (const bad of [null, {}, {...pin, providerOrderId: null}, {...pin, providerOrderId: 'order_Other'},
    {...pin, mode: 'live'}, {...pin, provider: 'cashfree'}, {...pin, merchantRef: 'other-merchant'},
    {...pin, amountPaisa: '1200'}, {...pin, currency: 'USD'}, {...pin, receipt: ''}]) {
    assert.deepEqual(await verify(bad, config, callback, receiptState), unavailable);
  }
});

test('incorrect or absent server key configuration and mismatched signing key do not authenticate', async () => {
  for (const bad of [undefined, {}, {...config, mode: 'live'}, {...config, provider: 'cashfree'},
    {...config, merchantRef: 'other-merchant'}, {...config, keySecret: ''}, {...config, keySecret: '   '},
    {...config, keySecret: 'different-fictional-key'}, {...config, keySecret: 123}]) {
    assert.deepEqual(await verify(pin, bad, callback, receiptState), unavailable);
  }
});

test('callback order substitution is rejected even with a genuine MAC for the substitute order', async () => {
  const substitute = 'order_Substituted';
  const bad = {...callback, razorpay_order_id: substitute, razorpay_signature: mac(substitute)};
  assert.deepEqual(await verify(pin, config, bad, {...receiptState, providerOrderId: substitute}), unavailable);
  assert.deepEqual(await verify(pin, config, {...callback, razorpay_payment_id: 'pay_Tampered'},
    {...receiptState, providerPaymentId: 'pay_Tampered'}), unavailable);
});

test('bad MAC bytes, hex length, whitespace, prefix and ambiguous identifier format fail closed', async () => {
  for (const sig of [undefined, null, 1, '', 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), ' '+mac(), '0x'+mac(), (mac()[0]==='0'?'1':'0')+mac().slice(1)]) {
    assert.deepEqual(await verify(pin, config, {...callback, razorpay_signature: sig}, receiptState), unavailable);
  }
  for (const id of ['', 'order_NotPayment', 'pay_', 'pay_A|B', 'pay_A B', 'pay_Å', 'pay_'+'a'.repeat(125)]) {
    assert.deepEqual(await verify(pin, config, {...callback, razorpay_payment_id: id, razorpay_signature: mac(pin.providerOrderId,id)},
      {...receiptState, providerPaymentId: id}), unavailable);
  }
  for (const bad of [null, {}, {...callback, extra: true}]) {
    assert.deepEqual(await verify(pin, config, bad, receiptState), unavailable);
  }
});

test('missing, uncertain, claimed or wrong scoped receipt state emits no new candidate', async () => {
  for (const bad of [undefined, {}, {...receiptState, kind: 'unknown'}, {...receiptState, kind: 'claimed'},
    {...receiptState, providerOrderId: 'order_Other'}, {...receiptState, providerPaymentId: 'pay_Other'}]) {
    assert.deepEqual(await verify(pin, config, callback, bad), unavailable);
  }
  assert.deepEqual(await verify(pin, config, callback, receiptState), candidate);
  // Exact replay after a durable upstream claim does not emit a new candidate.
  assert.deepEqual(await verify(pin, config, callback, {...receiptState, kind: 'claimed'}), unavailable);
});

test('concurrent matching unclaimed observations are not an atomic claim or entitlement', async () => {
  const observations = await Promise.all([verify(pin, config, callback, receiptState), verify(pin, config, callback, receiptState)]);
  assert.deepEqual(observations, [candidate, candidate]);
  assert.equal(receiptState.kind, 'unclaimed');
  for (const result of observations) {
    assert.equal(Object.hasOwn(result,'paid'), false);
    assert.equal(Object.hasOwn(result,'entitled'), false);
    assert.equal(Object.hasOwn(result,'captured'), false);
    assert.equal(Object.hasOwn(result,'signature'), false);
    assert.equal(Object.hasOwn(result,'keySecret'), false);
  }
});

test('candidate identity is the exact signed input observed before native async verification', async () => {
  const mutablePin = {...pin}, mutableCallback = {...callback};
  const pending = verify(mutablePin, config, mutableCallback, receiptState);
  mutablePin.providerOrderId = 'order_MutatedAfterStart';
  mutableCallback.razorpay_payment_id = 'pay_MutatedAfterStart';
  assert.deepEqual(await pending, candidate);
});
