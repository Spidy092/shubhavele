import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkRestoreEvidence,restoreInventoryRoles } from './restore-preflight.mjs';
import { buildRestoreInventory } from './restore-inventory.mjs';
import { checkRestoreIsolation } from './restore-isolation.mjs';

const cli=fileURLToPath(new URL('./restore-isolation.mjs',import.meta.url));
const run=input=>spawnSync(process.execPath,[cli],{input:JSON.stringify(input),encoding:'utf8'});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const createsGrant="CREATE TABLE grants(id TEXT PRIMARY KEY, allowed INTEGER NOT NULL CHECK(allowed IN (0,1)));";
const rows="INSERT INTO grants VALUES ('denied-fixture',1),('allowed-fixture',1);";

function createEvidence(dir,product,label){
  const scope={product,scopeRef:label+'-scope'};
  const source={groupRef:label+'-backup',snapshotRef:label+'-snapshot'};
  const target={groupRef:label+'-restore',routing:'isolated'};
  const roles=restoreInventoryRoles(product);
  for(const side of ['source','target']){
    for(const role of roles)mkdirSync(join(dir,label,side,role),{recursive:true});
  }
  const dbPath=(side)=>join(dir,label,side,'DB','fixture.sqlite');
  const snapshot=new DatabaseSync(dbPath('source'));
  try{snapshot.exec(createsGrant+rows);}finally{snapshot.close();}
  for(const role of roles.filter(role=>role!=='DB')){
    writeFileSync(join(dir,label,'source',role,'fixture.bin'),label+' synthetic '+role);
  }
  for(const role of roles){
    for(const key of readdirSync(join(dir,label,'source',role))){
      copyFileSync(join(dir,label,'source',role,key),join(dir,label,'target',role,key));
    }
  }
  const manifest=(side,role)=>readdirSync(join(dir,label,side,role)).map(key=>{
    const bytes=readFileSync(join(dir,label,side,role,key));
    return {key,bytes:bytes.byteLength,sha256:sha(bytes)};
  });
  // Measure matching copied bytes independently before applying later denials.
  const measured=buildRestoreInventory({scope,source,target,bindings:roles.map(role=>({
    role,sourceRef:label+'-source-'+role,targetRef:label+'-target-'+role,
    expected:manifest('source',role),observed:manifest('target',role).reverse(),
  }))});
  assert.equal(measured.status,'inventory-matches');
  assert.ok(measured.inventory.every(row=>row.expectedCount===1));

  // Independent fictional current control is outside both restored stores;
  // the initial copied backup still contains the now-revoked grant.
  const authority=new DatabaseSync(join(dir,label,'independent-control.sqlite'));
  const restored=new DatabaseSync(dbPath('target'));
  try{
    authority.exec(createsGrant+rows);
    authority.exec("UPDATE grants SET allowed=0 WHERE id='denied-fixture'");
    const denyRefs=authority.prepare('SELECT id FROM grants WHERE allowed=0 ORDER BY id').all().map(row=>row.id);
    const state=id=>restored.prepare('SELECT allowed FROM grants WHERE id=?').get(id)?.allowed;
    assert.equal(state('denied-fixture'),1);
    const appliedDenials=[];
    for(const ref of denyRefs){
      const result=restored.prepare('UPDATE grants SET allowed=0 WHERE id=?').run(ref);
      assert.equal(result.changes,1);
      appliedDenials.push(ref);
    }
    const currentDenials={scope,origin:'independent-current-control',observationRef:label+'-authority',
      barrierRef:label+'-barrier',coverage:'complete-through-barrier',denyRefs};
    const replay={scope,targetGroupRef:target.groupRef,observationRef:currentDenials.observationRef,
      barrierRef:currentDenials.barrierRef,appliedDenials};
    const checks={scope,targetGroupRef:target.groupRef,barrierRef:currentDenials.barrierRef,
      denied:denyRefs.map(ref=>({ref,result:state(ref)===0?'denied':'allowed'})),
      positiveControl:{ref:'allowed-fixture',result:state('allowed-fixture')===1?'allowed':'denied'}};
    return {scope,source,target,inventory:measured.inventory,currentDenials,replay,checks};
  }finally{restored.close();authority.close();}
}
function pair(t){
  const dir=mkdtempSync(join(tmpdir(),'shubhavele-product-isolation-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return {restores:[createEvidence(dir,'customer-invitations','customer-fixture'),
    createEvidence(dir,'photo-studio','studio-fixture')]};
}
const passesIndividually=input=>input.restores.every(record=>checkRestoreEvidence(record).status==='evidence-complete');
function assertPairBlocked(input,...codes){
  assert.equal(passesIndividually(input),true,'demonstrate why the per-product gate alone is insufficient');
  assert.deepEqual(checkRestoreIsolation(input),{status:'blocked',codes});
}

test('independently measured copied SQLite/object fixtures and replayed later denials pass only as evidence',t=>{
  const input=pair(t);
  assert.equal(passesIndividually(input),true);
  assert.deepEqual(checkRestoreIsolation(input),{status:'isolation-evidence-complete',codes:[]});
  input.restores.reverse();
  assert.deepEqual(checkRestoreIsolation(input),{status:'isolation-evidence-complete',codes:[]});
  const result=run(input);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),{status:'isolation-evidence-complete',codes:[]});
  assert.doesNotMatch(result.stdout,/customer-fixture|studio-fixture|allowed-fixture/);
});

test('cross-product binding reuse blocks individually valid evidence in all source and target directions',t=>{
  const input=pair(t), [customer,studio]=input.restores;
  for(const sourceOrTarget of ['sourceRef','targetRef']){
    for(const conflictingSide of ['sourceRef','targetRef']){
      const copy=structuredClone(input);
      copy.restores[1].inventory[0][conflictingSide]=customer.inventory[0][sourceOrTarget];
      assertPairBlocked(copy,'cross-product-binding-reuse');
    }
  }
  // Reuse can also occur between dissimilar roles, not only two DB bindings.
  studio.inventory[1].targetRef=customer.inventory[2].sourceRef;
  assertPairBlocked(input,'cross-product-binding-reuse');
});

test('cross-product backup, target and cross-direction group alias reuse blocks',t=>{
  const input=pair(t);
  for(const from of ['source','target']){
    for(const to of ['source','target']){
      const copy=structuredClone(input), [customer,studio]=copy.restores;
      studio[to].groupRef=customer[from].groupRef;
      for(const item of studio.inventory)item[to+'GroupRef']=studio[to].groupRef;
      if(to==='target'){
        studio.replay.targetGroupRef=studio.target.groupRef;
        studio.checks.targetGroupRef=studio.target.groupRef;
      }
      assertPairBlocked(copy,'cross-product-group-reuse');
    }
  }
  const [customer,studio]=input.restores;
  studio.source.groupRef=customer.source.groupRef;
  for(const item of studio.inventory)item.sourceGroupRef=studio.source.groupRef;
  studio.inventory[0].sourceRef=customer.inventory[1].sourceRef;
  assertPairBlocked(input,'cross-product-group-reuse','cross-product-binding-reuse');
});

test('missing, duplicated, unknown product or incomplete per-product evidence fails closed',t=>{
  const input=pair(t), [customer,studio]=input.restores;
  for(const invalid of [null,{},[],{restores:[customer]},
    {restores:[customer,customer]}, {restores:[customer,studio,studio]},
    {restores:[customer,{...studio,scope:{...studio.scope,product:'unknown-product'}}]}]){
    assert.deepEqual(checkRestoreIsolation(invalid),{status:'blocked',codes:['both-product-restores-required']});
  }
  const corrupt=structuredClone(input);
  corrupt.restores[1].inventory[1].observedDigest='0'.repeat(64);
  assert.ok(checkRestoreIsolation(corrupt).codes.includes('photo-studio:inventory-mismatch'));
  const missing=structuredClone(input);
  delete missing.restores[0].currentDenials;
  assert.ok(checkRestoreIsolation(missing).codes.includes('customer-invitations:current-denial-evidence-missing'));
  const blackout=structuredClone(input);
  blackout.restores[1].checks.positiveControl.result='denied';
  assert.ok(checkRestoreIsolation(blackout).codes.includes('photo-studio:positive-control-unverified'));
});

test('CLI exits nonzero on incomplete, alias-reused or malformed evidence without echoing raw references',t=>{
  const input=pair(t);
  input.restores[1].inventory[0].targetRef=input.restores[0].inventory[0].sourceRef;
  const alias=run(input);
  assert.equal(alias.status,1,alias.stderr);
  assert.deepEqual(JSON.parse(alias.stdout),{status:'blocked',codes:['cross-product-binding-reuse']});
  assert.doesNotMatch(alias.stdout,/customer-fixture|studio-fixture/);
  const malformed=spawnSync(process.execPath,[cli],{input:'not input data',encoding:'utf8'});
  assert.equal(malformed.status,1,malformed.stderr);
  assert.deepEqual(JSON.parse(malformed.stdout),{status:'blocked',codes:['invalid-isolation-evidence']});
});
