import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { studioReview } from '../../../studio-source/service/review.mjs';

const config = JSON.parse(readFileSync(new URL('./wrangler.json',import.meta.url),'utf8'));
const migrations = new URL(config.d1_databases[0].migrations_dir+'/',import.meta.url);
const names = readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort();
const expected = ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','0011_proof_allowance.sql','0012_production_proof_guard.sql'];
function read(name) { return readFileSync(new URL(name,migrations),'utf8'); }
function dbSetup() {
  const d=new DatabaseSync(':memory:'); d.exec('PRAGMA foreign_keys=ON');
  for(const n of names.slice(0,2)) d.exec(read(n));
  d.exec(`INSERT INTO photo_studios VALUES ('s','Synthetic','old','owner','operator','now');
    INSERT INTO photo_studio_memberships VALUES ('s','owner',1,'operator','now');
    INSERT INTO photo_clients VALUES ('c','s','Fixture','now');
    INSERT INTO photo_projects VALUES ('p','s','c','Fixture','now');
    INSERT INTO photo_galleries VALUES ('g','s','p','Fixture','now');
    INSERT INTO photo_gallery_revisions VALUES ('s','g',1,'[{"assetId":"new"}]','owner','now');
    INSERT INTO photo_proofs VALUES('s','g','existing','existing-key',16);`);
  for(const n of names.slice(2)) d.exec(read(n));
  return d;
}
function png() {
  function chunk(name,bytes) { const block=Buffer.concat([Buffer.from(name),bytes]);const len=Buffer.alloc(4),crc=Buffer.alloc(4);len.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(block));return Buffer.concat([len,block,crc]);}
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0])),chunk('IDAT',deflateSync(Buffer.from([0,1,2,3]))),chunk('IEND',Buffer.alloc(0))]);
}
test('production manifest selects only approved migrations, correct private resources, and metered uploads',()=>{
  assert.deepEqual(names,expected);
  for(const n of names.slice(0,4)){
    const source=new URL('../../../studio-source/service/'+(n.startsWith('0011')?'proposed/':'migrations/')+n,import.meta.url);
    assert.deepEqual(readFileSync(new URL(n,migrations)),readFileSync(source));
  } assert.equal(config.vars.STUDIO_PROOF_ALLOWANCE,'enabled');
  assert.equal(config.vars.STUDIO_ENV,'production');assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);
  assert.equal(config.d1_databases[0].database_name,'shubhavele-live-studio');assert.equal(config.r2_buckets[0].bucket_name,'shubhavele-live-studio-proofs');
});
test('upgrading previously migrated Studio preserves old proofs, grants nothing, guards new inserts, is FK-clean',t=>{
  const db=dbSetup();t.after(()=>db.close());
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM photo_proofs').get().n,1);
  for (const table of ['photo_proof_allowances','photo_proof_reservations','photo_verified_purchases','photo_team_operators']) assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0);
  assert.throws(()=>db.exec("INSERT INTO photo_proofs VALUES ('s','g','new','new-key',50)"),/allowance unavailable/);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
for (const [scenario,flag,limit,ttl,status] of [
  ['missing flag',undefined,null,0,503], ['disabled flag','disabled',null,0,503],
  ['missing allowance','enabled',null,0,507], ['expired allowance','enabled',10000,-60,507],
  ['too few bytes','enabled',16,600,507], ['sufficient active allowance','enabled',10000,600,201],
]) test('production proof handler after membership resolution: '+scenario,async t=>{
  const d=dbSetup();t.after(()=>d.close());if(limit!==null)d.prepare("INSERT INTO photo_proof_allowances VALUES ('s','fixture',?,unixepoch()+?)").run(limit,ttl);
  const DB={prepare(sql){return {bind(...args){const st=d.prepare(sql);return {first:()=>st.get(...args),run:()=>({meta:st.run(...args)})}}}}};
  const objects=new Map();const PROOFS={put:(key,data)=>objects.set(key,data),head:key=>({size:objects.get(key)?.byteLength}),delete:key=>objects.delete(key)};
  const path='/api/studios/s/galleries/g/proofs/new';const req=new Request('https://shubhavele.life'+path,{method:'PUT',headers:{'content-type':'image/png'},body:png()});
  const helpers={assetId:()=>{},requireGallery:()=>{},json:(body,s)=>Response.json(body,{status:s}),reject:(s,message)=>{throw Object.assign(new Error(message),{status:s})},notFound:()=>{throw new Error('Unexpected missing gallery')}};
  let actual;try{actual=(await studioReview(req,{DB,PROOFS,STUDIO_ENV:'production',STUDIO_PROOF_ALLOWANCE:flag},path.slice(1).split('/'),'owner',helpers)).status;}catch(e){if(!e.status)throw e;actual=e.status;}
  assert.equal(actual,status);assert.equal(objects.size,status===201?1:0);
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM photo_proof_reservations').get().n,0);
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM photo_proofs').get().n,status===201?2:1);
});
