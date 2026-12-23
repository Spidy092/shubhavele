// Private DEV15 / LIVE04 integration only: no checkout, activation, prices or
// product defaults. A consumed synthetic studio unit is not a real entitlement.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const sk=['workspace','project','event'];
const id=v=>typeof v==='string'&&v.length<=96&&/^fixture-[a-z0-9][a-z0-9-]*$/.test(v);
const pos=v=>Number.isSafeInteger(v)&&v>0;
const same=(a,b,k)=>!!a&&!!b&&k.every(f=>a[f]===b[f]);
const declared=['kind',...sk,'quote','photoUnit','byteUnit','photoReservation','byteReservation','maxSourceBytes','chunkBytes','approved'];
const exact=(o,k)=>!!o&&typeof o==='object'&&Object.keys(o).length===k.length&&k.every(f=>Object.hasOwn(o,f));
const sha=x=>createHash('sha256').update(x).digest('hex');
const scopeOf=s=>Object.freeze(Object.fromEntries(sk.map(k=>[k,s?.[k]])));
const valid=s=>sk.every(k=>id(s?.[k]));
export function fixtureEventAllocationTarget(s){if(!valid(s))throw Error('synthetic scope required');return 'fixture-event-'+sha(JSON.stringify(sk.map(k=>s[k])));}
export function openFixtureEventPlanLimits({allowanceDb,readAllocation,now}){
 if(typeof readAllocation!=='function'||typeof now!=='function')throw TypeError('explicit fixture allocation and clock required');
 const db=new DatabaseSync(allowanceDb,{readOnly:true});
 if(db.prepare('PRAGMA application_id').get().application_id!==0x5348414c){db.close();throw Error('not-a-studio-allowance-fixture');}
 const grant=db.prepare(`SELECT g.*,p.policy_json FROM allowance_fixture_grant g JOIN allowance_fixture_policy p ON p.version=g.policy WHERE g.quote=?`);
 const reserve=db.prepare(`SELECT r.*,l.quantity AS entitled FROM allowance_fixture_reservation r
   JOIN allowance_fixture_limit l ON l.quote=r.quote AND l.unit=r.unit WHERE r.quote=? AND r.id=?`);
 const journal=db.prepare("SELECT payload FROM allowance_fixture_journal WHERE quote=? AND verb='consume' AND revision=?");
 const chronology=db.prepare("SELECT COALESCE(MAX(changed_at),0) AS last FROM allowance_fixture_reservation WHERE quote=?");
 function read(s){
  if(!valid(s))return null;const scope=scopeOf(s);let snapshot;
  try{snapshot=readAllocation(scope);}catch{return null;}
  // The caller supplies no amounts here: read actual consumed named-event units
  // from the existing approved private allowance ledger, in one DB snapshot.
  if(!exact(snapshot,declared)||snapshot.kind!=='synthetic-approved-event-allocation'||!same(snapshot,scope,sk)||snapshot.approved!==true||
    !['quote','photoUnit','byteUnit','photoReservation','byteReservation'].every(k=>id(snapshot[k]))||
    snapshot.photoUnit===snapshot.byteUnit||snapshot.photoReservation===snapshot.byteReservation||
    !pos(snapshot.maxSourceBytes)||!pos(snapshot.chunkBytes)||snapshot.chunkBytes>1048576)return null;
  let t;try{t=now();}catch{return null;}if(!pos(t))return null;db.exec('BEGIN');
  try{
   const g=grant.get(snapshot.quote);const p=g&&JSON.parse(g.policy_json);let out=null;
   if(g&&g.studio===scope.workspace&&p?.kind==='synthetic-reviewed-studio-policy'&&p.enabled===true&&
      p.version===g.policy&&Array.isArray(p.units)&&[snapshot.photoUnit,snapshot.byteUnit].every(u=>p.units.includes(u))&&
      t>=g.starts_at&&t<g.ends_at&&t>=g.activated_at&&t>=chronology.get(snapshot.quote).last){
    const target=fixtureEventAllocationTarget(scope);
    const row=(reservation,unit)=>{
     const x=reserve.get(snapshot.quote,reservation);
     if(!x||x.state!=='consumed'||x.target!==target||x.unit!==unit||!pos(x.quantity)||x.quantity>x.entitled||!pos(x.revision)||x.changed_at>t)return null;
     const linked=journal.all(snapshot.quote,x.revision).some(a=>{const v=JSON.parse(a.payload);return v.verb==='consume'&&v.quote===snapshot.quote&&
       v.reservation===reservation&&v.unit===unit&&v.target===target&&v.quantity===x.quantity&&v.expectedRevision===x.revision-1;});
     return linked?x:null;
    };
    const images=row(snapshot.photoReservation,snapshot.photoUnit),bytes=row(snapshot.byteReservation,snapshot.byteUnit);
    if(images&&bytes&&snapshot.maxSourceBytes>0&&snapshot.maxSourceBytes<=bytes.quantity&&same(snapshot,readAllocation(scope),declared))
      out={scope,photos:images.quantity,bytes:bytes.quantity,version:'fixture-allocation-'+sha(JSON.stringify([g.quote,g.policy,images.id,images.revision,bytes.id,bytes.revision])),
       maxSourceBytes:snapshot.maxSourceBytes,chunkBytes:snapshot.chunkBytes};
   }
   db.exec('COMMIT');return out;
  }catch{db.exec('ROLLBACK');return null;}
 }
 return {
  gatewayPolicy(s){const x=read(s);return x?{...x.scope,open:true,version:x.version,bytes:x.bytes,photos:x.photos}:null;},
  spoolPolicy(s){const x=read(s);return x?{...x.scope,open:true,maxReservedBytes:x.bytes,maxReservedPhotos:x.photos,maxSourceBytes:x.maxSourceBytes,chunkBytes:x.chunkBytes}:null;},
  close:()=>db.close()
 };
}
