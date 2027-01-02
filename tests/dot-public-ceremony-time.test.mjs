import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pairedPublicCeremonyField, validatePublicCeremonyDateTime } from '../src/templates/shared/public-ceremony-time.ts';

const day = '2028-02-29';
test('native minute-equivalent strings preserve the exact fictional ceremony time', () => {
  for (const rawTime of ['17:45','17:45:00','17:45:00.0','17:45:00.00','17:45:00.000','00:00:00','12:00:00']) {
    const time = rawTime.slice(0,5);
    assert.deepEqual(validatePublicCeremonyDateTime(day, rawTime), {
      time, instant: day + 'T' + time + ':00+05:30', dayError: '', timeError: '',
    });
  }
});
test('unsupported subminute or malformed values identify the time field only', () => {
  for (const rawTime of ['', '17:45:30', '17:45:00.001', '17:45:00.0000', '17:45:00.', '24:00', '17:60', '17:45:0','17:45\n',' 17:45']) {
    const result = validatePublicCeremonyDateTime(day, rawTime);
    assert.equal(result.instant, undefined, rawTime);
    assert.equal(result.time, undefined, rawTime);
    assert.equal(result.dayError, '', rawTime);
    assert.match(result.timeError, /valid time/);
  }
});
test('invalid calendar dates identify date separately and never yield a fallback instant', () => {
  for (const invalid of ['2027-02-29','2028-02-31','0000-01-01','not-a-date']) {
    const dateOnly = validatePublicCeremonyDateTime(invalid, '17:45');
    assert.equal(dateOnly.instant, undefined);
    assert.match(dateOnly.dayError, /valid date/);
    assert.equal(dateOnly.timeError, '');
    const both = validatePublicCeremonyDateTime(invalid, '');
    assert.equal(both.instant, undefined);
    assert.match(both.dayError, /valid date/);
    assert.match(both.timeError, /valid time/);
  }
  assert.equal(validatePublicCeremonyDateTime(day, '17:46').instant, day + 'T17:46:00+05:30');
});
test('historical date roundtrip preserves the original IST behavior', () => {
  const midnight = validatePublicCeremonyDateTime('1900-01-01','00:00');
  assert.equal(midnight.instant, undefined);
  assert.match(midnight.dayError, /valid date/);
  assert.equal(midnight.timeError, '');
  assert.equal(validatePublicCeremonyDateTime('1900-01-01','12:00:00').instant,'1900-01-01T12:00:00+05:30');
});
test('paired error clearing is restricted to the same existing event', () => {
  assert.equal(pairedPublicCeremonyField('date-0', 3), 'time-0');
  assert.equal(pairedPublicCeremonyField('time-2', 3), 'date-2');
  for (const name of ['venue-0','dress-0','first','date-3','time-99','date-01','time--1','time-1.5','time-99999999999999999','time-1\n']) {
    assert.equal(pairedPublicCeremonyField(name, 3), undefined, name);
  }
});
test('both ordinary preview editors use field-specific validation and retain atomic render guard', () => {
  for (const design of ['ivory-editorial','deepotsav']) {
    const source = readFileSync(new URL('../src/templates/' + design + '/personalization.ts', import.meta.url), 'utf8');
    assert.match(source, /validatePublicCeremonyDateTime\(day, timeInput\.value\)/);
    assert.match(source, /dayInput\.setCustomValidity\(dayError\);\s*timeInput\.setCustomValidity\(timeError\);/);
    assert.match(source, /return instant && time !== undefined && venue !== undefined && dress !== undefined/);
    assert.match(source, /pairedPublicCeremonyField\(event\.target\.name, schedule\.length\)/);
    assert.match(source, /if \(paired\) field\(paired\)\.setCustomValidity\(''\)/);
    assert.match(source, /if \(!\(report \? form!\.reportValidity\(\) : fields\.every\(input => input\.validity\.valid\)\) \|\| first === undefined \|\| second === undefined \|\| events\.some\(event => !event\)\) return;/);
    assert.match(source, /try \{ edition = read\(\); \}\s*finally \{ reporting = false; \}\s*if \(!edition\) \{[\s\S]*?return;\s*\}\s*clearFeedback\(\);\s*render\(edition\);/);
  }
});
