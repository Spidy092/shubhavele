import test from 'node:test';
import assert from 'node:assert/strict';
import { hostingOffer } from '../workers/application/hosting-offer.mjs';
import { evaluateHostingState, computeRenewalExpiry, planHostingReminders, MS_PER_DAY as D } from '../workers/application/hosting-lifecycle.mjs';

// D05 controlled-clock regression of the current local elapsed-day contract.
// No actual offer, payment, activation, reminder delivery or provider access.
const date = Date.parse;
for (const [name, start, end] of [
  ['leap day', '2024-02-28T12:34:56.789Z', '2024-02-29T12:34:56.789Z'],
  ['calendar year', '2025-12-31T23:59:59.999Z', '2026-01-01T23:59:59.999Z'],
  ['DST spring', '2026-03-07T09:30:00-08:00', '2026-03-08T10:30:00-07:00'],
  ['DST fall', '2026-10-31T09:30:00-07:00', '2026-11-01T08:30:00-08:00'],
]) test(name + ' exact elapsed-day early and late renewal', () => {
  assert.equal(computeRenewalExpiry({currentExpiresAtMs:date(start), durationDays:1, nowMs:date(start)-1}), date(end));
  assert.equal(computeRenewalExpiry({currentExpiresAtMs:date(start)-1, durationDays:1, nowMs:date(start)}), date(end));
});

test('fractional grace day rounding at every day boundary', () => {
  const expiresAtMs = date('2024-02-29T23:59:59.999Z');
  for (let n=0; n<15; n++) {
    const at = expiresAtMs+n*D;
    assert.equal(evaluateHostingState({expiresAtMs, nowMs:at}).graceDaysRemaining, 15-n);
    assert.equal(evaluateHostingState({expiresAtMs, nowMs:at+D-1}).graceDaysRemaining, 15-n);
  }
  assert.equal(evaluateHostingState({expiresAtMs, nowMs:expiresAtMs+15*D}).state, 'expired');
});

test('explicit reminder offsets at exact trigger edges across month rollover', () => {
  const expiresAtMs = date('2024-03-01T00:00:00.001Z');
  const sentKeys = new Set();
  for (const offset of [30,7,1]) {
    const input = {invitationId:'fixture-only', expiresAtMs, reminderOffsetsDays:[offset], sentKeys};
    assert.deepEqual(planHostingReminders({...input, nowMs:expiresAtMs-offset*D-1}), []);
    const due = planHostingReminders({...input, nowMs:expiresAtMs-offset*D});
    assert.equal(due.length, 1);
    assert.equal(due[0].kind, 'pre-expiry-'+offset+'d');
    assert.equal(due[0].expiresAtMs, expiresAtMs);
    assert.equal(due[0].graceEndsAtMs, expiresAtMs+15*D);
    sentKeys.add(due[0].idempotencyKey);
    assert.deepEqual(planHostingReminders({...input, nowMs:expiresAtMs-offset*D+1}), []);
  }
});

test('existing explicit minimum and maximum local test-offer duration stay exact', () => {
  const env = {APP_ENV:'development', AUTH_LOCAL_DEV:'true', APP_ORIGIN:'https://localhost:8788'};
  const quote = {currency:'INR', amountPaisa:12345}; // Fictional fixture only.
  for (const days of [1,36500]) {
    const config = JSON.stringify({version:'test-duration', days});
    assert.deepEqual(hostingOffer({...env, TEST_HOSTING_OFFER:config}, quote),
      {key:'test-duration.'+days+'.INR.12345', days});
  }
});

test('existing maximum explicit renewal duration is exact and overflow rejects', () => {
  const start = date('2025-12-25T00:00:00.007Z');
  assert.equal(computeRenewalExpiry({currentExpiresAtMs:start, durationDays:3650, nowMs:start-1}), start+3650*D);
  assert.throws(()=>computeRenewalExpiry({currentExpiresAtMs:Number.MAX_SAFE_INTEGER-D+1, durationDays:1, nowMs:0}), RangeError);
});
