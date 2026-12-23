// Isolated 2x2 grayscale fixture only; not a real image parser, endpoint, file grant or delivery service.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const alias=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const safe=x=>Number.isSafeInteger(x)&&x>=0;
const names=['workspace','project','event'];
const scoped=s=>s&&names.every(k=>alias(s[k]))?JSON.stringify(names.map(k=>s[k])):null;
const held=()=>({status:'held'});
const gate=f=>{try{return f()===true}catch{return false}};
const get=f=>{try{return f()}catch{return null}};
const digest=b=>createHash('sha256').update(b).digest('hex');
export function openFixtureVersionRelease({file,authorizeStaff,readDecision,readPrivateVersion,guestMayView}){
 if(![authorizeStaff,readDecision,readPrivateVersion,guestMayView].every(f=>typeof f==='function'))throw TypeError('explicit fixture authorities required');
 const db=new DatabaseSync(file);db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS demo_release_steps(scope TEXT NOT NULL, asset TEXT NOT NULL, generation INTEGER NOT NULL,
   op TEXT NOT NULL CHECK(op IN ('approve','suppress')), version TEXT, fingerprint TEXT, decision TEXT NOT NULL,
   PRIMARY KEY(scope,asset,generation), UNIQUE(scope,decision)) STRICT;
 CREATE TABLE IF NOT EXISTS demo_release_versions(scope TEXT NOT NULL,asset TEXT NOT NULL,version TEXT NOT NULL,fingerprint TEXT NOT NULL,
   PRIMARY KEY(scope,asset,version)) STRICT;`);
 const atomic=f=>{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const current=(k,a)=>db.prepare('SELECT generation,op,version,fingerprint FROM demo_release_steps WHERE scope=? AND asset=? ORDER BY generation DESC LIMIT 1').get(k,a);
 function snapshot(s,asset,version){
   const v=get(()=>readPrivateVersion(s,{asset,version}));
   if(!v||scoped(v.scope)!==scoped(s)||v.asset!==asset||v.version!==version||v.state!=='ready'||!(v.pixels instanceof Uint8Array)||v.pixels.length!==4)return null;
   const pixels=Uint8Array.from(v.pixels);return {pixels,fingerprint:digest(pixels)};
 }
 function change(actor,s,{asset,version=null,expectedGeneration,decision}={},op){
   const k=scoped(s);if(!k||!alias(asset)||!safe(expectedGeneration)||!alias(decision)||(op==='approve'?!alias(version):version!==null))return held();
   return atomic(()=>{
     if(!gate(()=>authorizeStaff(actor,s,op)))return held();
     const last=current(k,asset),g=last?.generation??0;if(g!==expectedGeneration||g>=Number.MAX_SAFE_INTEGER)return held();
     let fingerprint=null;
     if(op==='approve'){
       const v=snapshot(s,asset,version);if(!v)return held();fingerprint=v.fingerprint;
       const prior=db.prepare('SELECT fingerprint FROM demo_release_versions WHERE scope=? AND asset=? AND version=?').get(k,asset,version);
       if(prior&&prior.fingerprint!==fingerprint)return held();
     }
     const d=get(()=>readDecision(actor,s,decision));
     if(!d||scoped(d.scope)!==k||d.ref!==decision||d.asset!==asset||d.op!==op||d.version!==version||d.fingerprint!==fingerprint||d.generation!==g||d.current!==true)return held();
     const used=db.prepare('SELECT 1 FROM demo_release_steps WHERE scope=? AND decision=?').get(k,decision);if(used)return held();
     if(op==='approve')db.prepare('INSERT OR IGNORE INTO demo_release_versions VALUES(?,?,?,?)').run(k,asset,version,fingerprint);
     db.prepare('INSERT INTO demo_release_steps VALUES(?,?,?,?,?,?,?)').run(k,asset,g+1,op,version,fingerprint,decision);
     return {status:op==='approve'?'fixture-approved':'suppressed',generation:g+1};
   });
 }
 return Object.freeze({
  approve:(actor,s,cmd)=>change(actor,s,cmd,'approve'),suppress:(actor,s,cmd)=>change(actor,s,cmd,'suppress'),
  staffState(actor,s,asset){const k=scoped(s);if(!k||!alias(asset)||!gate(()=>authorizeStaff(actor,s,'read')))return held();
   const r=current(k,asset);return r?{status:r.op==='approve'?'fixture-approved':'suppressed',generation:r.generation,version:r.version}:{status:'not-released',generation:0,version:null}},
  // Internal evidence for a separate delivery gate, not permission and not bytes.
  deliveryEvidence(actor,s,asset){
    const k=scoped(s);if(!k||!alias(asset)||!gate(()=>authorizeStaff(actor,s,'read')))return held();
    return atomic(()=>{
      const r=current(k,asset);if(!r||r.op!=='approve')return held();
      const v=snapshot(s,asset,r.version);
      return v&&v.fingerprint===r.fingerprint?
        {status:'fixture-approved',generation:r.generation,version:r.version,fingerprint:r.fingerprint}:held();
    });
  },
  preview(actor,s,{asset,version,variant}={}){
   const k=scoped(s);if(!k||!alias(asset)||!alias(version)||variant!=='thumbnail')return held();
   return atomic(()=>{const r=current(k,asset);
     if(!r||r.op!=='approve'||r.version!==version)return held();
     const allowed=()=>gate(()=>guestMayView(actor,s,{asset,version,variant,generation:r.generation}));
     if(!allowed())return held();const v=snapshot(s,asset,version);
     if(!v||v.fingerprint!==r.fingerprint||!allowed())return held();
     return {status:'fixture-thumbnail',pixels:v.pixels};
   });
  },close(){db.close()}
 });
}
