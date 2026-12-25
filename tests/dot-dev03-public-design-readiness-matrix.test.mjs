import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const matrix = read('docs/phase0/evidence/dot-dev03-public-design-readiness-matrix-2026-12-26.md');
const registry = read('src/templates/shared/catalogue.ts');
const saveRegistry = read('src/lib/save-dates.ts');
const inviteIds = [...registry.match(/const sequence = \[[\s\S]*?\];/)[0].matchAll(/'([^']+)'/g)].map(m => m[1]);
const invites = inviteIds.map(id => ({ id, ...JSON.parse(read('src/templates/' + id + '/demo.json')) }));
const saveDates = [...saveRegistry.matchAll(/\{ id: '([^']+)', art: '[^']+', name: '([^']+)', category: '([^']+)'/g)]
  .map(m => ({ id: m[1], name: m[2], category: m[3] }));
const rows = matrix.split('\n').filter(line => /^\| \x60[a-z0-9-]+\x60 \|/.test(line))
  .map(line => line.trim().slice(1,-1).split('|').map(cell => cell.trim()));
const ids = rows.map(row => row[0].slice(1,-1));

test('frozen readiness inventory has exactly 29 invitation and 7 separate Save-the-Date names/categories', () => {
  assert.equal(invites.length,29);
  assert.equal(saveDates.length,7);
  assert.equal(rows.length,36);
  assert.equal(new Set(ids).size,36);
  assert.deepEqual(ids,[...invites,...saveDates].map(entry => entry.id));
  for (const [index,entry] of [...invites,...saveDates].entries()) {
    assert.equal(rows[index][1],entry.name);
    assert.equal(rows[index][2],entry.category);
  }
});

test('sample-editor source modes and Naadu device-local subset are not inflated', () => {
  assert.equal(rows.length,36);
  const bespoke = new Set(['deepotsav','ivory-editorial','midnight-groove']);
  const counts = { C:0, B:0, N:0 };
  for (const [index,entry] of invites.entries()) {
    const source = read('src/templates/' + entry.id + '/Invitation.astro');
    const conventional = /\bdata-edit-panel\b/.test(source) && /\bdata-edit\b/.test(source);
    const mode = conventional ? 'C' : bespoke.has(entry.id) ? 'B' : 'N';
    counts[mode]++;
    assert.match(rows[index][3],new RegExp('^' + mode + (entry.id === 'naadu' ? '\\+D;' : ';')));
  }
  assert.deepEqual(counts,{C:20,B:3,N:6});
  assert.equal(rows.filter(row => /^\w\+D;/.test(row[3])).length,1);
  assert.equal(rows.filter(row => /^S;/.test(row[3])).length,7);
});

test('every design remains acceptance-open and the evidence scopes are explicitly separate', () => {
  assert.equal(rows.length,36);
  assert.ok(rows.every(row => row.length === 8 && row[4] && row[5] && row[6] && row[7] === 'OPEN'));
  assert.match(matrix,/171\/171 requirements acceptance-open/);
  assert.match(matrix,/12\/29 invitation designs/);
  assert.match(matrix,/The other 17 were not observed by this live audit/);
  assert.match(matrix,/19\/19 bounded rendered observations/);
  assert.match(matrix,/55\/60 completed observations/);
  assert.match(matrix,/83\/84 groups/);
  assert.match(matrix,/deployed hash UNKNOWN/);
  assert.match(matrix,/Shared sample venue correction remains held\/unpublished/);
  assert.match(matrix,/#219 parent-first; #220\/#221 are intentional children/);
});
