import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPublicSampleReadiness } from '../src/lib/public-invitation-readiness.mjs';

const original = Object.freeze({ title: 'Example celebration', date: '2028-02-29T09:00', venue: 'Example hall' });
const run = (current, example = original) => projectPublicSampleReadiness({ original: example, current });
const states = result => result.fields.map(({ key, state }) => [key, state]);
const errors = result => result.fields.filter(({ state }) => state === 'error').map(({ key, message }) => [key, message]);
function shape(result) {
  assert.deepEqual(Object.keys(result).sort(), ['fields', 'status']);
  assert.deepEqual(result.fields.map(({ key }) => key), ['title', 'date', 'venue']);
  for (const field of result.fields) {
    assert.deepEqual(Object.keys(field).sort(), ['key', 'message', 'state']);
    assert.equal(typeof field.message, 'string');
  }
}

test('all actionable errors remain until individually corrected, optional venue may be blank', () => {
  const initial = Object.freeze({ title: ' ', date: '2027-02-29T09:00', venue: 'V'.repeat(161) });
  const originalSnapshot = JSON.stringify(original), initialSnapshot = JSON.stringify(initial);
  const title = Object.freeze({ ...initial, title: 'Fictional celebration' });
  const date = Object.freeze({ ...title, date: '2028-02-29T10:00' });
  const optionalVenue = Object.freeze({ ...date, venue: '  ' });
  const expectedErrors = [
    ['title', 'Enter names or an event title.'],
    ['date', 'Enter a valid date and time in India.'],
    ['venue', 'Use no more than 160 characters.'],
  ];
  const results = [initial, title, date, optionalVenue].map(value => run(value));
  for (const result of results) { assert.equal(result.status, 'checked'); shape(result); }
  assert.deepEqual(errors(results[0]), expectedErrors);
  assert.deepEqual(errors(results[1]), expectedErrors.slice(1));
  assert.deepEqual(errors(results[2]), expectedErrors.slice(2));
  assert.deepEqual(errors(results[3]), []);
  assert.deepEqual(states(results[0]), [['title','error'],['date','error'],['venue','error']]);
  assert.deepEqual(states(results[1]), [['title','checked-value'],['date','error'],['venue','error']]);
  assert.deepEqual(states(results[2]), [['title','checked-value'],['date','checked-value'],['venue','error']]);
  assert.deepEqual(states(results[3]), [['title','checked-value'],['date','checked-value'],['venue','optional-empty']]);
  assert.equal(JSON.stringify(original), originalSnapshot);
  assert.equal(JSON.stringify(initial), initialSnapshot);
});

test('same-as-example is exact normalized equality, not a generic placeholder or release rule', () => {
  const current = Object.freeze({ title: '  Example celebration  ', date: original.date, venue: ' Example hall ' });
  const result = run(current);
  assert.equal(result.status,'checked'); shape(result);
  assert.deepEqual(states(result), [['title','same-as-example'],['date','same-as-example'],['venue','same-as-example']]);
  const changed = run(Object.freeze({ ...current, title: 'example celebration', venue: '  ' }));
  assert.equal(changed.status,'checked');
  assert.deepEqual(states(changed), [['title','checked-value'],['date','same-as-example'],['venue','optional-empty']]);
  const originallyBlank = Object.freeze({ ...original, venue: '' });
  assert.deepEqual(states(run(originallyBlank,originallyBlank)), [['title','same-as-example'],['date','same-as-example'],['venue','optional-empty']]);
});

test('absent or malformed shape or invalid original is unknown, not a publication outcome', () => {
  for (const input of [
    undefined, null, {}, { original }, { current: original },
    { original, current: { ...original, date: 123 } },
    { original: { ...original, title: null }, current: original },
    { original: { ...original, date: '2027-02-29T09:00' }, current: original },
    { original, current: Object.create(original) },
  ]) {
    const result = projectPublicSampleReadiness(input);
    assert.equal(result.status,'unknown'); shape(result);
    assert.deepEqual(states(result), [['title','unknown'],['date','unknown'],['venue','unknown']]);
  }
});
