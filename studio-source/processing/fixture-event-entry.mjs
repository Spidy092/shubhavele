// LIVE-06 offline guest entry. No URL, QR generator, hosted cookies, camera, tracking or real identity source.
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const code=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const keys=['tenant','project','event'];
const context=x=>!!x&&keys.every(k=>id(x[k]));
const same=(a,b,ks)=>!!a&&!!b&&ks.every(k=>a[k]===b[k]);
const prefix='private-fixture.';
const digest=x=>createHash('sha256').update(x).digest('hex');
const validToken=x=>typeof x==='string'&&/^private-fixture\.[A-Za-z0-9_-]{43}$/.test(x);
const read=f=>{try{return f()}catch{return null}};
const held=()=>({state:'not_available'});
const times=(g,n)=>g?.active===true&&positive(g.epoch)&&positive(g.until)&&g.until>n;
const immutableScope=r=>Object.freeze(Object.fromEntries(keys.map(k=>[k,r[k]])));
const manualActions=new Set(['guest:read-manual','guest:request-manual']);
export function openFixtureEventEntry({file,lookupPrint,currentPrint,readAdmission,browserBinding,currentGrant,sessionDeadline,now}={}){
 if(![lookupPrint,currentPrint,readAdmission,browserBinding,currentGrant,sessionDeadline,now].every(x=>typeof x==='function'))throw TypeError('All private fixture authorities and an explicit deadline are required');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=4000;
 CREATE TABLE IF NOT EXISTS demo_guest_entry_sessions(
   session_hash TEXT PRIMARY KEY, tenant TEXT NOT NULL,project TEXT NOT NULL,event TEXT NOT NULL,
   print_id TEXT NOT NULL,print_epoch INTEGER NOT NULL,admission_id TEXT NOT NULL,grant_id TEXT NOT NULL,grant_epoch INTEGER NOT NULL,
   guest TEXT NOT NULL,client_binding TEXT NOT NULL,expires INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0,
   UNIQUE(tenant,project,event,admission_id)) STRICT;
 CREATE TABLE IF NOT EXISTS demo_manual_event_scope(tenant TEXT NOT NULL,project TEXT NOT NULL,event TEXT NOT NULL,desk_event TEXT NOT NULL UNIQUE,
   PRIMARY KEY(tenant,project,event)) STRICT;
 CREATE TABLE IF NOT EXISTS demo_manual_grant_scope(tenant TEXT NOT NULL,project TEXT NOT NULL,event TEXT NOT NULL,guest TEXT NOT NULL,
   grant_id TEXT NOT NULL,grant_epoch INTEGER NOT NULL,desk_grant TEXT NOT NULL UNIQUE,
   PRIMARY KEY(tenant,project,event,guest,grant_id,grant_epoch)) STRICT;`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const result=f();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}};
 const clock=()=>{const n=read(now);return positive(n)?n:null};
 const print=(scope,printId,n)=>{const p=read(()=>currentPrint(scope,printId));return same(p,scope,keys)&&p.id===printId&&times(p,n)?p:null};
 const grant=(scope,guest,grantId,n)=>{const g=read(()=>currentGrant(scope,guest,grantId));return same(g,scope,keys)&&g.guest===guest&&g.id===grantId&&times(g,n)?g:null};
 function scopeForSession(peer,token){
  if(!validToken(token))return null;
  const time=clock(),binding=read(()=>browserBinding(peer));if(!time||!id(binding))return null;
  const r=db.prepare('SELECT * FROM demo_guest_entry_sessions WHERE session_hash=? AND revoked=0').get(digest(token));
  if(!r||r.client_binding!==binding||r.expires<=time)return null;
  const s=immutableScope(r),p=print(s,r.print_id,time),g=grant(s,r.guest,r.grant_id,time);
  if(!p||!g||p.epoch!==r.print_epoch||g.epoch!==r.grant_epoch)return null;
  return r;
 }
 function mapEvent(s){
   return db.prepare('SELECT desk_event FROM demo_manual_event_scope WHERE tenant=? AND project=? AND event=?').get(s.tenant,s.project,s.event)?.desk_event;
 }
 return Object.freeze({
  // Same response for a correct, unknown, forwarded, outdated or revoked print. No storage/read authority at all.
  landing(){return {state:'separate_access_required',message:'Use your private guest pass or ask the studio for access. The event code does not show any photos.'}},
  admit(peer,printCode,presentation){
    if(!code(printCode)||!code(presentation)||printCode===presentation)return held();
    return tx(()=>{
      const n=clock(),binding=read(()=>browserBinding(peer)),ref=read(()=>lookupPrint(printCode));
      if(!n||!id(binding)||!context(ref)||!id(ref.id)||!positive(ref.epoch))return held();
      const s=immutableScope(ref),p=print(s,ref.id,n);
      if(!p||p.epoch!==ref.epoch)return held();
      // A separate trusted issuer must verify this exact presentation for the actual client and event.
      // A QR, album selection, invite token, prior search or biometric OPT-IN is not an admission.
      const a=read(()=>readAdmission(peer,presentation,s));
      if(!same(a,s,keys)||a.clientBinding!==binding||!id(a.id)||!id(a.guest)||!id(a.grantId)||!positive(a.grantEpoch)||!positive(a.until)||a.until<=n||a.active!==true||
         !['independent-guest-pass','studio-approval'].includes(a.kind))return held();
      const g=grant(s,a.guest,a.grantId,n),expires=read(()=>sessionDeadline(s,a.id,n));
      if(!g||g.epoch!==a.grantEpoch||!positive(expires)||expires<=n||expires>g.until||expires>p.until)return held();
      // Presentation expiry governs exchange; the session lifetime comes only from the explicit approved clock/deadline.
      const token=prefix+randomBytes(32).toString('base64url');
      const write=db.prepare(`INSERT INTO demo_guest_entry_sessions(session_hash,tenant,project,event,print_id,print_epoch,admission_id,grant_id,grant_epoch,guest,client_binding,expires)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant,project,event,admission_id) DO NOTHING`).run(digest(token),s.tenant,s.project,s.event,p.id,p.epoch,a.id,g.id,g.epoch,a.guest,binding,expires);
      if(write.changes!==1)return held();
      if(!mapEvent(s))db.prepare('INSERT INTO demo_manual_event_scope VALUES(?,?,?,?)').run(s.tenant,s.project,s.event,randomUUID());
      db.prepare('INSERT INTO demo_manual_grant_scope VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant,project,event,guest,grant_id,grant_epoch) DO NOTHING')
        .run(s.tenant,s.project,s.event,a.guest,g.id,g.epoch,randomUUID());
      return {state:'private_session',session:token};
    });
  },
  // Internal identity evidence only. Caller must separately prove a version-specific release AND variant permission.
  deliveryContext(peer,token){
    const r=scopeForSession(peer,token);
    return r?{...immutableScope(r),guest:r.guest,grantId:r.grant_id,grantEpoch:r.grant_epoch,sessionHash:r.session_hash,expires:r.expires}:null;
  },
  // Narrow adapter for the separately reviewed DEV-22 desk; no photo, search, download or biometric permissions.
  manualScope(peer,token,action){
    if(!manualActions.has(action))return null;const r=scopeForSession(peer,token);
    const event=r&&mapEvent(r);if(!event)return null;
    const link=db.prepare('SELECT desk_grant FROM demo_manual_grant_scope WHERE tenant=? AND project=? AND event=? AND guest=? AND grant_id=? AND grant_epoch=?')
      .get(r.tenant,r.project,r.event,r.guest,r.grant_id,r.grant_epoch);
    return link?{tenant:r.tenant,event,subject:r.guest,grantId:link.desk_grant,action}:null;
  },
  // Desk reviewer need not impersonate a guest. A persistent case must independently re-check the exact current grant.
  manualGrantActive({tenant,event,guest,grantId}={}){
    if(![tenant,event,guest,grantId].every(id))return false;const n=clock();if(!n)return false;
    const s=db.prepare('SELECT tenant,project,event FROM demo_manual_event_scope WHERE tenant=? AND desk_event=?').get(tenant,event);
    if(!s)return false;
    const link=db.prepare('SELECT grant_id,grant_epoch FROM demo_manual_grant_scope WHERE tenant=? AND project=? AND event=? AND guest=? AND desk_grant=?')
      .get(s.tenant,s.project,s.event,guest,grantId);
    const g=link&&grant(immutableScope(s),guest,link.grant_id,n);return !!g&&link.grant_epoch===g.epoch;
  },
  end(peer,token){
    const binding=read(()=>browserBinding(peer));if(validToken(token)&&id(binding))db.prepare('UPDATE demo_guest_entry_sessions SET revoked=1 WHERE session_hash=? AND client_binding=?').run(digest(token),binding);
    return {state:'closed'};
  },close(){db.close()}
 });
}
