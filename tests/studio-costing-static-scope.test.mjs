import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Inspect copied original static source only. Never import the costing module,
// initialize its client or call a workspace/API/Worker.
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const fields=source.match(/const eventFields = \{[\s\S]*?\n\};/)?.[0];
const panel=source.match(/<section class="panel" aria-labelledby="events-title">[\s\S]*?<\/section>/)?.[0];
assert.ok(fields && panel);
const copy=panel.match(/<p class="hint" id="event-cost-basis">([^<]+)<\/p>/)?.[1] ?? '';

test('actual retention input label states whole months',()=>{
  assert.match(fields,/months: "Retention \(whole months\)"/);
});
test('existing event panel states the decimal GB basis',()=>{
  assert.match(copy,/decimal GB \(1 GB = 1,000,000,000 bytes\)/);
  assert.match(copy,/whole retention months/);
});
test('actual event panel separates seven-day engineering draft, not a one-month substitute',()=>{
  assert.match(copy,/7-day engineering pilot is a separate draft/);
  assert.match(copy,/cannot estimate that shorter term/);
  assert.match(copy,/Do not substitute one month/);
});
test('scope is entered usage and dated rates, not actual pilot allowance',()=>{
  assert.match(copy,/Draft pilot limits are not actual allowances/);
  assert.match(copy,/only the usage and dated rates you enter/);
});
test('scope copy is visible static markup in the existing event panel, not an invented route',()=>{
  assert.match(panel,/<p class="hint" id="event-cost-basis">[^<]+<\/p><div id="events"><\/div>/);
  assert.match(panel,/Enter additional usage after any allocated allowance/);
});
