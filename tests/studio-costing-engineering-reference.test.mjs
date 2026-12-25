import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {ownerPilotDraft,projectPilotDraft} from '../tools/rehearsal/studio-pilot-configuration-draft.mjs';

// Import only the existing dependency-free draft data projection. Read actual
// planner source as text and extract the pure display helper, never page/API/client.
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const helper=()=>{
  const start=source.indexOf('function engineeringPilotReferenceText('),end=source.indexOf('function page(path)',start);
  assert.ok(start>=0&&end>start,'existing planner must contain the pure reference display');
  return runInNewContext(source.slice(start,end)+'\nengineeringPilotReferenceText',{projectPilotDraft});
};
const panel=source.match(/<section class="panel" aria-labelledby="events-title">[\s\S]*?<\/section>/)?.[0];
assert.ok(panel);

test('actual planner source consumes existing read-only engineering draft projection',()=>{
  assert.ok(source.includes('import { ownerPilotDraft, projectPilotDraft } from "../../tools/rehearsal/studio-pilot-configuration-draft.mjs";'));
  assert.ok(panel.includes('<p class="hint" id="pilot-draft-reference">${engineeringPilotReferenceText(ownerPilotDraft)}</p>'));
});
test('exact local draft reference displays all five projected owner quantities and their limitations',()=>{
  const text=helper()(ownerPilotDraft);
  assert.match(text,/7 days · 1 GB \(decimal storage\) · 100 photos · 1 seat · 1 project/);
  for(const expected of ['not actual configured allowance','Current trial configuration, measured usage, exhaustion and expiry are not available','Event count does not determine seats or projects','does not activate access']) assert.ok(text.includes(expected),expected);
});
test('reference text consumes the explicit projection, not independently invented defaults',()=>{
  const alt={durationDays:4,storageBytes:1_000_000_001,photos:12,seats:2,projects:3};
  assert.match(helper()(alt),/4 days · 1\.000000001 GB \(decimal storage\) · 12 photos · 2 seats · 3 projects/);
  assert.throws(()=>helper()({...alt,photos:null}));
  assert.deepEqual(ownerPilotDraft,{durationDays:7,storageBytes:1_000_000_000,photos:100,seats:1,projects:1});
});
test('reference appears inside the original worksheet and retains existing planning caveats',()=>{
  assert.ok(panel.includes('id="pilot-draft-reference"'));
  assert.ok(panel.indexOf('id="pilot-draft-reference"')<panel.indexOf('id="event-cost-basis"'));
  assert.match(panel,/30-day planning month approximation, not calendar-month billing/);
  assert.match(panel,/only entered usage and dated rates/);
  assert.ok(source.indexOf('id="planner" hidden')<source.indexOf('id="pilot-draft-reference"'));
});
