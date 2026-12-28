import assert from 'node:assert/strict';
import test from 'node:test';
import {projectCustomerSuggestionStatus as project} from '../public/app/customer-suggestion-status.js';

const entry = reason => ({available: false, reason});
const marker = () => ({draftVersion: 3, purposes: {
  wording: entry('disabled'),
  translation: entry('settings-unavailable'),
  design: entry('policy-unavailable'),
}});

test('only fixed read-only labels are projected, in stable purpose order', () => {
  const input = marker();
  assert.deepEqual(project(input, 3), {
    heading: 'Optional suggestions',
    rows: [
      {label: 'Wording', status: 'Turned off'},
      {label: 'Translation', status: 'Availability couldn’t be checked'},
      {label: 'Design', status: 'Not available'},
    ],
  });
  assert.deepEqual(input, marker());
  project(input, 3).rows[0].status = 'Changed';
  assert.equal(project(input, 3).rows[0].status, 'Turned off');
  const reversed = {draftVersion: 3, purposes: {
    design: entry('settings-unavailable'), wording: entry('policy-unavailable'),
    translation: entry('disabled'),
  }};
  assert.deepEqual(project(reversed, 3).rows.map(x => x.status),
    ['Not available', 'Turned off', 'Availability couldn’t be checked']);
});

test('absent or stale marker has no visible projection', () => {
  for (const value of [undefined, null, false, [], {}, 'disabled']) assert.equal(project(value, 3), null);
  for (const version of [2, 4, 0, -1, 3.1, '3', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(project(marker(), version), null);
  }
  assert.equal(project({...marker(), draftVersion: '3'}, 3), null);
});

test('all three exact purposes required, never partial or inferred', () => {
  for (const key of ['wording', 'translation', 'design']) {
    const input = marker();
    delete input.purposes[key];
    assert.equal(project(input, 3), null);
  }
  for (const extra of [
    {...marker(), eligible: false},
    {...marker(), purposes: {...marker().purposes, image: entry('disabled')}},
    {...marker(), purposes: {...marker().purposes, design: {...entry('disabled'), provider: 'fictional'}}},
  ]) assert.equal(project(extra, 3), null);
});

test('available, unknown, arbitrary or ill-typed status cannot become a visible row', () => {
  for (const key of ['wording', 'translation', 'design']) {
    for (const invalid of [
      {available: true, reason: 'disabled'}, {available: 0, reason: 'disabled'},
      {available: false, reason: 'future-status'}, {available: false, reason: '<b>anything</b>'},
      {available: false, reason: '__proto__'}, {available: false, reason: 'constructor'},
      {available: false, reason: ['disabled']}, {available: false}, null,
    ]) {
      const input = marker();
      input.purposes[key] = invalid;
      assert.equal(project(input, 3), null);
    }
  }
});

test('requires own data fields and never invokes an accessor or inherited status', () => {
  let read = 0;
  const input = marker();
  Object.defineProperty(input.purposes.wording, 'reason', {enumerable: true, get() { read++; return 'disabled'; }});
  assert.equal(project(input, 3), null);
  assert.equal(read, 0);
  assert.equal(project(Object.create(marker()), 3), null);
  const symbol = marker();
  symbol[Symbol('unexpected')] = true;
  assert.equal(project(symbol, 3), null);
});
