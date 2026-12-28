import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registrationPresentationHeading,
  registrationFieldPresentation,
  registrationChoiceCaption,
  registrationValidationGuidance,
} from '../src/lib/admin-registration-presentation.mjs';

const FALLBACK = 'Check the values and try again.';

test('heading has whole-word wrapping metadata without splitting words', () => {
  assert.equal(registrationPresentationHeading.text, 'Registration drafts');
  assert.deepEqual(registrationPresentationHeading.style, {
    wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'none',
  });
});

test('technical amount captions use human-readable minor currency units', () => {
  assert.equal(registrationFieldPresentation('min ticket minor').label, 'Minimum ticket price (minor currency units)');
  assert.match(registrationFieldPresentation('max ticket minor').label, /maximum ticket price.*minor currency units/i);
  assert.match(registrationFieldPresentation('fee minor').label, /fee.*minor currency units/i);
  assert.match(registrationFieldPresentation('min ticket minor').help, /selected currency.*minor units/i);
});

test('technical time captions identify milliseconds and explain the time unit', () => {
  assert.equal(registrationFieldPresentation('reservation ttl ms').label, 'Reservation time limit (milliseconds)');
  assert.match(registrationFieldPresentation('max deadline horizon ms').label, /maximum deadline window.*milliseconds/i);
  assert.match(registrationFieldPresentation('reservation ttl ms').help, /1,000 ms = 1 second/);
});

test('choice captions are display-only for the observed enum values', () => {
  const original = Object.freeze(['organizer', 'per_ticket', 'unrecognized-choice', '']);
  assert.deepEqual(original.map(registrationChoiceCaption), ['Organizer', 'Per ticket', 'unrecognized-choice', '']);
  assert.deepEqual(original, ['organizer', 'per_ticket', 'unrecognized-choice', '']);
});

test('unmapped caption and choice values preserve false, zero, blank and missing distinctly', () => {
  for (const input of [false, 0, '', undefined, null, 'unrecognized-caption']) {
    assert.deepEqual(registrationFieldPresentation(input), {label: input});
    assert.equal(registrationChoiceCaption(input), input);
  }
});

test('only verified supplied named issues are described, in their supplied order', () => {
  const first = Object.freeze({label: 'min ticket minor', message: '  Enter a value.  '});
  const second = Object.freeze({label: 'reservation ttl ms', message: 'Confirm <duration>.'});
  const issues = Object.freeze([first, null, {label: '', message: 'unidentified'}, second]);
  assert.equal(registrationValidationGuidance(issues), 'Minimum ticket price (minor currency units): Enter a value.\nReservation time limit (milliseconds): Confirm <duration>.');
  assert.equal(first.message, '  Enter a value.  ');
  assert.equal(second.message, 'Confirm <duration>.');
});

test('absent, unknown-shaped or unnamed issues use the existing generic fallback', () => {
  for (const input of [undefined, null, [], {}, 'invalid', [null], [{message: 'unidentified'}], [{label: 'fee minor'}], [{label: '  ', message: 'unknown'}], [{label: 'fee minor', message: ' '}], [{label: 0, message: 'unknown'}]]) {
    assert.equal(registrationValidationGuidance(input), FALLBACK);
  }
});

test('repeated calls have no lasting output mutation or input side effects', () => {
  const result = registrationFieldPresentation('fee minor');
  const baseline = {...result};
  try { result.label = 'Changed'; } catch (error) { assert.ok(error instanceof TypeError); }
  assert.deepEqual(registrationFieldPresentation('fee minor'), baseline);
  const input = Object.freeze({label: 'fee minor', message: 'Check value.'});
  const issues = Object.freeze([input]);
  const initial = registrationValidationGuidance(issues);
  assert.equal(registrationValidationGuidance(issues), initial);
  assert.deepEqual(input, {label: 'fee minor', message: 'Check value.'});
});
