// Offline private fixture only. No camera credentials, network endpoint, search, or release capability.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {openLocalCaptureGateway} from './local-capture-gateway.mjs';
const ks=['workspace','project','event','function','device','operator'];
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(x);
const pos=x=>Number.isSafeInteger(x)&&x>0;
const pick=(o,k)=>Object.fromEntries(k.map(f=>[f,o?.[f]]));
const same=(a,b,k)=>k.every(f=>a?.[f]===b?.[f]);
const denied=()=>({status:'not-available',localAction:'keep-original'});
const safe=f=>{try{return f()===true;}catch{return false;}};
// All four adapters must be supplied by a trusted private controller. Display names never grant rights.
export function openDevicePairing({file,authorizeManager,identifyShooter,readEventState,now}){
 if(![authorizeManager,identifyShooter,readEventState,now].every(f=>typeof f==='function'))throw TypeError('explicit pairing authorities required');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS local_device_pair(pairing TEXT PRIMARY KEY,workspace TEXT NOT NULL,project TEXT NOT NULL,
 event TEXT NOT NULL,function TEXT NOT NULL,device TEXT NOT NULL,operator TEXT NOT NULL,expires INTEGER NOT NULL,eventEpoch INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('active','revoked','expired')));
 CREATE UNIQUE INDEX IF NOT EXISTS one_capture_device_pair ON local_device_pair(device) WHERE state='active';`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const v=f();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 const clock=()=>{const n=now();if(!pos(n))throw Error('unknown clock');return n;};
 const epoch=s=>{try{const x=readEventState(Object.freeze({...s}));return same(x,s,ks.slice(0,4))&&x.open===true&&pos(x.generation)?x.generation:null;}catch{return null;}};
 const current=(actor,pairId,target)=>{
  if(!id(pairId)||!target)return null;
  const r=db.prepare("SELECT * FROM local_device_pair WHERE pairing=? AND state='active'").get(pairId);
  if(!r||epoch(pick(r,ks))!==r.eventEpoch||r.expires<=clock())return null;
  let who;try{who=identifyShooter(actor);}catch{return null;}
  return same(who,r,['workspace','device','operator'])&&same(target,r,ks.slice(0,5))?r:null;
 };
 return {
  pair(manager,binding,expires){
   if(!ks.every(k=>id(binding?.[k]))||!pos(expires))return null;const s=Object.freeze(pick(binding,ks));
   return tx(()=>{
    const n=clock();if(expires<=n||!safe(()=>authorizeManager(manager,s,'pair')))return null;const gen=epoch(s);if(!gen)return null;
    const old=db.prepare("SELECT pairing,expires FROM local_device_pair WHERE device=? AND state='active'").get(s.device);
    if(old&&old.expires>n)return null; // never redirect an already-paired device
    if(old)db.prepare("UPDATE local_device_pair SET state='expired' WHERE pairing=?").run(old.pairing);
    const key=randomUUID();db.prepare("INSERT INTO local_device_pair VALUES(?,?,?,?,?,?,?,?,?,'active')")
      .run(key,...ks.map(k=>s[k]),expires,gen);return key;
   });
  },
  revoke(manager,pairId){
   if(!id(pairId))return false;return tx(()=>{
    const r=db.prepare('SELECT * FROM local_device_pair WHERE pairing=?').get(pairId);
    if(!r||!safe(()=>authorizeManager(manager,Object.freeze(pick(r,ks)),'revoke')))return false;
    db.prepare("UPDATE local_device_pair SET state='revoked' WHERE pairing=? AND state='active'").run(pairId);return true;
   });
  },
  permits:(actor,key,s)=>safe(()=>!!current(actor,key,s)),
  guardOriginal(actor,key,s,commit){if(typeof commit!=='function')return false;
   return tx(()=>{if(!current(actor,key,s))return false;commit();return true;});
  },close:()=>db.close()
 };
}
// Only transfer is available to a paired shooter: no global inspect/reconcile, grants, release or guest routes.
export async function openPairedLocalIngest({pairing,file,root,allowance}) {
 const calls=new WeakMap(),sk=ks.slice(0,3),df=['device','function'];
 const auth=(ticket,s)=>{const x=calls.get(ticket);return !!x&&same(x.target,s,sk)&&pairing.permits(x.actor,x.pairId,x.target);};
 const gateway=await openLocalCaptureGateway({file,root,allowance,authorize:auth,
  guardOriginalInstall:(ticket,s,item,commit)=>{const x=calls.get(ticket);return !!x&&same(x.target,s,sk)&&same(x.target,item,df)&&pairing.guardOriginal(x.actor,x.pairId,x.target,commit);}});
 return {
  async transfer(actor,pairId,scope,asset,openSource){
   const s=Object.freeze(pick(scope,sk)),a=Object.freeze(pick(asset,[...df,'source','hash','bytes']));
   const target=Object.freeze({...s,device:a.device,function:a.function});
   if(typeof openSource!=='function'||!pairing.permits(actor,pairId,target))return denied();
   const ticket={};calls.set(ticket,{actor,pairId,target});
   try{
    const result=await gateway.transfer(ticket,s,a,async function*(){
     if(!pairing.permits(actor,pairId,target))throw Error('pairing closed');
     for await(const chunk of await openSource()){
      if(!pairing.permits(actor,pairId,target))throw Error('pairing closed');yield chunk;
     }
    });
    return pairing.permits(actor,pairId,target)?{status:result.status,localAction:'keep-original'}:denied();
   }finally{calls.delete(ticket);}
  },close:()=>gateway.close()
 };
}
