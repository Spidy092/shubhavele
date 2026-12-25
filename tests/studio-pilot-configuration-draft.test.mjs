import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { ownerPilotDraft, validatePilotDraft, projectPilotDraft, storageOnlyPlanningDraft } from '../tools/rehearsal/studio-pilot-configuration-draft.mjs';

test('explicit owner engineering values are exact decimal units and distinct quantities', () => {
  assert.deepEqual(ownerPilotDraft, {durationDays:7,storageBytes:1_000_000_000,photos:100,seats:1,projects:1});
  const p=projectPilotDraft(ownerPilotDraft);
  assert.equal(p.state,'engineering-draft-only');
  assert.equal(p.quantities[1].display,'1 GB');
  assert.deepEqual(p.quantities.map(x=>x.value),[7,1_000_000_000,100,1,1]);
  assert.deepEqual(p.existingSettingsCandidate,{'studio.trial_duration_days':7,'studio.trial_storage_bytes':1_000_000_000,'studio.trial_photo_limit':100,'studio.trial_seat_limit':1,'studio.trial_project_limit':1});
  assert.ok(!Object.hasOwn(p,'unresolvedDedicatedFields'));
  assert.ok(p.integrationPending.includes('Controller-approved versioned configuration integration'));
  assert.ok(!Object.hasOwn(p.existingSettingsCandidate,'studio.trial_enabled'));
  assert.ok(!Object.hasOwn(p.existingSettingsCandidate,'studio.default_seat_limit'));
});

test('configurable fictional alternative maps cleanly without changing the owner draft', () => {
  const input={durationDays:3,storageBytes:1_000_000_001,photos:12,seats:2,projects:4};
  const p=projectPilotDraft(input);
  assert.equal(p.quantities[1].display,'1.000000001 GB');
  assert.deepEqual(p.existingSettingsCandidate,{'studio.trial_duration_days':3,'studio.trial_storage_bytes':1_000_000_001,'studio.trial_photo_limit':12,'studio.trial_seat_limit':2,'studio.trial_project_limit':4});
  p.existingSettingsCandidate['studio.trial_seat_limit']=99;
  assert.equal(input.seats,2);
  assert.equal(ownerPilotDraft.seats,1);
});

test('unknown, missing or malformed quantities never become default/unlimited/rounded values', () => {
  for (const field of Object.keys(ownerPilotDraft)) for (const value of [null,undefined,0,-1,1.5,'1',true,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>validatePilotDraft({...ownerPilotDraft,[field]:value}),TypeError);
  }
  const missing={...ownerPilotDraft};delete missing.photos;
  for(const bad of [missing,null,[],{}, {...ownerPilotDraft,enabled:true},{...ownerPilotDraft,storageGB:1}]) assert.throws(()=>validatePilotDraft(bad),TypeError);
});

test('dated 24 Dec pilot storage estimates remain separate from unknown total', () => {
  const p=storageOnlyPlanningDraft(ownerPilotDraft);
  assert.deepEqual(p.basis,{snapshot:'2026-12-24',planningINRPerUSD:93,bytesPerGB:1_000_000_000,daysPerMonth:30,assumedFreeAllowance:0});
  assert.deepEqual(p.estimates.map(x=>x.displayINR),['₹0.33','₹0.40']);
  assert.equal(p.totalINR,null);
  assert.ok(p.unknownCostComponents.includes('requests'));
  assert.ok(p.unknownCostComponents.includes('compute/AI'));
  assert.match(p.caveat,/not an account invoice, current supplier quote or approved spend/);
});

test('same explicitly dated model reproduces historical 50/100/250 GB-month display without guessing other costs', () => {
  const estimates=gb=>storageOnlyPlanningDraft({...ownerPilotDraft,durationDays:30,storageBytes:gb*1_000_000_000}).estimates.map(x=>x.displayINR);
  assert.deepEqual(estimates(50),['₹69.75','₹86.03']);
  assert.deepEqual(estimates(100),['₹139.50','₹172.05']);
  assert.deepEqual(estimates(250),['₹348.75','₹430.13']);
});

test('zero-looking rounded display does not assert free cost, and large configured units retain exact arithmetic', () => {
  const tiny=storageOnlyPlanningDraft({...ownerPilotDraft,durationDays:1,storageBytes:1});
  assert.equal(tiny.estimates[0].displayINR,'₹0.00');
  assert.notEqual(tiny.estimates[0].exactINR.numerator,'0');
  assert.equal(tiny.totalINR,null);
  const big=storageOnlyPlanningDraft({...ownerPilotDraft,storageBytes:Number.MAX_SAFE_INTEGER,durationDays:Number.MAX_SAFE_INTEGER});
  assert.equal(big.estimates[0].exactINR.numerator,String(BigInt(Number.MAX_SAFE_INTEGER)**2n*1_395_000n));
  assert.equal(big.totalINR,null);
});

// Read the merged source schema as text only: no migration execution or settings operation.
test('candidate maps exactly the merged dedicated trial setting seed keys without toggle or generic seat', () => {
  const schema=readFileSync(new URL('../workers/operator-access/migrations/0004_business_settings.sql',import.meta.url),'utf8');
  const seeded=[...schema.matchAll(/\('(studio\.trial_[a-z_]+)', 1, 'null', /g)].map(m=>m[1]).sort();
  assert.deepEqual(seeded,['studio.trial_duration_days','studio.trial_photo_limit','studio.trial_project_limit','studio.trial_seat_limit','studio.trial_storage_bytes']);
  assert.deepEqual(Object.keys(projectPilotDraft(ownerPilotDraft).existingSettingsCandidate).sort(),seeded);
  assert.match(schema,/\('studio\.trial_enabled', 1, 'false', /);
  assert.match(schema,/\('studio\.default_seat_limit', 1, 'null', /);
});
