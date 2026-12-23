// DEV-22: local rehearsal only. Does not create a grant, route, payment, file or release.
// Callers supply separate synchronous trusted fixture authorization; browser values are never identities.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
const uuid=x=>typeof x==='string'&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(x);
const fail=code=>{throw Object.assign(new Error(code),{code})};
export function openManualPhotoDesk(file,{authorize,guestGrantActive}={}){
  if (typeof authorize!=='function'||typeof guestGrantActive!=='function') throw TypeError('Trusted synchronous scope and grant checks are required');
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS demo_manual_photo_requests(
    sequence INTEGER PRIMARY KEY, receipt TEXT NOT NULL UNIQUE, tenant TEXT NOT NULL, event TEXT NOT NULL,
    guest TEXT NOT NULL, grant_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('queued','acknowledged')),
    UNIQUE(tenant,event,guest,grant_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS demo_manual_photo_queue ON demo_manual_photo_requests(tenant,event,state,sequence);`);
  const byGuest=db.prepare('SELECT state FROM demo_manual_photo_requests WHERE tenant=? AND event=? AND guest=? AND grant_id=?');
  const active=(tenant,event,guest,grantId)=>guestGrantActive(Object.freeze({tenant,event,guest,grantId}))===true;
  const scope=(session,action)=>{
    const a=authorize(session,action);
    if(!a||a.action!==action||!uuid(a.tenant)||!uuid(a.event)||!uuid(a.subject))fail('not_available');
    if(action.startsWith('guest:')&&(!uuid(a.grantId)||!active(a.tenant,a.event,a.subject,a.grantId)))fail('not_available');
    return a;
  };
  const project=(s)=>({state:s});
  const keys=a=>[a.tenant,a.event,a.subject,a.grantId];
  return Object.freeze({
    status(session){const a=scope(session,'guest:read-manual');return project(byGuest.get(...keys(a))?.state??'not_requested')},
    request(session){const a=scope(session,'guest:request-manual');
      // Repeated taps, lost replies and separate connections act on the same open grant-scoped case.
      db.prepare("INSERT INTO demo_manual_photo_requests(receipt,tenant,event,guest,grant_id,state) VALUES(?,?,?,?,?,'queued') ON CONFLICT(tenant,event,guest,grant_id) DO NOTHING").run(randomUUID(),...keys(a));
      return project(byGuest.get(...keys(a)).state);
    },
    next(session){
      const a=scope(session,'studio:read-manual');
      const q=db.prepare("SELECT receipt,guest,grant_id FROM demo_manual_photo_requests WHERE tenant=? AND event=? AND state='queued' ORDER BY sequence");
      for(const r of q.iterate(a.tenant,a.event)) if(active(a.tenant,a.event,r.guest,r.grant_id))return {receipt:r.receipt,state:'queued'};
      return null;
    },
    acknowledge(session,receipt){
      const a=scope(session,'studio:ack-manual');
      if(!uuid(receipt))fail('not_available');
      db.exec('BEGIN IMMEDIATE');
      try{
        const r=db.prepare('SELECT guest,grant_id FROM demo_manual_photo_requests WHERE receipt=? AND tenant=? AND event=?').get(receipt,a.tenant,a.event);
        if(!r||!active(a.tenant,a.event,r.guest,r.grant_id))fail('not_available');
        db.prepare("UPDATE demo_manual_photo_requests SET state='acknowledged' WHERE receipt=? AND tenant=? AND event=? AND state='queued'").run(receipt,a.tenant,a.event);
        db.exec('COMMIT');return project('acknowledged');
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    close(){db.close()}
  });
}
