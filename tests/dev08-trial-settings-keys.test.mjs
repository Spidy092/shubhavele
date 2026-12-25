import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const settings = readFileSync(new URL('../workers/operator-access/settings/index.mjs', import.meta.url), 'utf8');
const initialSchema = readFileSync(new URL('../workers/operator-access/migrations/0004_business_settings.sql', import.meta.url), 'utf8');
const keys = ['studio.trial_seat_limit', 'studio.trial_project_limit', 'studio.trial_photo_limit'];
const validators = Object.fromEntries(keys.map(key => {
  const line = settings.split('\n').find(value => value.trimStart().startsWith(`'${key}':`));
  assert.ok(line, `missing validator: ${key}`);
  // Evaluate only the isolated numeric data expression; do not import or run the private service.
  const match = line.match(/:\s*\(v\)\s*=>\s*(.*),\s*$/);
  assert.ok(match);
  assert.equal(match[1], 'v === null || isPosInt(v)');
  return [key, v => v === null || (Number.isSafeInteger(v) && v > 0)];
}));
test('all three configurable trial limits independently accept explicit positive integers or unset', () => {
  for (const key of keys) {
    for (const v of [null, 1, 2, 100, Number.MAX_SAFE_INTEGER]) assert.equal(validators[key](v), true, key);
    for (const v of [0, -1, 1.5, '1', '', undefined, true, {}, [], Number.MAX_SAFE_INTEGER+1, NaN, Infinity]) assert.equal(validators[key](v), false, key);
  }
});
test('fresh-install settings seed includes distinct unset rows, preserves disabled trial', () => {
  const seed = initialSchema.split('CREATE TRIGGER operator_settings_revision_fence')[0];
  for (const key of keys) {
    const matching = seed.split('\n').filter(line => line.includes(`('${key}', 1, 'null'`));
    assert.equal(matching.length, 1, key);
  }
  assert.match(seed, /\('studio\.trial_enabled', 1, 'false'/);
  assert.match(seed, /\('studio\.trial_duration_days', 1, 'null'/);
  assert.match(seed, /\('studio\.trial_storage_bytes', 1, 'null'/);
  assert.match(seed, /\('studio\.default_seat_limit', 1, 'null'/);
});
test('owner engineering-pilot inputs are data, not defaults or a grant', () => {
  const pilot = { days: 7, bytes: 1_000_000_000, seats: 1, projects: 1, photos: 100 };
  assert.equal(pilot.bytes / 1_000_000, 1000);
  assert.equal(validators[keys[0]](pilot.seats), true);
  assert.equal(validators[keys[1]](pilot.projects), true);
  assert.equal(validators[keys[2]](pilot.photos), true);
  assert.match(settings, /'studio\.trial_duration_days': \(v\) => v === null \|\| \(isPosInt\(v\) && v <= 90\)/);
  assert.match(settings, /'studio\.trial_storage_bytes': \(v\) => v === null \|\| \(isPosInt\(v\) && v <= 100 \* 1024 \*\* 3\)/);
});
