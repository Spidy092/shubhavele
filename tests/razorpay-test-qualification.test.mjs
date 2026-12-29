import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectOwnerInputShape, syntheticInvocation, fixturePaths } from '../tools/rehearsal/razorpay-test-qualification.mjs';

const entry = fileURLToPath(new URL('../tools/rehearsal/razorpay-test-qualification.mjs', import.meta.url));
const shape = Object.freeze({
  APP_ENV: 'development', AUTH_LOCAL_DEV: 'true', APP_ORIGIN: 'https://localhost:8788',
  PAYMENT_TEST_PROVIDER: 'razorpay', RAZORPAY_TEST_ENABLED: 'true',
  RAZORPAY_TEST_MERCHANT_REF: 'fictional-qualification',
  RAZORPAY_TEST_KEY_ID: 'rzp_test_FictionalQualification',
  RAZORPAY_TEST_KEY_SECRET: 'fictional_shape_only_not_a_credential',
  PAYMENT_PRICE_PAISA: '12345', TEST_HOSTING_OFFER: '{"version":"test-qualification","days":30}',
  RAZORPAY_TEST_OFFER_KEY: 'test-qualification.30.INR.12345'
});
test('real application gate checks only shape, returns no values and no proof of merchant', () => {
  const good = { status: 'shape-valid-only', missing: [], providerVerified: false };
  const bad = { status: 'shape-invalid', missing: [], providerVerified: false };
  assert.deepEqual(inspectOwnerInputShape(shape), good);
  assert.deepEqual(inspectOwnerInputShape({...shape,APP_ORIGIN:'https://127.0.0.1:8788'}), good);
  for (const replacement of [
    {APP_ORIGIN:'https://example.test'},
    {APP_ORIGIN:'http://localhost:8788'},
    {APP_ORIGIN:'https://localhost:8788/path'},
    {APP_ENV:'production'}, {AUTH_LOCAL_DEV:'false'}, {RAZORPAY_TEST_ENABLED:'false'},
    {PAYMENT_TEST_PROVIDER:'cashfree_sandbox'},
    {RAZORPAY_TEST_KEY_ID:'rzp_live_FictionalNotAnActualKey'},
    {RAZORPAY_TEST_KEY_SECRET:'invalid space'},
    {RAZORPAY_TEST_OFFER_KEY:'different'},
    {TEST_HOSTING_OFFER:'{"version":"test-qualification","months":12}'},
    {PAYMENT_PRICE_PAISA:'0'}
  ]) assert.deepEqual(inspectOwnerInputShape({...shape,...replacement}),bad);
  const absent = {...shape}; delete absent.RAZORPAY_TEST_KEY_SECRET;
  assert.deepEqual(inspectOwnerInputShape(absent),
    {status:'incomplete',missing:['RAZORPAY_TEST_KEY_SECRET'],providerVerified:false});
});
test('synthetic invocation permits only fixed guarded native fixtures and no inherited keys', () => {
  const fixed = syntheticInvocation();
  assert.equal(fixed.executable, process.execPath);
  assert.deepEqual(fixed.args,['--test',...fixturePaths]);
  assert.deepEqual(Object.keys(fixed.options.env).sort(),['LANG','PATH']);
  assert.equal(fixed.options.shell,false);
  assert.equal(fixed.options.stdio,'inherit');
});
test('real CLI produces only safe preflight JSON and rejects arbitrary mode', () => {
  const cli = (args, env) => spawnSync(process.execPath,[entry,...args],
    {encoding:'utf8', env, shell:false});
  const good = cli(['--check-input-shape'],shape);
  assert.equal(good.status,0);
  assert.deepEqual(JSON.parse(good.stdout),{status:'shape-valid-only',missing:[],providerVerified:false});
  assert.equal(good.stderr,'');
  assert.ok(!good.stdout.includes(shape.RAZORPAY_TEST_KEY_ID));
  assert.ok(!good.stdout.includes(shape.RAZORPAY_TEST_KEY_SECRET));
  assert.ok(!good.stdout.includes(shape.RAZORPAY_TEST_MERCHANT_REF));
  const bad = cli(['--check-input-shape'],{...shape,RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional'});
  assert.equal(bad.status,1);
  assert.equal(JSON.parse(bad.stdout).status,'shape-invalid');
  const unknown=cli(['--send'],shape);
  assert.equal(unknown.status,2);
  assert.equal(unknown.stdout,'');
  assert.match(unknown.stderr,/Unknown mode/);
});
