import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOpeningMusicPreference as preference, evaluateOpeningMusicIntent as intent } from '../src/lib/invitation-music-preference.mjs';

test('supported absent choice defaults on; explicit off and on remain explicit', () => {
  assert.deepEqual(preference(true), { available: true, enabled: true, source: 'default', reason: null });
  assert.deepEqual(preference(true, false), { available: true, enabled: false, source: 'explicit', reason: null });
  assert.deepEqual(preference(true, true), { available: true, enabled: true, source: 'explicit', reason: null });
});
test('unsupported capability and malformed inputs stay unavailable', () => {
  assert.equal(preference(false, true).reason, 'unsupported');
  assert.equal(preference(false, 'false').reason, 'unsupported');
  for (const value of [undefined, null, 'true', 'false', 0, 1, {}, []]) {
    const result = preference(value, true);
    assert.equal(result.available, false);
    assert.equal(result.enabled, null);
    assert.equal(result.reason, 'unknown-capability');
  }
  for (const value of [null, 'false', 'true', 0, 1, {}, []]) {
    const result = preference(true, value);
    assert.equal(result.available, false);
    assert.equal(result.enabled, null);
    assert.equal(result.reason, 'invalid-preference');
  }
});
test('passive and non-Open actions never request automatic music, even activated', () => {
  for (const event of ['passive', 'timer', 'skip', 'direct-details', 'replay', 'manual-play', 'pause', undefined, null, {}]) {
    const result = intent(true, undefined, event, true, false);
    assert.equal(result.requestOnOpen, false);
    assert.equal(result.nextAttempted, false);
    assert.equal(result.reason, 'not-deliberate-open');
  }
});
test('deliberate Open requires explicitly verified activation', () => {
  for (const activation of [false, undefined, null, 'true', 1, {}]) {
    const result = intent(true, true, 'open', activation, false);
    assert.equal(result.requestOnOpen, false);
    assert.equal(result.nextAttempted, false);
    assert.equal(result.reason, 'activation-unverified');
  }
  const result = intent(true, undefined, 'open', true, false);
  assert.equal(result.requestOnOpen, true);
  assert.equal(result.nextAttempted, true);
  assert.equal(result.reason, 'eligible-open');
  assert.equal(intent(true, true, 'open', true, false).requestOnOpen, true);
});
test('owner-off and unavailable designs cannot request automatic music', () => {
  /** @type {Array<[unknown, unknown, string]>} */
  const cases = [[true, false, 'owner-off'], [false, true, 'unsupported'], [true, null, 'invalid-preference'], ['true', true, 'unknown-capability']];
  for (const [capability, choice, reason] of cases) {
    const result = intent(capability, choice, 'open', true, false);
    assert.equal(result.requestOnOpen, false);
    assert.equal(result.nextAttempted, false);
    assert.equal(result.reason, reason);
    assert.equal(intent(capability, choice, 'open', true, true).nextAttempted, true);
  }
});
test('qualifying first Open consumes its one automatic opportunity regardless of playback result', () => {
  const first = intent(true, true, 'open', true, false);
  assert.equal(first.requestOnOpen, true);
  for (const event of ['open', 'skip', 'replay', 'manual-play']) {
    const again = intent(true, true, event, true, first.nextAttempted);
    assert.equal(again.requestOnOpen, false);
    assert.equal(again.nextAttempted, true);
    assert.equal(again.reason, 'already-attempted');
  }
  assert.equal(intent(true, true, 'open', true, false).requestOnOpen, true);
});
test('malformed attempt state fails closed without a silent reset', () => {
  for (const value of [undefined, null, 'false', 0, 1, {}]) {
    const result = intent(true, true, 'open', true, value);
    assert.equal(result.requestOnOpen, false);
    assert.equal(result.nextAttempted, null);
    assert.equal(result.reason, 'invalid-attempt-state');
  }
});
