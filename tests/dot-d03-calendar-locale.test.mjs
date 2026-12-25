import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { buildICS } from '../src/templates/shared/ics.ts';

const fixture = {
  id: 'synthetic-locale-fixture',
  title: 'ಕಾವ್ಯ ಮತ್ತು ಅರುಣ • कविता और अरुण',
  description: 'ಕನ್ನಡ, विवरण; line one\\path\n' + 'ಕನ್ನಡ हिन्दी 🎉 '.repeat(20),
  venue: 'ಕಲ್ಪಿತ ಸ್ಥಳ',
  city: 'नमूना नगर',
  date: '2027-03-21T00:30:00+05:30',
  endDate: '2027-03-21T02:00:00+05:30',
  category: 'celebration',
  appendWedding: false,
};

function unfold(text) {
  return text.replace(/\r\n[ \t]/g, '').split('\r\n');
}
function calendarEscape(text) {
  return text.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, '\\$&');
}

test('mixed-script calendar text round-trips through UTF-8 folding and escaping', () => {
  const output = buildICS(fixture);
  for (const line of output.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'calendar physical line <= 75 UTF-8 octets');
    assert.equal(Buffer.from(line, 'utf8').toString('utf8'), line, 'no split surrogate');
  }
  assert.ok(output.includes('\r\n '), 'long values fold');
  const lines = unfold(output);
  assert.ok(lines.includes('SUMMARY:' + fixture.title));
  assert.ok(lines.includes('DESCRIPTION:' + calendarEscape(fixture.description)));
  assert.ok(lines.includes('LOCATION:' + calendarEscape(fixture.venue + ', ' + fixture.city)));
  assert.equal(lines.filter(line => line.startsWith('SUMMARY:')).length, 1);
  assert.ok(!lines.some(line => line.includes('\uFFFD')));
});

test('explicit function offsets produce the same canonical UTC values in different process timezones', () => {
  const input = JSON.stringify(fixture);
  const source = `import { buildICS } from ${JSON.stringify(new URL('../src/templates/shared/ics.ts', import.meta.url).href)}; console.log(buildICS(${input}));`;
  for (const TZ of ['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Auckland']) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
      env: { ...process.env, TZ }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    const lines = unfold(result.stdout);
    assert.ok(lines.includes('DTSTART:20270320T190000Z'), TZ);
    assert.ok(lines.includes('DTEND:20270320T203000Z'), TZ);
  }
});

test('a single explicitly timed ceremony does not acquire an invented end or duration', () => {
  const { endDate, ...single } = fixture;
  const lines = unfold(buildICS(single));
  assert.ok(lines.includes('DTSTART:20270320T190000Z'));
  assert.ok(!lines.some(line => /^(DTEND|DURATION):/.test(line)));
  assert.ok(lines.includes('PRODID:-//Shubhavele//Invitation//EN'));
});

test('legacy wedding suffix and existing timed semantics remain unchanged', () => {
  const lines = unfold(buildICS({ ...fixture, category: 'wedding', appendWedding: true }));
  assert.ok(lines.includes('PRODID:-//Shubhavele//Wedding Invitation//EN'));
  assert.ok(lines.includes('SUMMARY:' + fixture.title + ' wedding'));
  assert.ok(lines.includes('DTSTART:20270320T190000Z'));
});
