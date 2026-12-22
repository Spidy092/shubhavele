import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {copyFileSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkRestoreEvidence,restoreInventoryRoles} from './restore-preflight.mjs';
import {buildRestoreInventory} from './restore-inventory.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const command=fileURLToPath(new URL('./restore-inventory.mjs',import.meta.url));
const run=input=>spawnSync(process.execPath,[command],{input:JSON.stringify(input),encoding:'utf8'});
const scope={product:'customer-invitations',scopeRef:'fixture-project'};
const source={groupRef:'fixture-source',snapshotRef:'fixture-snapshot'};
const target={groupRef:'fixture-isolated',routing:'isolated'};
const roles=restoreInventoryRoles(scope.product);
function envelope(entries){
 return {scope,source,target,bindings:roles.map((role,i)=>({
  role,sourceRef:'fixture-source-'+i,targetRef:'fixture-target-'+i,...entries(role)
 }))};
}

test('CLI produces actual scoped counts/digests from a disposable SQLite copy and object files, not current denial assertions',t=>{
 const dir=mkdtempSync(join(tmpdir(),'shubhavele-inventory-fixture-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const sides=['source','target'];
 for(const side of sides)for(const role of roles)mkdirSync(join(dir,side,role),{recursive:true});
 const fixtureSql=join(dir,'source','DB','fictional.sqlite'),db=new DatabaseSync(fixtureSql);
 db.exec("CREATE TABLE fixture (id TEXT PRIMARY KEY); INSERT INTO fixture VALUES ('synthetic-1')");
 db.close();
 for(const [role,objects] of Object.entries({
  DRAFTS:{'private-fictional-upload.png':'Only synthetic preview bytes','second.png':'Another fake file'},
  PUBLISHED_HTML:{'fixture.html':'<!doctype html><title>Fictional invitation only</title>'},
  PUBLIC_ASSETS:{'guest-fictional-copy.png':'Only synthetic guest bytes'},
 }))for(const [key,bytes] of Object.entries(objects))writeFileSync(join(dir,'source',role,key),bytes);
 for(const role of roles)for(const key of readdirSync(join(dir,'source',role)))
  copyFileSync(join(dir,'source',role,key),join(dir,'target',role,key));
 function manifest(side,role){
  return readdirSync(join(dir,side,role)).map(key=>{
   const raw=readFileSync(join(dir,side,role,key));
   return {key,bytes:raw.byteLength,sha256:sha(raw)};
  });
 }
 const input=()=>envelope(role=>({expected:manifest('source',role),observed:manifest('target',role).reverse()}));
 let commandResult=run(input());
 assert.equal(commandResult.status,0,commandResult.stdout+commandResult.stderr);
 const matching=JSON.parse(commandResult.stdout);
 assert.equal(matching.status,'inventory-matches');
 assert.deepEqual(matching.inventory.map(x=>x.expectedCount),[1,2,1,1]);
 assert.doesNotMatch(commandResult.stdout,/fictional-upload|guest-fictional-copy|Only synthetic|\.sqlite/);
 const gate=checkRestoreEvidence({scope,source,target,inventory:matching.inventory});
 assert.equal(gate.status,'blocked');
 assert.ok(gate.codes.includes('current-denial-evidence-missing'));
 assert.ok(!gate.codes.includes('inventory-mismatch'));
 renameSync(join(dir,'target','PUBLIC_ASSETS','guest-fictional-copy.png'),join(dir,'target','PUBLIC_ASSETS','wrong.png'));
 commandResult=run(input());
 assert.equal(commandResult.status,1);
 const changed=JSON.parse(commandResult.stdout);
 assert.equal(changed.status,'inventory-mismatch');
 assert.deepEqual(changed.mismatchRoles,['PUBLIC_ASSETS']);
 assert.ok(checkRestoreEvidence({scope,source,target,inventory:changed.inventory}).codes.includes('inventory-mismatch'));
});

test('same counts and names do not conceal corrupt bytes, missing arrays, duplicate keys or wrong product bindings',()=>{
 const entry={key:'sample.webp',bytes:12,sha256:'b'.repeat(64)};
 const records=()=>envelope(()=>({expected:[entry],observed:[entry]}));
 const corrupt=records();
 corrupt.bindings[1].observed=[{...entry,sha256:'a'.repeat(64)}];
 assert.deepEqual(buildRestoreInventory(corrupt).mismatchRoles,['DRAFTS']);
 const absent=records();
 absent.bindings[1].observed=null;
 assert.deepEqual(buildRestoreInventory(absent),{status:'blocked',codes:['inventory-entries-required']});
 const dup=records();
 dup.bindings[1].observed=[entry,entry];
 assert.deepEqual(buildRestoreInventory(dup),{status:'blocked',codes:['duplicate-inventory-key']});
 const wrong=records();
 wrong.bindings[1].role='PROOFS';
 assert.deepEqual(buildRestoreInventory(wrong),{status:'blocked',codes:['incomplete-inventory']});
 const alias=records();
 alias.bindings[1].targetRef=alias.bindings[2].sourceRef;
 assert.deepEqual(buildRestoreInventory(alias),{status:'blocked',codes:['bindings-not-distinct']});
 assert.equal(run(wrong).status,1);
});

test('an explicitly measured empty Studio inventory stays separate and raw object keys are not normalized',()=>{
 const rows=[{role:'DB',sourceRef:'source-db',targetRef:'target-db',expected:[],observed:[]},
  {role:'PROOFS',sourceRef:'source-proofs',targetRef:'target-proofs',expected:[],observed:[]}];
 const studio={scope:{product:'photo-studio',scopeRef:'studio-fixture'},source,target,bindings:rows};
 const empty=buildRestoreInventory(studio);
 assert.equal(empty.status,'inventory-matches');
 assert.deepEqual(empty.inventory.map(row=>[row.role,row.expectedCount]),[['DB',0],['PROOFS',0]]);
 const accent={key:'caf\u00e9.png',bytes:20,sha256:'a'.repeat(64)};
 rows[1].expected=[accent];rows[1].observed=[{...accent,key:'cafe\u0301.png'}];
 const renamed=buildRestoreInventory(studio);
 assert.equal(renamed.status,'inventory-mismatch');
 assert.deepEqual(renamed.mismatchRoles,['PROOFS']);
});
