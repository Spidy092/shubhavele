// Offline LIVE-13 operations model. Trusted fixture observations only; no device,
// connection, hosted scheduler, automatic escalation, guest access or actual SLA.
import {DatabaseSync} from 'node:sqlite';
const scopeKeys=['workspace','project','event'];
const stageNames=['manifest','gateway','originals','processing','index','release'];
const reasons=['roster-unavailable','devices-unconfirmed','source-manifest-unknown','source-disposition-incomplete','unexpected-sources','unmatched-originals','processing-incomplete','index-incomplete','release-incomplete','delivery-time-unknown'];
const eq=(a,b,k)=>!!a&&!!b&&k.every(x=>a[x]===b[x]);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const nonneg=x=>Number.isSafeInteger(x)&&x>=0;
const tuple=(s,k)=>JSON.stringify(k.map(x=>s[x]));
const key=s=>tuple(s,scopeKeys);
const sameScope=(s,o)=>eq(s,o,scopeKeys);
const view=s=>Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,s[k]])));
const read=fn=>{try{return fn()}catch{return null}};
const at=(now,stamp)=>positive(stamp)&&stamp<=now;
const matchSource=(a,b)=>eq(a,b,['device','function','source']);
const exactIdentity=(a,b)=>eq(a,b,['objectId','objectVersion','sha','byteSize']);
export function openLocalEventOperations({file,authorize,readPolicy,readRoster,readHeartbeat,readReceipts,readDelivery,now,maxDevices,maxSources}){
 if(![authorize,readPolicy,readRoster,readHeartbeat,readReceipts,readDelivery,now].every(f=>typeof f==='function')||![maxDevices,maxSources].every(positive))
   throw TypeError('explicit operator authorities, clock and bounds required');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS local_event_roster(scope TEXT PRIMARY KEY,revision INTEGER NOT NULL,stamp INTEGER NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS local_event_assignment(scope TEXT NOT NULL,device TEXT NOT NULL,function TEXT NOT NULL,epoch INTEGER NOT NULL,active INTEGER NOT NULL,PRIMARY KEY(scope,device));
 CREATE TABLE IF NOT EXISTS local_event_heartbeat(scope TEXT NOT NULL,device TEXT NOT NULL,epoch INTEGER NOT NULL,
 sequence INTEGER NOT NULL,stamp INTEGER NOT NULL,state TEXT NOT NULL,PRIMARY KEY(scope,device,epoch));`);
 const denied=Symbol('late operator access withdrawn');
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const v=f();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');if(e===denied)return null;throw e;}};
 const permit=(a,s,op)=>scopeKeys.every(k=>validId(s?.[k]))&&read(()=>authorize(a,view(s),op))===true;
 const clock=()=>{const v=read(now);return positive(v)?v:null};
 const policy=(s)=>{const v=read(()=>readPolicy(s));return sameScope(v,s)&&['rosterWithinMs','heartbeatWithinMs','evidenceWithinMs'].every(k=>nonneg(v[k]))?v:null};
 const currentRoster=db.prepare('SELECT * FROM local_event_roster WHERE scope=?');
 function roster(s,n,p){
   const k=key(s),frame=read(()=>readRoster(s)),old=currentRoster.get(k);
   const invalid=()=>{if(old)db.prepare("UPDATE local_event_roster SET state='unavailable' WHERE scope=? AND state!='conflict'").run(k);return null;};
   if(!sameScope(frame,s)||frame.complete!==true||!positive(frame.revision)||!at(n,frame.observedAt)||!Array.isArray(frame.devices)||frame.devices.length>maxDevices)return invalid();
   const seen=new Set(),out=[];
   for(const r of frame.devices){
    if(!sameScope(r,s)||!validId(r.device)||!validId(r.function)||!positive(r.assignmentEpoch)||seen.has(r.device))return invalid();
    seen.add(r.device);out.push({device:r.device,function:r.function,assignmentEpoch:r.assignmentEpoch});
   }
   out.sort((a,b)=>a.device<b.device?-1:a.device>b.device?1:0);const body=JSON.stringify(out);
   if(old&&frame.revision<old.revision)return null;
   if(old&&frame.revision===old.revision&&(old.state==='conflict'||old.body!==body||old.stamp!==frame.observedAt)){
     db.prepare("UPDATE local_event_roster SET state='conflict' WHERE scope=?").run(k);return null;}
   const assignments=db.prepare('SELECT * FROM local_event_assignment WHERE scope=?').all(k);
   if(out.some(x=>assignments.some(y=>x.device===y.device&&(x.assignmentEpoch<y.epoch||x.assignmentEpoch===y.epoch&&(x.function!==y.function||!y.active)))))return invalid();
   if(!old||frame.revision>old.revision){
    db.prepare('UPDATE local_event_assignment SET active=0 WHERE scope=?').run(k);
    const put=db.prepare(`INSERT INTO local_event_assignment VALUES(?,?,?,?,1) ON CONFLICT(scope,device) DO UPDATE SET
      function=excluded.function,epoch=excluded.epoch,active=1`);
    for(const v of out)put.run(k,v.device,v.function,v.assignmentEpoch);
   }
   db.prepare(`INSERT INTO local_event_roster VALUES(?,?,?,?,'available') ON CONFLICT(scope) DO UPDATE SET
    revision=excluded.revision,stamp=excluded.stamp,body=excluded.body,state='available'`).run(k,frame.revision,frame.observedAt,body);
   return n-frame.observedAt<=p.rosterWithinMs?out:null;
 }
 const lookup=db.prepare('SELECT * FROM local_event_heartbeat WHERE scope=? AND device=? AND epoch=?');
 function heartbeat(s,n,p,assignment,refresh){
   const k=key(s),args=[k,assignment.device,assignment.assignmentEpoch],prior=lookup.get(...args);
   const unknown=(state)=>({device:assignment.device,function:assignment.function,assignmentEpoch:assignment.assignmentEpoch,state,lastObservedAt:null,ageMs:null});
   let latest=prior;
   if(refresh){
    const raw=read(()=>readHeartbeat(s,Object.freeze({...assignment})));
    if(!sameScope(raw,s)||!eq(raw,assignment,['device','function','assignmentEpoch'])||!positive(raw.sequence)||!at(n,raw.observedAt)){
      if(prior)db.prepare("UPDATE local_event_heartbeat SET state='unavailable' WHERE scope=? AND device=? AND epoch=? AND state!='conflict'").run(...args);
      return unknown('unavailable');
    }
    if(prior&&raw.sequence<prior.sequence){db.prepare("UPDATE local_event_heartbeat SET state='stale-observation' WHERE scope=? AND device=? AND epoch=? AND state!='conflict'").run(...args);return unknown('stale-observation');}
    if(prior&&(raw.sequence===prior.sequence&&(prior.state==='conflict'||prior.stamp!==raw.observedAt)||raw.observedAt<prior.stamp)){
      db.prepare("UPDATE local_event_heartbeat SET state='conflict' WHERE scope=? AND device=? AND epoch=?").run(...args);
      return unknown('conflict');
    }
    db.prepare(`INSERT INTO local_event_heartbeat VALUES(?,?,?,?,?,'available') ON CONFLICT(scope,device,epoch) DO UPDATE SET
      sequence=excluded.sequence,stamp=excluded.stamp,state='available'`).run(...args,raw.sequence,raw.observedAt);
    latest=lookup.get(...args);
   }
   if(!latest)return unknown('unobserved');
   if(latest.state!=='available'||!at(n,latest.stamp))return unknown(latest.state==='available'?'unavailable':latest.state);
   const ageMs=n-latest.stamp;
   return {device:assignment.device,function:assignment.function,assignmentEpoch:assignment.assignmentEpoch,state:ageMs<=p.heartbeatWithinMs?'recent':'outside-observation-window',lastObservedAt:latest.stamp,ageMs};
 }
 function receiptEvidence(s,n,p){
   const unknown=()=>({stages:Object.fromEntries(stageNames.map(k=>[k,'unknown'])),expectedSourceCount:null,
     counts:{verified:null,pendingOriginal:null,rejected:null,excluded:null,processingPending:null,processingFailed:null,indexed:null,released:null},
     exceptions:['source-manifest-unknown'],latency:null});
   const envelope=read(()=>readReceipts(s));
   if(!sameScope(envelope,s)||!envelope.report||!envelope.stamps)return unknown();
   const r=envelope.report;
   if(r.kind!=='private-last-observed-not-handover'||r.guestReleaseAuthorized!==false||!Array.isArray(r.sources)||r.sources.length>maxSources||
      !Array.isArray(r.unexpectedSources)||!Array.isArray(r.unmatchedOriginals)||!r.stages||!r.counts)return unknown();
   const health={};
   for(const stage of stageNames){
    const m=envelope.stamps[stage],v=r.stages[stage];
    health[stage]=sameScope(m,s)&&m.stage===stage&&positive(m.revision)&&m.revision===v?.revision&&v.health==='available'&&at(n,m.observedAt)?
      (n-m.observedAt<=p.evidenceWithinMs?'recent':'outside-observation-window'):'unknown';
   }
   const recent=k=>health[k]==='recent';
   const sourceKnown=recent('manifest')&&nonneg(r.expectedSourceCount)&&r.expectedSourceCount===r.sources.length;
   // NEVER infer zero or valid originals from a lost/stale independent snapshot.
   const origKnown=sourceKnown&&recent('gateway')&&recent('originals');
   const ids=new Set();
   for(const row of r.sources){
    const z=tuple(row??{},['device','function','source']);
    if(!row||!['device','function','source'].every(k=>validId(row[k]))||ids.has(z)||!['verified','rejected','excluded','unresolved'].includes(row.status)||!row.stages)return unknown();ids.add(z);
    if(row.status==='verified'&&(!validId(row.objectId)||!validId(row.objectVersion)||!/^[a-f0-9]{64}$/.test(row.sha)||!positive(row.byteSize)))return unknown();
   }
   const verifiedRows=r.sources.filter(x=>x.status==='verified');
   const count=(status)=>r.sources.filter(x=>x.status===status).length;
   const originalsAgree=r.counts.verified===count('verified')&&r.counts.rejected===count('rejected')&&r.counts.excluded===count('excluded')&&r.counts.unresolved===count('unresolved');
   if(!originalsAgree)return unknown();
   const each=(stage,allowed)=>verifiedRows.filter(x=>allowed.includes(x.stages[stage])).length;
   const processingKnown=origKnown&&recent('processing'),indexedKnown=processingKnown&&recent('index'),releaseKnown=origKnown&&recent('release');
   const counts={verified:origKnown?verifiedRows.length:null,pendingOriginal:origKnown?count('unresolved'):null,rejected:sourceKnown&&recent('gateway')?count('rejected'):null,
    excluded:sourceKnown&&recent('gateway')?count('excluded'):null,processingPending:processingKnown?each('processing',['waiting','running','not-observed']):null,
    processingFailed:processingKnown?each('processing',['failed']):null,indexed:indexedKnown?each('index',['visible']):null,
    released:releaseKnown?each('release',['released']):null};
   const ex=new Set();if(!sourceKnown)ex.add('source-manifest-unknown');
   if(!origKnown||count('unresolved')||count('rejected'))ex.add('source-disposition-incomplete');
   if(!origKnown||r.unexpectedSources.length)ex.add('unexpected-sources');
   if(!origKnown||r.unmatchedOriginals.length)ex.add('unmatched-originals');
   if(!processingKnown||each('processing',['complete'])!==verifiedRows.length)ex.add('processing-incomplete');
   if(!indexedKnown||each('index',['visible','not-applicable'])!==verifiedRows.length)ex.add('index-incomplete');
   if(!releaseKnown||each('release',['released','suppressed','not-applicable'])!==verifiedRows.length)ex.add('release-incomplete');
   const released=releaseKnown?verifiedRows.filter(x=>x.stages.release==='released'):null;
   const delivery=read(()=>readDelivery(s));let latency=null;
   if(released&&sameScope(delivery,s)&&delivery.complete===true&&at(n,delivery.observedAt)&&n-delivery.observedAt<=p.evidenceWithinMs&&Array.isArray(delivery.rows)&&delivery.rows.length<=maxSources){
     const times=[];for(const source of released){
      const matches=delivery.rows.filter(x=>sameScope(x,s)&&matchSource(x,source)&&exactIdentity(x,source)&&at(n,x.capturedAt)&&at(n,x.approvedDeliveryAt)&&x.approvedDeliveryAt>=x.capturedAt);
      if(matches.length===1)times.push(matches[0].approvedDeliveryAt-matches[0].capturedAt);
     }
     latency={sampleCount:times.length,releasedSourceCount:released.length,minMs:times.length?times.reduce((a,b)=>Math.min(a,b)):null,
       maxMs:times.length?times.reduce((a,b)=>Math.max(a,b)):null,unmeasured:released.length-times.length};
   }
   if(latency===null||latency.unmeasured!==0)ex.add('delivery-time-unknown');
   return {stages:health,expectedSourceCount:sourceKnown?r.expectedSourceCount:null,counts,exceptions:[...ex],latency};
 }
 return {
  // This operation reads one currently assigned device through the approved callback.
  refreshDevice(actor,s,device){if(!validId(device)||!permit(actor,s,'heartbeat'))return null;
   return tx(()=>{const n=clock(),scope=view(s),p=policy(scope);if(!permit(actor,scope,'heartbeat'))throw denied;if(!n||!p)return null;
    const row=roster(scope,n,p)?.find(x=>x.device===device);
    if(!permit(actor,scope,'heartbeat'))throw denied;
    if(!row)return null;
    const value=heartbeat(scope,n,p,row,true);if(!permit(actor,scope,'heartbeat'))throw denied;return value;});
  },
  report(actor,s){if(!permit(actor,s,'report'))return null;
   return tx(()=>{const n=clock(),scope=view(s),p=policy(scope);
    if(!permit(actor,scope,'report'))throw denied;
    if(!n||!p)return {state:'observation-policy-unavailable',handoverAccepted:false,guestReleaseAuthorized:false};
    const list=roster(scope,n,p),devices=list?.map(x=>heartbeat(scope,n,p,x,false))??null;
    const evidence=receiptEvidence(scope,n,p);if(!permit(actor,scope,'report'))throw denied;
    const exceptions=new Set(evidence.exceptions);if(!list)exceptions.add('roster-unavailable');
    if(!devices||devices.some(x=>x.state!=='recent'))exceptions.add('devices-unconfirmed');
    return {state:exceptions.size?'named-review-required':'evidence-ready-for-named-review',observedAt:n,devices,expectedDeviceCount:list?.length??null,
     ...evidence,exceptions:reasons.filter(x=>exceptions.has(x)),handoverAccepted:false,guestReleaseAuthorized:false};
   });
  },close:()=>db.close()
 };
}
