// Private operator sweep over the mock SQLite ledger only, no tag, SDK, provider
// or notification. readConsent is a trusted LOCAL synchronous authority.
// Do not call a remote service while holding the SQLite writer lock.
import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
import {tenantOK,uuid,validRevision} from './providers.mjs';
// Caller must hold a writer transaction. Keep only the narrow opt-out marker
// when this was a Meta-only event, rather than retaining old event details as
// an idempotency tombstone. A new later consent revision may grant new events.
export function eraseMetaThrough(db,tenant,ref,revision) {
  db.prepare(`INSERT INTO ad_mock_meta_veto VALUES(?,?,?) ON CONFLICT(tenant,consentRef) DO UPDATE
    SET throughRevision=MAX(ad_mock_meta_veto.throughRevision,excluded.throughRevision)`).run(tenant,ref,revision);
  const erasedJobs=db.prepare(`DELETE FROM ad_mock_delivery WHERE tenant=? AND provider IN ('meta_pixel','meta_capi') AND eventKey IN
      (SELECT eventKey FROM ad_mock_event WHERE tenant=? AND consentRef=? AND consentRevision<=?)`)
    .run(tenant,tenant,ref,revision).changes;
  const erasedEvents=db.prepare(`DELETE FROM ad_mock_event WHERE tenant=? AND consentRef=? AND consentRevision<=?
      AND NOT EXISTS(SELECT 1 FROM ad_mock_delivery j WHERE j.tenant=ad_mock_event.tenant AND j.eventKey=ad_mock_event.eventKey)`)
    .run(tenant,ref,revision).changes;
  return {erasedEvents,erasedJobs};
}
export function sweepMissedWithdrawals({file,tenant,readConsent,limit,after=null}) {
  if(!existsSync(file) || !tenantOK(tenant) || typeof readConsent!=='function' ||
     !Number.isSafeInteger(limit) || limit<1 || limit>1000 ||
     (after!==null && (!uuid(after.consentRef) || !validRevision(after.consentRevision))))
    throw new TypeError('Expected an existing mock ledger and a bounded, scoped operator scan');
  const db=new DatabaseSync(file);try {
    db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA secure_delete=ON;BEGIN IMMEDIATE;');
    try {
      const rows=db.prepare(`SELECT consentRef,consentRevision,MIN(noticeVersion) AS minNotice,MAX(noticeVersion) AS maxNotice FROM ad_mock_event WHERE tenant=? AND
        (consentRef>? OR (consentRef=? AND consentRevision>?)) GROUP BY consentRef,consentRevision ORDER BY consentRef,consentRevision LIMIT ?`)
        .all(tenant,after?.consentRef??'',after?.consentRef??'',after?.consentRevision??0,limit+1);
      const report={checked:0,erasedEvents:0,erasedJobs:0,unavailable:0,next:null};
      for(const e of rows.slice(0,limit)) {
        report.checked++;
        let c;try{c=readConsent(tenant,e.consentRef)}catch{}
        if(c?.tenant!==tenant || c?.consentRef!==e.consentRef || !validRevision(c?.consentRevision) ||
           c.consentRevision<e.consentRevision || typeof c.withdrawn!=='boolean' || typeof c.noticeVersion!=='string') {
          report.unavailable++;continue; // never guess a withdrawal; final delivery gate independently fails closed
        }
        let through=0;
        if(c.withdrawn || c.ad_storage===false || c.ad_user_data===false)through=c.consentRevision;
        else if(c.consentRevision>e.consentRevision)through=c.consentRevision-1;
        else if(c.noticeVersion!==e.minNotice || c.noticeVersion!==e.maxNotice)through=e.consentRevision;
        if(through>0) {
          db.prepare(`INSERT INTO ad_mock_revoked VALUES(?,?,?) ON CONFLICT(tenant,consentRef) DO UPDATE
            SET throughRevision=MAX(ad_mock_revoked.throughRevision,excluded.throughRevision)`).run(tenant,e.consentRef,through);
          report.erasedJobs+=db.prepare(`SELECT COUNT(*) AS n FROM ad_mock_delivery j JOIN ad_mock_event e USING(tenant,eventKey)
            WHERE e.tenant=? AND e.consentRef=? AND e.consentRevision<=?`).get(tenant,e.consentRef,through).n;
          report.erasedEvents+=db.prepare('DELETE FROM ad_mock_event WHERE tenant=? AND consentRef=? AND consentRevision<=?').run(tenant,e.consentRef,through).changes;
        } else if(c.meta_ads===false) {
          // Google may retain its own separately permitted purchase. The Meta
          // pair should disappear even if a previously claimed worker wakes up.
          const erased=eraseMetaThrough(db,tenant,e.consentRef,e.consentRevision);
          report.erasedEvents+=erased.erasedEvents;report.erasedJobs+=erased.erasedJobs;
        }
      }
      if(rows.length>limit){const z=rows[limit-1];report.next={consentRef:z.consentRef,consentRevision:z.consentRevision};}
      db.exec('COMMIT');return report; // cursor internal only; never transmit it to an advertiser
    }catch(e){db.exec('ROLLBACK');throw e;}
  }finally{db.close();}
}
