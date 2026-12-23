// Local verification adapter, deliberately unable to send HTTP, load pixels,
// configure credentials, read cookies, activate tags or contact an ad service.
import {eraseMetaThrough} from './withdrawal-recovery.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {allowed,mockProjection,vendors,publicSurface,epoch,uuid,validRevision,tenantOK,exact} from './providers.mjs';
const keys=['tenant','eventKey','consentRef','noticeVersion','consentRevision','name','surface','eventTime'];
const base=(e,t,n)=>exact(e,keys)&&e.tenant===t&&e.noticeVersion===n&&uuid(e.eventKey)&&uuid(e.consentRef)&&
  validRevision(e.consentRevision)&&epoch(e.eventTime);
const same=(a,b)=>keys.every(k=>a[k]===b[k]);
const unavailable=Symbol('lookup-unavailable');
const policyOK=p=>p&&['leaseMs','retryMs','maxAttempts'].every(k=>Number.isSafeInteger(p[k])&&p[k]>0);
const stamp=(r)=>Object.fromEntries(keys.map(k=>[k,r[k]]));
export function openMockAdsOutbox(file,{enabled=false,tenant,noticeVersion,readConsent,readConsentAtEvent,readPublicEvent,readVerifiedPurchase,now,policy}={}) {
  if(!tenantOK(tenant)||typeof noticeVersion!=='string'||!/^[a-z0-9.-]{1,64}$/.test(noticeVersion)||
      ![readConsent,readConsentAtEvent,readPublicEvent,readVerifiedPurchase,now].every(f=>typeof f==='function') || !policyOK(policy))throw new TypeError('Missing synthetic tenant, policy or authority');
  const db=new DatabaseSync(file);db.exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS ad_mock_event(tenant TEXT NOT NULL,eventKey TEXT NOT NULL,consentRef TEXT NOT NULL,noticeVersion TEXT NOT NULL,
      consentRevision INTEGER NOT NULL,name TEXT NOT NULL,surface TEXT NOT NULL,eventTime INTEGER NOT NULL,receipt TEXT,PRIMARY KEY(tenant,eventKey)) STRICT;
    CREATE TABLE IF NOT EXISTS ad_mock_delivery(tenant TEXT NOT NULL,eventKey TEXT NOT NULL,provider TEXT NOT NULL,state TEXT NOT NULL,
      due INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,nonce TEXT,expires INTEGER,PRIMARY KEY(tenant,eventKey,provider),
      FOREIGN KEY(tenant,eventKey) REFERENCES ad_mock_event(tenant,eventKey) ON DELETE CASCADE) STRICT;
    CREATE INDEX IF NOT EXISTS ad_mock_due ON ad_mock_delivery(tenant,state,due);
    CREATE UNIQUE INDEX IF NOT EXISTS ad_mock_one_receipt ON ad_mock_event(tenant,receipt) WHERE receipt IS NOT NULL;
    CREATE INDEX IF NOT EXISTS ad_mock_consent ON ad_mock_event(tenant,consentRef,consentRevision);
    CREATE TABLE IF NOT EXISTS ad_mock_meta_veto(tenant TEXT NOT NULL,consentRef TEXT NOT NULL,throughRevision INTEGER NOT NULL,PRIMARY KEY(tenant,consentRef)) STRICT;
    CREATE TABLE IF NOT EXISTS ad_mock_revoked(tenant TEXT NOT NULL,consentRef TEXT NOT NULL,throughRevision INTEGER NOT NULL,
      PRIMARY KEY(tenant,consentRef)) STRICT;`);
  const captured=[]; // ephemeral mock only, not personal/customer analytics
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  const clock=()=>{const x=now();if(!epoch(x))throw new TypeError('Invalid clock');return x};
  const banned=e=>(db.prepare('SELECT throughRevision FROM ad_mock_revoked WHERE tenant=? AND consentRef=?').get(tenant,e.consentRef)?.throughRevision??0)>=e.consentRevision;
  const consent=e=>{try{return readConsent(tenant,e.consentRef)}catch{return unavailable}};
  const then=e=>{try{return readConsentAtEvent(tenant,e.eventKey)}catch{return unavailable}};
  const eligible=(v,e,current,atEvent)=>allowed(v,e,current,noticeVersion) && allowed(v,e,atEvent,noticeVersion) &&
    (!v.startsWith('meta_') || (db.prepare('SELECT throughRevision FROM ad_mock_meta_veto WHERE tenant=? AND consentRef=?').get(tenant,e.consentRef)?.throughRevision??0)<e.consentRevision);
  const source=(name,key)=>{
    try {
      if(name!=='purchase_confirmed')return readPublicEvent(tenant,key);
      const payment=readVerifiedPurchase(tenant,key);
      if(!base(payment,tenant,noticeVersion))return undefined;
      const fact=readPublicEvent(tenant,payment.eventKey);
      // Intake observes the source at or after trusted payment confirmation; it
      // must agree on the complete consent stamp, not independently invent it.
      if(!base(fact,tenant,noticeVersion)||fact.eventTime<payment.eventTime||
        keys.some(k=>k!=='eventTime' && fact[k]!==payment[k]))return undefined;
      return payment;
    } catch {return unavailable;}
  };
  const lookup=k=>db.prepare('SELECT * FROM ad_mock_event WHERE tenant=? AND eventKey=?').get(tenant,k);
  const drop=k=>db.prepare('DELETE FROM ad_mock_delivery WHERE tenant=? AND eventKey=? AND provider=?').run(tenant,k.eventKey,k.provider);
  function enqueue(name,ref) {
    if(enabled!==true || !uuid(ref))return 'suppressed';
    return tx(()=>{
      const e=source(name,ref),buy=name==='purchase_confirmed';
      if(!base(e,tenant,noticeVersion)||e.eventTime>clock()||banned(e) ||
        (buy ? e.name!=='purchase_confirmed'||e.surface!=='server_billing' :
          e.eventKey!==ref||!Object.hasOwn(publicSurface,e.name)||!publicSurface[e.name].includes(e.surface)))return 'suppressed';
      const c=consent(e),atEvent=then(e),routes=vendors.filter(v=>eligible(v,e,c,atEvent));
      if(!routes.length)return 'suppressed'; // NOT buffered to replay if consent later changes
      const receipt=buy?ref:null,prior=lookup(e.eventKey);
      if(prior)return same(e,prior)&&prior.receipt===receipt?'existing':'conflict';
      if(receipt && db.prepare('SELECT 1 FROM ad_mock_event WHERE tenant=? AND receipt=?').get(tenant,receipt))return 'conflict';
      db.prepare('INSERT INTO ad_mock_event VALUES(?,?,?,?,?,?,?,?,?)').run(...keys.map(k=>e[k]),receipt);
      const add=db.prepare("INSERT INTO ad_mock_delivery(tenant,eventKey,provider,state,due) VALUES(?,?,?,'ready',?)");
      for(const v of routes)add.run(tenant,e.eventKey,v,clock());
      return 'queued';
    });
  }
  return {
    close:()=>db.close(), readMockNetwork:()=>structuredClone(captured),
    // Only trusted first-party lookup output crosses this boundary; callers
    // cannot hand in event names, amounts, attribution parameters or proof.
    enqueuePublic:eventKey=>enqueue('public',eventKey),
    enqueueVerifiedPurchase:receipt=>enqueue('purchase_confirmed',receipt),
    withdraw(consentRef,throughRevision) {
      if(!uuid(consentRef)||!validRevision(throughRevision))return false;
      return tx(()=>{
        db.prepare(`INSERT INTO ad_mock_revoked VALUES(?,?,?) ON CONFLICT(tenant,consentRef) DO UPDATE
          SET throughRevision=MAX(ad_mock_revoked.throughRevision,excluded.throughRevision)`).run(tenant,consentRef,throughRevision);
        db.prepare('DELETE FROM ad_mock_event WHERE tenant=? AND consentRef=? AND consentRevision<=?').run(tenant,consentRef,throughRevision);
        return true; // already-emitted packets cannot be recalled
      });
    },
    withdrawMeta(consentRef,throughRevision) {
      if(!uuid(consentRef)||!validRevision(throughRevision))return false;
      return tx(()=>{eraseMetaThrough(db,tenant,consentRef,throughRevision);return true;});
    },
    claim() {
      if(enabled!==true)return undefined;
      return tx(()=>{
        const t=clock();
        db.prepare("UPDATE ad_mock_delivery SET state='held',nonce=NULL,expires=NULL WHERE tenant=? AND state='claimed' AND expires<=? AND attempts>=?").run(tenant,t,policy.maxAttempts);
        const row=db.prepare(`SELECT eventKey,provider FROM ad_mock_delivery WHERE tenant=? AND
          ((state='ready' AND due<=?) OR (state='claimed' AND expires<=?))
          ORDER BY CASE WHEN state='claimed' THEN expires ELSE due END,rowid LIMIT 1`).get(tenant,t,t);
        if(!row)return undefined;
        const nonce=randomUUID();db.prepare("UPDATE ad_mock_delivery SET state='claimed',attempts=attempts+1,nonce=?,expires=? WHERE tenant=? AND eventKey=? AND provider=?")
          .run(nonce,t+policy.leaseMs,tenant,row.eventKey,row.provider);
        return {...row,nonce};
      });
    },
    deliver(claim,outcome='accept') {
      if(enabled!==true || !exact(claim,['eventKey','provider','nonce']) || !uuid(claim.nonce)||!uuid(claim.eventKey)||
        !vendors.includes(claim.provider)||!['accept','retry-before-send','unknown-after-send'].includes(outcome))return 'suppressed';
      return tx(()=>{
        const t=clock(),j=db.prepare("SELECT attempts FROM ad_mock_delivery WHERE tenant=? AND eventKey=? AND provider=? AND state='claimed' AND nonce=? AND expires>?")
          .get(tenant,claim.eventKey,claim.provider,claim.nonce,t);
        if(!j)return 'superseded';
        const raw=lookup(claim.eventKey),e=stamp(raw),fresh=source(e.name,raw.receipt??e.eventKey);
        const c=consent(e),atEvent=then(e);
        if(c===unavailable||fresh===unavailable||atEvent===unavailable) {
          const state=j.attempts>=policy.maxAttempts?'held':'ready';
          db.prepare('UPDATE ad_mock_delivery SET state=?,due=?,nonce=NULL,expires=NULL WHERE tenant=? AND eventKey=? AND provider=?')
            .run(state,t+policy.retryMs,tenant,e.eventKey,claim.provider);
          return state; // don't emit when authority is temporarily unreadable
        }
        if(!base(fresh,tenant,noticeVersion)||!same(e,fresh)||banned(e)||!eligible(claim.provider,e,c,atEvent)) {drop(claim);return 'suppressed';}
        // Meta documents same-name/id deduplication within 48 hours. Use a
        // conservative EVENT-time cutoff; never replay an ambiguous packet
        // beyond that window as a fresh conversion. Not a retention policy.
        if(claim.provider.startsWith('meta_') && (t<e.eventTime || t-e.eventTime>=48*60*60*1000)) {
          db.prepare("UPDATE ad_mock_delivery SET state='held',nonce=NULL,expires=NULL WHERE tenant=? AND eventKey=? AND provider=?").run(tenant,e.eventKey,claim.provider);
          return 'held';
        }
        const payload=mockProjection(claim.provider,e,{...c,
          ad_personalization:c.ad_personalization===true&&atEvent.ad_personalization===true,
          analytics_storage:c.analytics_storage===true&&atEvent.analytics_storage===true},noticeVersion);
        if(!payload){drop(claim);return 'suppressed';}
        // The SQLite transaction serializes this synchronous mock handoff with
        // the LOCAL withdrawal marker; no network I/O takes place in a lock.
        if(outcome!=='retry-before-send')captured.push(payload);
        const state=outcome==='accept'?'sent':j.attempts>=policy.maxAttempts?'held':'ready';
        db.prepare('UPDATE ad_mock_delivery SET state=?,due=?,nonce=NULL,expires=NULL WHERE tenant=? AND eventKey=? AND provider=?')
          .run(state,t+policy.retryMs,tenant,e.eventKey,claim.provider);
        return state;
      });
    },
    counts(){return Object.fromEntries(db.prepare('SELECT state,COUNT(*) AS n FROM ad_mock_delivery WHERE tenant=? GROUP BY state').all(tenant).map(x=>[x.state,x.n]));},
  };
}
