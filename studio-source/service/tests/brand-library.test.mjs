import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createBrandLibrary,syntheticBrandToken} from '../brand-library.mjs';
const glyph={mark:'disc',tone:'gold',weight:2},glyph2={mark:'diamond',tone:'ink',weight:3};
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'brand-test-')),path=join(dir,'brand.sqlite'),db=new DatabaseSync(path),second=new DatabaseSync(path);
 t.after(()=>{second.close();db.close();rmSync(dir,{recursive:true,force:true})});for(const c of [db,second])c.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=0');
 db.exec(readFileSync(new URL('../review-schema/brand-library.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO bl_asset(studio,asset) VALUES(11,1),(22,1),(11,2); INSERT INTO bl_project(studio,project) VALUES(11,100),(11,200),(22,300);");
 // Private source data stands in for records a real client project may keep. It is
 // intentionally outside the reusable library schema and is never copied or queried.
 db.exec(`CREATE TABLE private_source(studio INTEGER,project INTEGER,data TEXT);
 INSERT INTO private_source VALUES(11,100,'private-photo;old-client-link;old-event-key;consent;guest-pass;face-index;private-wholesale'),
 (11,200,'target-independent-contact;target-separate-ids');`);
 const clock={value:50};
 const resolveIdentity=async session=>session==='verified-test'?{subject:7,verified:true}:session==='another'?{subject:18,verified:true}:{subject:7,verified:false};
 const api=createBrandLibrary({db,resolveIdentity,now:()=>clock.value});
 const api2=createBrandLibrary({db:second,resolveIdentity,now:()=>clock.value});
 const call=(name,options={},svc=api)=>svc[name]({session:'verified-test',studio:11,project:100,...options});
 function grant(operation,project=100,{studio=11,subject=7,start=1,end=100}={}){db.prepare('INSERT INTO bl_authority VALUES(?,?,?,?,?,?,0)').run(studio,project,subject,operation,start,end);}
 function intake(recipe,asset=1,studio=11){db.prepare('INSERT INTO bl_intake VALUES(?,?,?,?,?,0)').run(studio,asset,syntheticBrandToken(recipe).digest,1,100);}
 function right(purpose,{project=100,studio=11,asset=1,version=1,start=1,end=100}={}){db.prepare('INSERT INTO bl_right VALUES(?,?,?,?,?,?,?,0)').run(studio,project,asset,version,purpose,start,end);}
 async function register(recipe,expectedVersion=0,asset=1){intake(recipe,asset);return call('registerVersion',{project:0,asset,expectedVersion,recipe});}
 async function setupSource(){grant('brand.version.write',0);grant('brand.pin.write');grant('brand.freeze');grant('brand.receipt.read');assert.equal((await register(glyph)).status,201);right('draft');assert.equal((await call('setPin',{asset:1,version:1,slot:1,expectedRevision:1})).status,200);assert.equal((await call('freezeDependencyReceipt',{expectedRevision:2})).status,201);}
 return {db,second,clock,call,grant,intake,right,register,setupSource,api2};
}
test('a verified identity alone grants no access; list is limited to current permitted studio/project/asset versions',async t=>{
 const {call,grant,register,right,db}=fixture(t);assert.equal((await call('listReusable')).status,404);grant('brand.version.write',0);grant('brand.list');grant('brand.list',300,{studio:22});
 assert.equal((await register(glyph)).status,201);right('draft');
 const other=syntheticBrandToken(glyph2);db.prepare('INSERT INTO bl_version VALUES(22,1,1,?,?,1)').run(other.digest,other.recipe);right('draft',{project:300,studio:22});
 const listed=(await call('listReusable')).body;assert.deepEqual(listed,{versions:[{asset:1,version:1,digest:syntheticBrandToken(glyph).digest}]});
 assert.equal((await call('listReusable',{project:200})).status,404);assert.equal((await call('listReusable',{studio:22})).status,404);
 assert.equal((await call('listReusable',{session:'guest-pass'})).status,404);assert.equal((await call('listReusable',{subject:7,session:'another'})).status,404);
});
test('intake permission is separate from write; rejects personal data, URLs, arbitrary bytes and stale revision',async t=>{
 const {call,grant,intake,db}=fixture(t);grant('brand.version.write',0);const args={asset:1,project:0,expectedVersion:0,recipe:glyph};
 assert.equal((await call('registerVersion',args)).status,409);intake(glyph);
 for(const recipe of [{...glyph,source:'private/photo.jpg'},{...glyph,tone:'https://client.invalid'},{...glyph,mark:'client-name'},{...glyph,weight:Infinity}]){
 assert.equal((await call('registerVersion',{...args,recipe})).status,422);}
 assert.equal((await call('registerVersion',args)).status,201);assert.equal((await call('registerVersion',args)).status,409);
 assert.equal(db.prepare('SELECT count(*) AS n FROM bl_version').get().n,1);
});
test('version update freezes old digest; retirement prevents new pins yet historical exact dependency remains, physical delete denied',async t=>{
 const {call,setupSource,register,right,grant,db}=fixture(t);await setupSource();grant('brand.retire',0);grant('brand.list');
 const oldDigest=syntheticBrandToken(glyph).digest;const newer=await register(glyph2,1);
 assert.equal(newer.status,201);right('draft',{version:2});
 assert.deepEqual((await call('inspectReceipt',{revision:2})).body.pins,[{slot:1,asset:1,version:1,digest:oldDigest,eligibleForNewDraft:true}]);
 assert.equal((await call('setPin',{asset:1,version:2,slot:1,expectedRevision:2})).status,200);
 assert.equal((await call('freezeDependencyReceipt',{expectedRevision:3})).status,201);
 assert.equal((await call('retireAsset',{project:0,asset:1})).status,200);
 assert.equal((await call('setPin',{asset:1,version:2,slot:2,expectedRevision:3})).status,409);assert.deepEqual((await call('listReusable')).body.versions,[]);
 assert.equal((await call('inspectReceipt',{revision:2})).body.pins[0].digest,oldDigest);
 assert.equal((await call('inspectReceipt',{revision:2})).body.pins[0].eligibleForNewDraft,false);
 assert.equal((await call('inspectReceipt',{revision:3})).body.pins[0].version,2);
 assert.throws(()=>db.exec('DELETE FROM bl_version WHERE studio=11 AND asset=1 AND version=1'),/FOREIGN KEY/);
 assert.throws(()=>db.exec('UPDATE bl_version SET recipe=recipe'),/Immutable/);
 assert.throws(()=>db.exec('DELETE FROM bl_frozen_pin'),/retained/);
 assert.throws(()=>db.exec('UPDATE bl_asset SET retired=0 WHERE studio=11 AND asset=1'),/Retirement/);
});
test('brand-only clone requires source and destination scopes, exact source receipt and two separate content permissions; no client data/links/grants copied',async t=>{
 const {setupSource,call,grant,right,db}=fixture(t);await setupSource();grant('brand.clone.into',200);
 const req={project:200,sourceProject:100,sourceRevision:2,expectedRevision:1};
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,404);grant('brand.clone.from');
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);right('draft',{project:200});
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);right('reuse-source');
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',{...req,sourceRevision:99})).status,404);
 const before=db.prepare('SELECT * FROM private_source ORDER BY project').all();const grants=db.prepare('SELECT * FROM bl_authority ORDER BY studio,project,subject,operation').all();
 const r=await call('cloneBrandPinsIntoEmptyProject',req);assert.equal(r.status,200);assert.deepEqual(r.body,{revision:2,state:'brand-only-draft',dependencyCount:1});
 assert.deepEqual(db.prepare('SELECT * FROM private_source ORDER BY project').all(),before);
 assert.deepEqual(db.prepare('SELECT * FROM bl_authority ORDER BY studio,project,subject,operation').all(),grants);
 assert.deepEqual({...db.prepare('SELECT slot,asset,version FROM bl_pin WHERE project=200').get()},{slot:1,asset:1,version:1});
 assert.deepEqual(db.prepare('SELECT * FROM bl_frozen WHERE project=200').all(),[]);
 assert(!/private-photo|old-client-link|event-key|consent|face-index|guest-pass/.test(JSON.stringify(r)));
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);
});
test('revocation and expiry block new clone/freeze/export and receipt access; explicit synthetic export right is distinct',async t=>{
 const {setupSource,call,grant,right,clock,db}=fixture(t);await setupSource();grant('brand.token.export');grant('brand.clone.from');grant('brand.clone.into',200);
 right('reuse-source');right('draft',{project:200});const exp={asset:1,version:1};
 assert.equal((await call('exportSyntheticToken',exp)).status,409);right('export-synthetic-token',{end:60});
 assert.deepEqual((await call('exportSyntheticToken',exp)).body,{type:'synthetic-mark-v1',digest:syntheticBrandToken(glyph).digest,token:glyph});
 clock.value=60;assert.equal((await call('exportSyntheticToken',exp)).status,409);
 db.exec("UPDATE bl_right SET revoked=1 WHERE project=200 AND purpose='draft'");
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',{project:200,sourceProject:100,sourceRevision:2,expectedRevision:1})).status,409);
 db.exec("UPDATE bl_right SET revoked=1 WHERE project=100 AND purpose='draft'");
 assert.equal((await call('freezeDependencyReceipt',{expectedRevision:2})).status,409);
 assert.equal((await call('inspectReceipt',{revision:2})).body.pins[0].eligibleForNewDraft,false);
 db.exec("UPDATE bl_authority SET revoked=1 WHERE operation='brand.receipt.read'");
 assert.equal((await call('inspectReceipt',{revision:2})).status,404);
});
test('two connections cannot acknowledge stale edits; failed pin/freeze write rolls back and may resume',async t=>{
 const {setupSource,call,db,second,api2}=fixture(t);await setupSource();
 const arg={asset:1,version:1,slot:2,expectedRevision:2};
 second.exec('BEGIN IMMEDIATE');assert.equal((await call('setPin',arg)).status,503);second.exec('ROLLBACK');
 const results=await Promise.all([call('setPin',arg),call('setPin',{...arg,slot:3},api2)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal(db.prepare('SELECT revision FROM bl_project WHERE studio=11 AND project=100').get().revision,3);
 db.exec("CREATE TRIGGER fail_freeze BEFORE INSERT ON bl_frozen_pin WHEN NEW.revision=3 BEGIN SELECT RAISE(ABORT,'fixture injected'); END");
 assert.equal((await call('freezeDependencyReceipt',{expectedRevision:3})).status,503);
 assert.equal(db.prepare('SELECT count(*) AS n FROM bl_frozen WHERE revision=3').get().n,0);
 db.exec('DROP TRIGGER fail_freeze');assert.equal((await call('freezeDependencyReceipt',{expectedRevision:3})).status,201);
});
test('retired source asset or wrong destination version cannot be carried into new work; old proof retains exact references',async t=>{
 const {setupSource,call,grant,right,register}=fixture(t);await setupSource();grant('brand.clone.from');grant('brand.clone.into',200);grant('brand.retire',0);
 right('reuse-source');await register(glyph2,1);right('draft',{project:200,version:2});
 const req={project:200,sourceProject:100,sourceRevision:2,expectedRevision:1};assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);
 right('draft',{project:200,version:1});await call('retireAsset',{project:0,asset:1});assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);
 assert.equal((await call('inspectReceipt',{revision:2})).body.pins[0].version,1);
});
test('malformed or corrupted approved token fails closed rather than becoming a new reusable asset',async t=>{
 const {call,grant,db,right}=fixture(t);grant('brand.pin.write');grant('brand.token.export');
 db.exec("INSERT INTO bl_version VALUES (11,1,1,'0000000000000000000000000000000000000000000000000000000000000000','{\"mark\":\"disc\",\"tone\":\"ink\",\"weight\":1}',1)");
 right('draft');right('export-synthetic-token');assert.equal((await call('setPin',{asset:1,version:1,slot:1,expectedRevision:1})).status,503);
 assert.equal((await call('exportSyntheticToken',{asset:1,version:1})).status,503);
 assert.equal(db.prepare('SELECT count(*) AS n FROM bl_pin').get().n,0);
});
test('new target refuses partial clone, revoked source reuse rights and rollback after a multi-slot insert failure',async t=>{
 const {setupSource,call,grant,right,db}=fixture(t);await setupSource();await call('setPin',{asset:1,version:1,slot:2,expectedRevision:2});await call('freezeDependencyReceipt',{expectedRevision:3});grant('brand.clone.into',200);grant('brand.clone.from');
 right('draft',{project:200});right('reuse-source');const req={project:200,sourceProject:100,sourceRevision:3,expectedRevision:1};
 db.exec("UPDATE bl_right SET revoked=1 WHERE purpose='reuse-source'");assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,409);
 db.exec("UPDATE bl_right SET revoked=0 WHERE purpose='reuse-source';CREATE TRIGGER reject_second_slot BEFORE INSERT ON bl_pin WHEN NEW.project=200 AND NEW.slot=2 BEGIN SELECT RAISE(ABORT,'fixture second slot'); END;");
 assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,503);
 assert.equal(db.prepare('SELECT count(*) AS n FROM bl_pin WHERE project=200').get().n,0);
 assert.equal(db.prepare('SELECT revision FROM bl_project WHERE project=200').get().revision,1);
 db.exec('DROP TRIGGER reject_second_slot');assert.equal((await call('cloneBrandPinsIntoEmptyProject',req)).status,200);
 assert.equal(db.prepare('SELECT count(*) AS n FROM bl_pin WHERE project=200').get().n,2);
});
