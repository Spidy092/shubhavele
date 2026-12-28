import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise the exact ordinary auxiliary wording projection, not a browser or save.
const component = readFileSync(new URL('../src/components/CustomerProof.astro', import.meta.url), 'utf8');
const begin = component.indexOf('      let value = active &&');
const finish = component.indexOf('      field.hidden = !value;', begin);
assert.ok(begin >= 0 && finish > begin, 'existing wording projection must be present');
const projection = component.slice(begin, finish + '      field.hidden = !value;'.length);
const renderField = new Function('active', 'input', 'key', 'field', 'HTMLInputElement', 'HTMLTextAreaElement', 'date', projection);
const warning = 'Enter a valid date with a four-digit year (0001–9999), or leave it blank.';
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });

class Input {
  constructor(value, valueAsDate = null, badInput = false) {
    this.value = value;
    this.valueAsDate = valueAsDate;
    this.validity = { badInput };
  }
}
class TextArea {
  constructor(value) { this.value = value; }
}
function render(input, key = 'eventDate', active = true) {
  const field = {};
  renderField(active, input, key, field, Input, TextArea, date);
  return field;
}

test('invalid ordinary date and incomplete native date cannot look like valid calendar wording', () => {
  for (const input of [
    new Input('10000-01-01', new Date('+010000-01-01T00:00:00Z')),
    new Input('0000-01-01', new Date('0000-01-01T00:00:00Z')),
    new Input('2027-02-29', new Date('2027-03-01T00:00:00Z')),
    new Input('', null, true),
  ]) assert.deepEqual(render(input), { textContent: warning, hidden: false });
});

test('valid leap date, blank recovery and ordinary non-date wording remain unchanged', () => {
  const leap = new Date('2028-02-29T00:00:00Z');
  assert.deepEqual(render(new Input('2028-02-29', leap)), { textContent: date.format(leap), hidden: false });
  assert.deepEqual(render(new Input('')), { textContent: '', hidden: true });
  assert.deepEqual(render(new Input('  Fictional event  '), 'title'), { textContent: 'Fictional event', hidden: false });
  assert.deepEqual(render(new TextArea('  Fictional description  '), 'description'), { textContent: 'Fictional description', hidden: false });
  assert.deepEqual(render(new Input('', null, true), 'eventDate', false), { textContent: '', hidden: true });
  assert.deepEqual(render(new Input('10000-01-01', new Date('+010000-01-01T00:00:00Z')), 'eventDate', false), { textContent: '', hidden: true });
});

test('native blank-date segment keyup refreshes wording without relying on input/change', () => {
  const start = component.indexOf("  draft.addEventListener('keyup', (event) => {");
  const end = component.indexOf('  });', start);
  assert.ok(start >= 0 && end > start, 'blank date keyup recovery must be mounted');
  const body = component.slice(start + "  draft.addEventListener('keyup', (event) => {".length, end);
  const handleKey = new Function('event', 'HTMLInputElement', 'refresh', body);
  let refreshes = 0;
  const refresh = () => { refreshes++; };
  const partial = new Input('', null, true);
  partial.name = 'eventDate';
  handleKey({ target: partial }, Input, refresh);
  assert.equal(refreshes, 1);
  partial.validity.badInput = false;
  handleKey({ target: partial }, Input, refresh);
  assert.equal(refreshes, 2);
  assert.deepEqual(render(partial), { textContent: '', hidden: true });
  partial.value = '2028-02-29';
  handleKey({ target: partial }, Input, refresh);
  const other = new Input('');
  other.name = 'title';
  handleKey({ target: other }, Input, refresh);
  handleKey({ target: new TextArea('') }, Input, refresh);
  assert.equal(refreshes, 2);
});
