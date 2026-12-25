import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

// Exact existing table declarations only. This metadata fixture deliberately
// excludes triggers, full migrations, media, service code, and any quotas or
// operation grants. All identifiers and byte sizes below are fictional.
const definitionSets=[
  ['../studio-source/service/migrations/0001_photo_studio.sql',['photo_studios','photo_clients','photo_projects','photo_galleries']],
  ['../studio-source/service/migrations/0002_private_review.sql',['photo_proofs']],
  ['../studio-source/service/proposed/0011_proof_allowance.sql',['photo_proof_allowances','photo_proof_reservations']],
];
function sourceDefinitions(db){
  for(const [path,names] of definitionSets){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    for(const name of names){
      const re=new RegExp('^CREATE TABLE '+name+' \\([\\s\\S]*?^\\);','gm');
      const defs=[...source.matchAll(re)];
      assert.equal(defs.length,1,'exact existing definition: '+name);
      db.exec(defs[0][0]);
    }
  }
}
function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON');
  sourceDefinitions(db);
  const date='2000-01-01T00:00:00Z';
  for(const studio of ['sample-a','sample-b','sample-empty']){
    db.prepare('INSERT INTO photo_studios VALUES (?,?,?,?,?,?)').run(studio,studio,'fictional-reference-'+studio,'fictional-owner-'+studio,'fixture',date);
    const client=studio+'-client',project=studio+'-project';
    db.prepare('INSERT INTO photo_clients VALUES (?,?,?,?)').run(client,studio,'Fictional client',date);
    db.prepare('INSERT INTO photo_projects VALUES (?,?,?,?,?)').run(project,studio,client,'Fictional project',date);
    for(const suffix of ['g1','g2']) db.prepare('INSERT INTO photo_galleries VALUES (?,?,?,?,?)').run(studio+'-'+suffix,studio,project,'Fictional gallery',date);
  }
  // Required metadata row only to satisfy existing reservation foreign key.
  // Not an activation, current allowance or trial-policy measurement.
  for(const studio of ['sample-a','sample-b','sample-empty'])
    db.prepare('INSERT INTO photo_proof_allowances VALUES (?,?,?,?)').run(studio,'fixture-offer',123,1);
  const proof=db.prepare('INSERT INTO photo_proofs VALUES (?,?,?,?,?)');
  proof.run('sample-a','sample-a-g1','same-asset','fixture-key-a1',400);
  proof.run('sample-a','sample-a-g1','second-asset','fixture-key-a2',200);
  proof.run('sample-a','sample-a-g2','same-asset','fixture-key-a3',1_000_000_001);
  proof.run('sample-b','sample-b-g1','same-asset','fixture-key-b1',999);
  const reserve=db.prepare('INSERT INTO photo_proof_reservations VALUES (?,?,?,?,?,?,?,?)');
  reserve.run('fixture-reserve-a1','sample-a','sample-a-g1','same-asset','fixture','fixture-offer',450,1);
  reserve.run('fixture-reserve-a2','sample-a','sample-a-g1','new-asset','fixture','fixture-offer',50,2);
  reserve.run('fixture-reserve-b1','sample-b','sample-b-g1','new-asset','fixture','fixture-offer',888,1);
  return db;
}
// Descriptive, test-local SELECTs only. No effective allowance, remaining
// capacity or trial photo identity is inferred from these metadata sums.
function measure(db,studio){
  const settled=db.prepare('SELECT count(*) AS tuples,coalesce(sum(byte_size),0) AS bytes FROM photo_proofs WHERE studio_id=?').get(studio);
  const pending=db.prepare('SELECT count(*) AS tuples,coalesce(sum(byte_size),0) AS bytes FROM photo_proof_reservations WHERE studio_id=?').get(studio);
  const overlapping=db.prepare(`SELECT count(*) AS tuples FROM (
    SELECT gallery_id,asset_id FROM photo_proofs WHERE studio_id=?
    INTERSECT
    SELECT gallery_id,asset_id FROM photo_proof_reservations WHERE studio_id=?
  )`).get(studio,studio);
  return {settled:{tuples:settled.tuples,bytes:settled.bytes},pending:{tuples:pending.tuples,bytes:pending.bytes},overlappingTuples:overlapping.tuples};
}
test('ordinary proof fixture uses only seven source-defined tables, no triggers',t=>{
  const db=fixture(t);
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row=>row.name);
  assert.deepEqual(tables,definitionSets.flatMap(([,names])=>names).sort());
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='trigger'").get().n,0);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
});
test('settled tuple count/bytes and pending tuple count/bytes remain separate per fictional studio',t=>{
  const db=fixture(t);
  assert.deepEqual(measure(db,'sample-a'),{settled:{tuples:3,bytes:1_000_000_601},pending:{tuples:2,bytes:500},overlappingTuples:1});
  assert.deepEqual(measure(db,'sample-b'),{settled:{tuples:1,bytes:999},pending:{tuples:1,bytes:888},overlappingTuples:0});
  // Zero only for an explicitly seeded empty fictional Studio.
  assert.deepEqual(measure(db,'sample-empty'),{settled:{tuples:0,bytes:0},pending:{tuples:0,bytes:0},overlappingTuples:0});
});
test('stored same-gallery tuple uniqueness and fictional replacement keep count, change exact bytes',t=>{
  const db=fixture(t);
  const insert=db.prepare('INSERT INTO photo_proofs VALUES (?,?,?,?,?)');
  assert.throws(()=>insert.run('sample-a','sample-a-g1','same-asset','fixture-duplicate-key',7),/UNIQUE constraint failed/);
  // One tuple may share an asset label with another distinct gallery. This
  // demonstrates persisted metadata identity only, not an approved photo cap.
  assert.equal(db.prepare('SELECT count(*) AS n FROM photo_proofs WHERE studio_id=? AND asset_id=?').get('sample-a','same-asset').n,2);
  const update=db.prepare('UPDATE photo_proofs SET storage_key=?,byte_size=? WHERE studio_id=? AND gallery_id=? AND asset_id=?');
  assert.equal(update.run('fictional-replacement-key',650,'sample-a','sample-a-g1','same-asset').changes,1);
  assert.deepEqual(measure(db,'sample-a'),{settled:{tuples:3,bytes:1_000_000_851},pending:{tuples:2,bytes:500},overlappingTuples:1});
  assert.deepEqual(measure(db,'sample-b'),{settled:{tuples:1,bytes:999},pending:{tuples:1,bytes:888},overlappingTuples:0});
});
test('pending uniqueness distinguishes held same tuple from new gallery tuple without inferring capacity',t=>{
  const db=fixture(t);
  const reserve=db.prepare('INSERT INTO photo_proof_reservations VALUES (?,?,?,?,?,?,?,?)');
  assert.throws(()=>reserve.run('fixture-duplicate-reserve','sample-a','sample-a-g1','same-asset','fixture','fixture-offer',1,3),/UNIQUE constraint failed/);
  reserve.run('fixture-other-gallery-reserve','sample-a','sample-a-g2','new-asset','fixture','fixture-offer',7,3);
  assert.deepEqual(measure(db,'sample-a'),{settled:{tuples:3,bytes:1_000_000_601},pending:{tuples:3,bytes:507},overlappingTuples:1});
});
