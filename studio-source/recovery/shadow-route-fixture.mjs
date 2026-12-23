// LOCAL synthetic migration rehearsal only. This module is never loaded by a Cloudflare Worker.
// The route ledger and admission generation remain in one authoritative SQLite store.
// Blobs are immutable and content-addressed. The alternate is not authoritative for permissions.
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {openSync,closeSync,lstatSync} from 'node:fs';
const hash = b => createHash('sha256').update(b).digest('hex');
const keyOK = /^proofs\/fixture-[a-z0-9-]{1,64}$/;
const tokenOK = /^fixture-[a-z0-9-]{1,64}$/;
const fail=code=>{throw Object.assign(new Error(code),{code});};
const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
const equal=(a,b)=>a.active===b.active && a.epoch===b.epoch && a.watermark===b.watermark;
// Refuse arbitrary existing databases. The synthetic journal and alternate have distinct
// application IDs; reopening a wrong file, symlink, or group-readable file is rejected.
function openPrivateFile(path,label) {
 if(typeof path!=='string'||!path||path===':memory:')fail('private_file_required');
 let fresh=false;
 try{const fd=openSync(path,'wx',0o600);closeSync(fd);fresh=true;}catch(e){if(e.code!=='EEXIST')throw e;}
 const st=lstatSync(path);if(!st.isFile()||(st.mode&0o077)!==0)fail('not_a_private_fixture');
 if(!fresh){const r=new DatabaseSync(path,{readOnly:true});try{if(r.prepare('PRAGMA application_id').get().application_id!==label)fail('not_a_private_fixture');}finally{r.close();}}
 const db=new DatabaseSync(path);if(fresh)db.exec('PRAGMA application_id='+label);return db;
}
export function sqliteFixtureBlobs(path) {
 const db=openPrivateFile(path,0x53565042);
 db.exec('CREATE TABLE IF NOT EXISTS blobs(k TEXT PRIMARY KEY, v BLOB NOT NULL)');
 return {async put(d,b){if(hash(b)!==d)fail('invalid_blob');db.prepare('INSERT OR IGNORE INTO blobs VALUES(?,?)').run(d,b);},
   async get(d){const row=db.prepare('SELECT v FROM blobs WHERE k=?').get(d);return row?Buffer.from(row.v):null;},close:()=>db.close()};
}
export function r2FixtureBlobs(bucket) { // requires an isolated test bucket
 return {async put(d,b){if(hash(b)!==d)fail('invalid_blob');await bucket.put('lp59/'+d,b);},
   async get(d){const o=await bucket.get('lp59/'+d);return o?Buffer.from(await o.arrayBuffer()):null;}};
}
export function openFixtureRouteLedger(path,stores){
 if(!stores?.primary||!stores?.alternate)fail('missing_adapters');
 const db=openPrivateFile(path,0x5356504c);db.exec(`PRAGMA busy_timeout=1000;
 CREATE TABLE IF NOT EXISTS fixture_route(id INTEGER PRIMARY KEY CHECK(id=1), active TEXT,epoch INTEGER,watermark INTEGER);
 INSERT OR IGNORE INTO fixture_route VALUES(1,'primary',1,0);
 CREATE TABLE IF NOT EXISTS fixture_objects(k TEXT PRIMARY KEY, digest TEXT, revision INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS fixture_ack(op TEXT PRIMARY KEY,k TEXT NOT NULL,digest TEXT NOT NULL,expected INTEGER NOT NULL,revision INTEGER NOT NULL);`);
 const state=()=>db.prepare('SELECT active,epoch,watermark FROM fixture_route WHERE id=1').get();
 const row=k=>db.prepare('SELECT digest,revision FROM fixture_objects WHERE k=?').get(k);
 const checkKey=k=>{if(typeof k!=='string'||!keyOK.test(k))fail('invalid_synthetic_key');};
 const replay=(op,k,d,r)=>{const s=db.prepare('SELECT * FROM fixture_ack WHERE op=?').get(op);if(!s)return null;
   if(s.k!==k||s.digest!==d||s.expected!==r)fail('operation_conflict');return {revision:s.revision,replayed:true};};
 async function validBytes(adapter,d){const v=await adapter.get(d); if(v==null||hash(v)!==d)fail('missing_or_damaged_blob');return Buffer.from(v);}
 function checkTarget(target){if(!['primary','alternate'].includes(target))fail('unknown_target');const orig=state();if(orig.active===target)fail('already_selected');return orig;}
 async function refresh(target){
  const from=checkTarget(target),rows=db.prepare('SELECT k,digest FROM fixture_objects WHERE digest IS NOT NULL ORDER BY k').all();
  for(const {digest} of rows){const b=await validBytes(stores[from.active],digest);await stores[target].put(digest,b);await validBytes(stores[target],digest);}
  // The snapshot is intentionally not a grant to switch and is useful even if it falls behind.
  return {from:from.active,epoch:from.epoch,watermark:from.watermark,count:rows.length};
 }
 return {state:()=>({...state()}),refresh,
  async upload({key,op,bytes,expectedRevision=0}){
   checkKey(key);if(!tokenOK.test(op)||typeof op!=='string'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!(bytes instanceof Uint8Array)||bytes.byteLength>1024*1024)fail('invalid_synthetic_upload');
   // Copy caller bytes once: caller mutations cannot change the receipt while asynchronous storage runs.
   const payload=Buffer.from(bytes),d=hash(payload),past=replay(op,key,d,expectedRevision);if(past)return past;
   const before=state();if((row(key)?.revision??0)!==expectedRevision)fail('stale_object');
   await stores[before.active].put(d,payload);await validBytes(stores[before.active],d);
   return tx(db,()=>{const old=replay(op,key,d,expectedRevision);if(old)return old;
    const now=state();if(before.active!==now.active||before.epoch!==now.epoch)fail('generation_changed_retry');
    const existing=row(key);if((existing?.revision??0)!==expectedRevision)fail('stale_object');
    // Local rehearsal never revives a tombstoned id, even if a caller knows its number.
    if(existing?.digest===null)fail('retired_object');
    const n=expectedRevision+1;db.prepare('INSERT INTO fixture_objects VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET digest=excluded.digest,revision=excluded.revision').run(key,d,n);
    db.prepare('INSERT INTO fixture_ack VALUES(?,?,?,?,?)').run(op,key,d,expectedRevision,n);
    db.exec('UPDATE fixture_route SET watermark=watermark+1 WHERE id=1');return {revision:n,replayed:false};
   });
  },
  retire(key,rev){checkKey(key);return tx(db,()=>{const p=row(key);if(!p||p.revision!==rev||!p.digest)fail('stale_object');
    db.prepare('UPDATE fixture_objects SET digest=NULL,revision=revision+1 WHERE k=?').run(key);db.exec('UPDATE fixture_route SET watermark=watermark+1 WHERE id=1');});},
  async switchTo(target){const from=checkTarget(target);const rows=db.prepare('SELECT k,digest FROM fixture_objects WHERE digest IS NOT NULL ORDER BY k').all();
   for(const {digest} of rows)await validBytes(stores[target],digest);
   return tx(db,()=>{if(!equal(state(),from))fail('inventory_changed_retry');
    db.prepare('UPDATE fixture_route SET active=?,epoch=epoch+1 WHERE id=1').run(target);return {...state(),verified:rows.length};});
  },
  async read(key){checkKey(key);const before=state(),item=row(key);if(!item?.digest)return null;
   const payload=await validBytes(stores[before.active],item.digest);const after=state(),latest=row(key);
   if(!latest?.digest||latest.revision!==item.revision)return null;
   if(before.active!==after.active||before.epoch!==after.epoch)fail('read_generation_changed_retry');
   return payload;
  },close:()=>db.close()};
}
