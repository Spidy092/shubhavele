import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Extract only the mock display formatter. Never import/initialize the UI module.
const source = readFileSync(new URL('./fixtures/price-admin/price-admin-ui.mjs', import.meta.url), 'utf8');
const begin = source.indexOf('const money=');
const end = source.indexOf('const parse=', begin);
assert.ok(begin >= 0 && end > begin);
const money = runInNewContext(source.slice(begin, end) + '\nmoney', Object.create(null));

test('fictional whole rupees and minor units use INR and Indian grouping', () => {
  assert.equal(money(1), '₹0.01');
  assert.equal(money(101), '₹1.01');
  assert.equal(money(123456789), '₹12,34,567.89');
});

test('explicit numeric zero remains visually distinct from missing data', () => {
  assert.equal(money(0), '₹0.00');
});

test('absent or coercible non-numeric values are not presented as a price', () => {
  for (const value of [null, undefined, '', '123', false, true, [], {}]) {
    assert.equal(money(value), 'Price unavailable');
  }
});

test('fractional, negative, nonfinite and unsafe paise do not appear as rounded prices', () => {
  for (const value of [1.5, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(money(value), 'Price unavailable');
  }
});

test('adjacent large synthetic safe-integer paise remain distinct, without rounding', () => {
  assert.equal(money(Number.MAX_SAFE_INTEGER - 1), '₹9,00,71,99,25,47,409.90');
  assert.equal(money(Number.MAX_SAFE_INTEGER), '₹9,00,71,99,25,47,409.91');
});
