import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkRestoreEvidence as check } from './restore-preflight.mjs';

function fixture(product='customer-invitations') {
  const scope={product,scopeRef:'fixture-scope'};
  const source={groupRef:'fixture-backup',snapshotRef:'fixture-snapshot'};
  const target={groupRef:'fixture-dry-run',routing:'isolated'};
  const keys=product==='customer-invitations' ? ['DB','DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'] : ['DB','PROOFS'];
  const inventory=keys.map((role,i)=>({
    role,scope,sourceGroupRef:source.groupRef,targetGroupRef:target.groupRef,snapshotRef:source.snapshotRef,
    sourceRef:'fixture-source-'+i,targetRef:'fixture-target-'+i,
    expectedCount:4,observedCount:4,expectedDigest:'a'.repeat(64),observedDigest:'a'.repeat(64),
  }));
  const currentDenials={
    scope,origin:'independent-current-control',observationRef:'fixture-current',barrierRef:'fixture-barrier',
    coverage:'complete-through-barrier',denyRefs:['fixture-revoked-actor','fixture-deleted-asset'],
  };
  const replay={
    scope,targetGroupRef:target.groupRef,observationRef:currentDenials.observationRef,
    barrierRef:currentDenials.barrierRef,appliedDenials:[...currentDenials.denyRefs].reverse(),
  };
  const checks={
    scope,targetGroupRef:target.groupRef,barrierRef:currentDenials.barrierRef,
    denied:currentDenials.denyRefs.map(ref=>({ref,result:'denied'})),
    positiveControl:{ref:'fixture-known-allowed',result:'allowed'},
  };
  return {scope,source,target,inventory,currentDenials,replay,checks};
}

const blocked = (value,...codes) => {
  const result=check(value);
  assert.equal(result.status,'blocked');
  for (const code of codes) assert.ok(result.codes.includes(code),JSON.stringify(result));
};

test('complete independently checked, scoped evidence is reviewable for each product without approving routing',()=>{
  for (const product of ['customer-invitations','photo-studio']) {
    assert.deepEqual(check(fixture(product)),{status:'evidence-complete',codes:[]});
  }
});

test('a mutually consistent old DB and object inventory alone is blocked',()=>{
  const onlyOldBackups=fixture();
  delete onlyOldBackups.currentDenials;
  delete onlyOldBackups.replay;
  delete onlyOldBackups.checks;
  blocked(onlyOldBackups,'current-denial-evidence-missing','denial-replay-incomplete','denial-parity-unverified');
  const copied=fixture();
  copied.currentDenials.observationRef=copied.source.snapshotRef;
  copied.replay.observationRef=copied.source.snapshotRef;
  blocked(copied,'current-denial-evidence-missing');
});

test('missing, wrong-product and crossed source/target bindings fail separately',()=>{
  const one=fixture(); one.inventory.pop(); blocked(one,'incomplete-inventory');
  const crossed=fixture('photo-studio'); crossed.inventory[1].role='PUBLISHED_HTML'; blocked(crossed,'incomplete-inventory');
  const mixed=fixture(); mixed.inventory[0].scope={...mixed.scope,scopeRef:'fixture-other-scope'};
  mixed.inventory[0].targetRef=mixed.inventory[1].sourceRef;
  blocked(mixed,'wrong-inventory-scope','bindings-not-distinct');
  const same=fixture(); same.target.groupRef=same.source.groupRef; blocked(same,'target-not-isolated');
  const routed=fixture(); routed.target.routing='active'; blocked(routed,'target-not-isolated');
});

test('an empty expected object inventory is distinct from changed contents or unknown counts',()=>{
  const f=fixture();
  f.inventory[1].expectedCount=f.inventory[1].observedCount=0;
  assert.equal(check(f).status,'evidence-complete');
  f.inventory[1].observedDigest='b'.repeat(64); blocked(f,'inventory-mismatch');
  const unknown=fixture(); delete unknown.inventory[1].expectedCount; blocked(unknown,'inventory-mismatch');
});

test('stale barrier, duplicate replay, missing denial or blanket denial cannot certify parity',()=>{
  const stale=fixture(); stale.replay.barrierRef='fixture-old'; blocked(stale,'denial-replay-incomplete');
  const duplicate=fixture(); duplicate.replay.appliedDenials.fill(duplicate.replay.appliedDenials[0]); blocked(duplicate,'denial-replay-incomplete');
  const leaked=fixture(); leaked.checks.denied[1].result='allowed'; blocked(leaked,'denial-parity-unverified');
  const blackout=fixture(); blackout.checks.positiveControl.result='denied'; blocked(blackout,'positive-control-unverified');
  const priorTarget=fixture(); priorTarget.checks.targetGroupRef=priorTarget.source.groupRef; blocked(priorTarget,'denial-parity-unverified');
});

test('only independently recorded empty denial set passes; omitted or malformed inputs stay blocked',()=>{
  const empty=fixture();
  empty.currentDenials.denyRefs=[];
  empty.replay.appliedDenials=[];
  empty.checks.denied=[];
  assert.equal(check(empty).status,'evidence-complete');
  delete empty.currentDenials.denyRefs;
  blocked(empty,'current-denial-evidence-missing');
  blocked([], 'invalid-scope');
  blocked(null, 'invalid-scope');
  const duplicate=fixture();
  duplicate.currentDenials.denyRefs.fill(duplicate.currentDenials.denyRefs[0]);
  blocked(duplicate,'current-denial-evidence-missing');
});

test('CLI exit status fails closed and prints codes without input references',()=>{
  const entry=fileURLToPath(new URL('./restore-preflight.mjs',import.meta.url));
  const good=spawnSync(process.execPath,[entry],{input:JSON.stringify(fixture()),encoding:'utf8'});
  assert.equal(good.status,0);
  assert.deepEqual(JSON.parse(good.stdout),{status:'evidence-complete',codes:[]});
  const noProof=fixture();delete noProof.currentDenials;
  for (const input of ['not a JSON record',JSON.stringify(noProof)]) {
    const fail=spawnSync(process.execPath,[entry],{input,encoding:'utf8'});
    assert.equal(fail.status,1);
    assert.equal(JSON.parse(fail.stdout).status,'blocked');
    assert.doesNotMatch(fail.stdout,/fixture-|not a JSON record/);
  }
});

test('legacy DB-and-HTML-only customer evidence is incomplete even with matching digests and denial probes',()=>{
 const legacy=fixture();
 legacy.inventory=legacy.inventory.filter(entry=>['DB','PUBLISHED_HTML'].includes(entry.role));
 blocked(legacy,'incomplete-inventory');
});

test('a measured inventory is required for each private and public media binding',()=>{
 for(const role of ['DRAFTS','PUBLIC_ASSETS']){
  const missing=fixture();
  missing.inventory=missing.inventory.filter(entry=>entry.role!==role);
  blocked(missing,'incomplete-inventory');
  const corrupted=fixture(),media=corrupted.inventory.find(entry=>entry.role===role);
  media.observedDigest='b'.repeat(64);
  blocked(corrupted,'inventory-mismatch');
  const empty=fixture(),measured=empty.inventory.find(entry=>entry.role===role);
  measured.expectedCount=measured.observedCount=0;
  assert.deepEqual(check(empty),{status:'evidence-complete',codes:[]});
 }
});

test('customer inventory scope agrees with the checked local application binding manifest',()=>{
 const toml=readFileSync(new URL('../../workers/application/wrangler.toml',import.meta.url),'utf8');
 const blocks=toml.split(/^(\[\[[^\]]+\]\]|\[[^\]]+\])[^\S\r\n]*$/m);
 const currentBindings=[];
 for(let n=1;n<blocks.length;n+=2)if(['[[d1_databases]]','[[r2_buckets]]'].includes(blocks[n])){
  const match=/^binding\s*=\s*"([A-Z_]+)"/m.exec(blocks[n+1]);
  assert.ok(match,'Every in-scope storage block needs a binding name');
  currentBindings.push(match[1]);
 }
 assert.deepEqual(new Set(currentBindings),new Set(fixture().inventory.map(e=>e.role)));
});
