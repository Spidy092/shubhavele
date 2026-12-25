import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Load only exact pure data declarations before the existing trial-service
// functions. No service module/worker/settings handler import or execution.
const source=readFileSync(new URL('../workers/application/studio-trials.mjs',import.meta.url),'utf8');
const schema=readFileSync(new URL('../workers/operator-access/migrations/0004_business_settings.sql',import.meta.url),'utf8');
const validators=readFileSync(new URL('../workers/operator-access/settings/index.mjs',import.meta.url),'utf8');
const start=source.indexOf('const positiveSafeInteger ='),end=source.indexOf('// Internal helpers only:');
assert.ok(start>=0&&end>start);
const pure=source.slice(start,end).replace('export function normalizeStudioTrialPolicySnapshot','function normalizeStudioTrialPolicySnapshot');
const normalize=runInNewContext(pure+'\n typeof normalizeStudioTrialPolicySnapshot === "function" ? normalizeStudioTrialPolicySnapshot : null',Object.create(null));
const run=input=>{assert.equal(typeof normalize,'function','missing pure versioned trial policy contract');return JSON.parse(JSON.stringify(normalize(input)))};
const fields={
  enabled:'studio.trial_enabled',
  durationDays:'studio.trial_duration_days',
  storageBytes:'studio.trial_storage_bytes',
  photoLimit:'studio.trial_photo_limit',
  seatLimit:'studio.trial_seat_limit',
  projectLimit:'studio.trial_project_limit',
};
const limits={durationDays:7,storageBytes:1_000_000_000,photoLimit:100,seatLimit:1,projectLimit:1};
const now=1_766_707_200_000;
const create=(values={enabled:true,...limits})=>({observedAt:now,rows:Object.entries(fields).map(([field,key],i)=>({key,revision:i+1,value:values[field],recordedAt:now-i}))});
const invalid={ok:false,error:'invalid_trial_policy_snapshot'};

test('actual current SQL seed rows represent disabled and entirely unset trial configuration',()=>{
  const rows=[...schema.matchAll(/\('(studio\.trial_[a-z_]+)', (\d+), '([^']+)', 'owner-2026-12-25', '[^']+', NULL, (\d+)\)/g)].map(m=>({key:m[1],revision:Number(m[2]),value:JSON.parse(m[3]),recordedAt:Number(m[4])}));
  assert.deepEqual(rows.map(x=>x.key).sort(),Object.values(fields).sort());
  const result=run({observedAt:now,rows});
  assert.equal(result.configurationState,'disabled');
  assert.equal(result.snapshot.enabled,false);
  assert.deepEqual(result.snapshot.limits,Object.fromEntries(Object.keys(limits).map(key=>[key,null])));
  assert.equal(result.snapshot.sources.enabled.revision,1);
});

test('exact owner engineering values and version receipts normalize as data, not an access grant',()=>{
  const input=create();
  input.rows.reverse();
  const result=run(input);
  assert.equal(result.ok,true);
  assert.equal(result.configurationState,'configured');
  assert.deepEqual(result.snapshot.limits,limits);
  assert.equal(result.snapshot.enabled,true);
  assert.equal(result.snapshot.observedAt,now);
  for(const [field,key] of Object.entries(fields)){
    const row=input.rows.find(r=>r.key===key);
    assert.deepEqual(result.snapshot.sources[field],{key,revision:row.revision,recordedAt:row.recordedAt});
  }
  assert.deepEqual(Object.keys(result).sort(),['configurationState','ok','snapshot']);
  assert.deepEqual(Object.keys(result.snapshot).sort(),['enabled','limits','observedAt','sources']);
});

test('disabled configured values and enabled partial values never become default or authorized',()=>{
  const disabled=run(create({enabled:false,...limits}));
  assert.equal(disabled.configurationState,'disabled');
  assert.deepEqual(disabled.snapshot.limits,limits);
  const incomplete=run(create({enabled:true,...limits,photoLimit:null}));
  assert.equal(incomplete.configurationState,'incomplete');
  assert.equal(incomplete.snapshot.limits.photoLimit,null);
  assert.equal(incomplete.snapshot.limits.storageBytes,1_000_000_000);
});

test('missing, duplicate, foreign, extra or malformed rows fail closed',()=>{
  const mutations=[
    i=>i.rows.pop(),
    i=>i.rows[1]=i.rows[0],
    i=>i.rows[1].key='studio.default_seat_limit',
    i=>i.rows[1].key='previews.shared_limit',
    i=>i.rows.push({...i.rows[0]}),
    i=>delete i.rows[1],
    i=>i.rows[1].actor='not a policy field',
    i=>delete i.rows[1].value,
    i=>i.rows[1].key=3,
    i=>i.subject='not part of snapshot',
  ];
  for(const mutate of mutations){const i=create();mutate(i);assert.deepEqual(run(i),invalid);}
  for(const i of [null,[],{}, {observedAt:now,rows:null}])assert.deepEqual(run(i),invalid);
});

test('typed current row versions and as-of timestamps must be coherent, not fabricated recency',()=>{
  for(const revision of [0,-1,1.5,'1',null,undefined,Number.MAX_SAFE_INTEGER+1]){
    const i=create();i.rows[1].revision=revision;assert.deepEqual(run(i),invalid);
  }
  for(const t of [now+1,-1,1.5,'1',null,undefined,NaN,Infinity]){
    const i=create();i.rows[1].recordedAt=t;assert.deepEqual(run(i),invalid);
  }
  for(const t of [now-100,-1,1.5,'1',null,undefined,Infinity,8_640_000_000_000_001]){
    const i=create();i.observedAt=t;assert.deepEqual(run(i),invalid);
  }
  // Old but explicitly current adapter-provided revision is not assumed stale.
  const i=create();i.rows[1].recordedAt=1;assert.equal(run(i).configurationState,'configured');
});

test('limits follow exact existing settings bounds and byte-native semantics',()=>{
  assert.match(validators, /'studio\.trial_duration_days': \(v\) => v === null \|\| \(isPosInt\(v\) && v <= 90\)/);
  assert.match(validators, /'studio\.trial_storage_bytes': \(v\) => v === null \|\| \(isPosInt\(v\) && v <= 100 \* 1024 \*\* 3\)/);
  for(const field of ['photoLimit','seatLimit','projectLimit'])assert.ok(validators.includes("'"+fields[field]+"': (v) => v === null || isPosInt(v)"));
  for(const key of Object.keys(limits))for(const value of [0,-1,1.5,'7',false,undefined,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
    assert.deepEqual(run(create({enabled:true,...limits,[key]:value})),invalid);
  }
  for(const enabled of [null,undefined,'false',0,1])assert.deepEqual(run(create({enabled,...limits})),invalid);
  assert.deepEqual(run(create({enabled:true,...limits,durationDays:91})),invalid);
  assert.deepEqual(run(create({enabled:true,...limits,storageBytes:100*1024**3+1})),invalid);
  const exact=run(create({enabled:true,...limits,durationDays:90,storageBytes:100*1024**3,photoLimit:Number.MAX_SAFE_INTEGER}));
  assert.equal(exact.configurationState,'configured');
  assert.equal(exact.snapshot.limits.storageBytes,100*1024**3);
  assert.equal(run(create({enabled:true,...limits,storageBytes:1_000_000_001})).snapshot.limits.storageBytes,1_000_000_001);
});

test('snapshot retains exact source receipts and detached values, no generic seat or preview inference',()=>{
  const input=create();
  const result=run(input);
  input.rows[0].value=false;input.rows[1].revision=99;input.rows[2].value=1;
  assert.equal(result.snapshot.enabled,true);
  assert.equal(result.snapshot.sources.durationDays.revision,2);
  assert.equal(result.snapshot.limits.storageBytes,1_000_000_000);
  assert.deepEqual(Object.values(result.snapshot.sources).map(x=>x.key).sort(),Object.values(fields).sort());
});
