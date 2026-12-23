// LIVE-07: strictly fictional consent and participant permissions. No actual notice approval, biometrics, or guest route.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {isSyntheticManifest} from './candidate-scan.mjs';
import {openSyntheticReviewStore} from './synthetic-review-store.mjs';
const purpose='event-private-discovery';
const alias=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clock=x=>Number.isSafeInteger(x)&&x>0;
const scopeKeys=['workspace','project','event'];
const scoped=s=>s&&scopeKeys.every(k=>alias(s[k]))?JSON.stringify(scopeKeys.map(k=>s[k])):null;
const same=(a,b)=>!!a&&!!b&&scoped(a)===scoped(b)&&scoped(a)!==null;
const read=f=>{try{return f()}catch{return null}};
const safe=f=>read(f)===true;
const held=()=>({state:'manual-only',manual:'separate-authorization'});
const stateFor=(state,extra={})=>({state,manual:'separate-authorization',...extra});
const keyForStamp=stamp=>JSON.stringify(stamp);
export function openFixtureConsentBoundReview({control,cache,authorizeSubject,readPolicy,readNoticeDecision,readAdultStatus,readParticipants,authorizeMaintenance,now}={}){
 if(control===cache||!control||!cache||![authorizeSubject,readPolicy,readNoticeDecision,readAdultStatus,readParticipants,authorizeMaintenance,now].every(f=>typeof f==='function'))throw TypeError('Separate fixture stores and all independent authorities required');
 const db=new DatabaseSync(control);
 db.exec(`PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS demo_subject_choice(scope TEXT NOT NULL,subject TEXT NOT NULL,state TEXT NOT NULL,
  revision TEXT NOT NULL,notice TEXT,notice_digest TEXT,policy TEXT,decision_ref TEXT,recorded_at INTEGER NOT NULL,
  PRIMARY KEY(scope,subject)) STRICT;
 CREATE TABLE IF NOT EXISTS demo_fenced_fixture_manifests(stamp TEXT PRIMARY KEY,scope TEXT NOT NULL,manifest TEXT NOT NULL,dependencies TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS demo_fixture_cleanup(scope TEXT NOT NULL,withdrawn_subject TEXT NOT NULL,stamp TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','completed-fixture')),PRIMARY KEY(scope,withdrawn_subject,stamp)) STRICT;`);
 const store=openSyntheticReviewStore(cache);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const choice=(k,subject)=>db.prepare('SELECT * FROM demo_subject_choice WHERE scope=? AND subject=?').get(k,subject);
 const at=()=>{const n=read(now);return clock(n)?n:null};
 function policy(s,n){
  const p=read(()=>readPolicy(s));
  return p&&same(p.scope,s)&&p.syntheticOnly===true&&p.reviewed===true&&p.realBiometrics===false&&p.purpose===purpose&&alias(p.revision)&&alias(p.notice)&&sha(p.noticeDigest)&&clock(p.until)&&n<p.until?p:null;
 }
 const adult=(s,subject)=>{const a=read(()=>readAdultStatus(s,subject));
  return a?.approvedAdult===true&&a?.syntheticOnly===true&&same(a.scope,s)&&a.subject===subject};
 function permitted(s,subject,p){
  if(!alias(subject)||!adult(s,subject))return null;const c=choice(scoped(s),subject);
  return c?.state==='affirmed'&&c.notice===p.notice&&c.notice_digest===p.noticeDigest&&c.policy===p.revision?c:null;
 }
 function manifestCheck(manifest){
  if(!isSyntheticManifest(manifest))return null;
  const st=manifest.stamp,s=st.scope,k=scoped(s),n=at(),p=n&&policy(s,n);if(!p||!k||st.notice!==p.notice)return null;
  const own=permitted(s,st.subject,p);
  if(!own||st.consentRevision!==own.revision)return null;
  // Every asset must have an independently supplied complete, fictional participant list. No inferred age/consent.
  const deps=new Map([[st.subject,own.revision]]);
  for(const asset of manifest.assetIds){
   const roster=read(()=>readParticipants(s,asset,st.indexRevision));
   if(!roster||!same(roster.scope,s)||roster.asset!==asset||roster.indexRevision!==st.indexRevision||roster.syntheticOnly!==true||
      roster.complete!==true||!Array.isArray(roster.subjects)||!roster.subjects.length||new Set(roster.subjects).size!==roster.subjects.length)return null;
   for(const subject of roster.subjects){
    const c=permitted(s,subject,p);if(!c)return null;deps.set(subject,c.revision);
   }
  }
  return JSON.stringify([...deps].sort(([a],[b])=>a.localeCompare(b)));
 }
 function tracked(manifest,create){
  return tx(()=>{
   const dep=manifestCheck(manifest);if(!dep)return false;
   const stamp=keyForStamp(manifest.stamp),body=JSON.stringify(manifest),r=db.prepare('SELECT manifest,dependencies FROM demo_fenced_fixture_manifests WHERE stamp=?').get(stamp);
   if(r)return r.manifest===body&&r.dependencies===dep;
   if(!create)return false;
   db.prepare('INSERT INTO demo_fenced_fixture_manifests VALUES(?,?,?,?)').run(stamp,scoped(manifest.stamp.scope),body,dep);
   return true;
  });
 }
 // All content work must use this guarded fixture adapter, never an independently reopened raw cache.
 function withEligible(manifest,heldValue,fn){
  if(!isSyntheticManifest(manifest))return heldValue;
  return tx(()=>{
   const dep=manifestCheck(manifest);if(!dep)return heldValue;
   const r=db.prepare('SELECT manifest,dependencies FROM demo_fenced_fixture_manifests WHERE stamp=?').get(keyForStamp(manifest.stamp));
   return r?.manifest===JSON.stringify(manifest)&&dep===r.dependencies?fn():heldValue;
  });
 }
 const known=stamp=>isSyntheticManifest({stamp,assetIds:[]})?read(()=>JSON.parse(db.prepare('SELECT manifest FROM demo_fenced_fixture_manifests WHERE stamp=?').get(keyForStamp(stamp))?.manifest)):null;
 const authorized=(actor,s,subject,op)=>scoped(s)&&alias(subject)&&safe(()=>authorizeSubject(actor,s,subject,op));
 function receipt(actor,s,subject){
  if(!authorized(actor,s,subject,'status'))return held();
  const k=scoped(s),r=choice(k,subject);if(!r)return stateFor('not-requested');
  if(r.state==='withdrawn'){
    const pending=db.prepare("SELECT 1 FROM demo_fixture_cleanup WHERE scope=? AND withdrawn_subject=? AND status='pending' LIMIT 1").get(k,subject);
    return stateFor('withdrawn',{fixtureCleanup:pending?'pending':'settled'});
  }
  const n=at(),p=n&&policy(s,n);
  return r.state==='affirmed'&&(!p||!permitted(s,subject,p))?held():stateFor(r.state,{revision:r.revision,notice:r.notice});
 }
 return Object.freeze({
  notice(actor,s,subject){
   if(!authorized(actor,s,subject,'notice'))return held();const n=at(),p=n&&policy(s,n);
   return p?{state:'reviewed-fictional-notice',notice:p.notice,noticeDigest:p.noticeDigest,policy:p.revision,purpose,manual:'separate-authorization'}:held();
  },
  status:receipt,
  decide(actor,s,subject,ref){
   if(!alias(ref)||!authorized(actor,s,subject,'decide'))return held();
   return tx(()=>{
    const k=scoped(s),n=at(),p=n&&policy(s,n),d=read(()=>readNoticeDecision(actor,s,subject,ref));
    if(!p||!d||d.ref!==ref||!same(d.scope,s)||d.subject!==subject||d.syntheticOnly!==true||d.explicit!==true||d.notice!==p.notice||d.noticeDigest!==p.noticeDigest||d.policy!==p.revision||d.purpose!==purpose||
       !['affirmed','declined'].includes(d.choice))return held();
    const prior=choice(k,subject);
    if(prior)return prior.decision_ref===ref&&prior.state===d.choice&&prior.notice===d.notice&&prior.notice_digest===d.noticeDigest&&prior.policy===d.policy&&
      (d.choice!=='affirmed'||adult(s,subject))?stateFor(prior.state,{revision:prior.revision,notice:prior.notice}):held();
    if(d.choice==='affirmed'&&!adult(s,subject))return held();
    const rev='fixture-consent-'+randomUUID();
    db.prepare('INSERT INTO demo_subject_choice VALUES(?,?,?,?,?,?,?,?,?)').run(k,subject,d.choice,rev,d.notice,d.noticeDigest,d.policy,ref,n);
    return stateFor(d.choice,{revision:rev,notice:d.notice});
   });
  },
  // Withdrawal requires no still-current notice. Stop all dependent processing first, before cleanup can fail.
  withdraw(actor,s,subject){
   if(!authorized(actor,s,subject,'withdraw'))return held();
   const out=tx(()=>{
    const k=scoped(s),n=at();if(!n)return held();const r=choice(k,subject);
    if(r?.state==='withdrawn')return stateFor('withdrawn');
    db.prepare(`INSERT INTO demo_subject_choice VALUES(?,?,'withdrawn',?,NULL,NULL,NULL,NULL,?)
      ON CONFLICT(scope,subject) DO UPDATE SET state='withdrawn',revision=excluded.revision,recorded_at=excluded.recorded_at`).run(k,subject,'fixture-consent-'+randomUUID(),n);
    for(const m of db.prepare('SELECT stamp,dependencies FROM demo_fenced_fixture_manifests WHERE scope=?').all(k)){
     if(JSON.parse(m.dependencies).some(([s])=>s===subject))db.prepare("INSERT OR IGNORE INTO demo_fixture_cleanup VALUES(?,?,?,'pending')").run(k,subject,m.stamp);
    }
    return stateFor('withdrawn');
   });
   return out.state==='withdrawn'?receipt(actor,s,subject):out;
  },
  // Explicit internal maintenance. No real deletion or retention promise; only tracked fictional cache rows.
  settleCleanup(operator,s){
   if(!scoped(s)||!safe(()=>authorizeMaintenance(operator,s)))return held();
   return tx(()=>{
    const k=scoped(s);let completed=0;
    for(const r of db.prepare("SELECT withdrawn_subject,stamp FROM demo_fixture_cleanup WHERE scope=? AND status='pending'").all(k)){
      const result=store.withdraw(JSON.parse(r.stamp));
      if(!['erased','stale-or-withdrawn'].includes(result))continue;
      db.prepare("UPDATE demo_fixture_cleanup SET status='completed-fixture' WHERE scope=? AND withdrawn_subject=? AND stamp=?").run(k,r.withdrawn_subject,r.stamp);completed++;
    }
    return {state:'fixture-cleanup-checked',completed};
   });
  },
  putManifest(previous,manifest){
   // Commit dependency registration before any cache write. Withdrawal between this and write is denied at the second gate.
   if(!tracked(manifest,true))return 'manual-only';
   return withEligible(manifest,'manual-only',()=>store.putManifest(previous,manifest));
  },
  // Reuse the existing one-use, scoped fixture request/budget ledger; never allow a consent-only call around it.
  issueProbe(stamp,session,at,policy){const m=known(stamp);return m?withEligible(m,undefined,()=>store.issueProbe(stamp,session,at,policy)):undefined},
  consumeProbe(stamp,session,nonce,at,assessment){const m=known(stamp);return m?withEligible(m,'manual-review',()=>store.consumeProbe(stamp,session,nonce,at,assessment)):'manual-review'},
  gate(stamp){const m=known(stamp);return m?withEligible(m,null,()=>store.readCurrent(stamp)?.stamp??null):null},
  readCurrent(stamp){const m=known(stamp);return m?withEligible(m,undefined,()=>store.readCurrent(stamp)):undefined},
  commitCandidates(result){const m=known(result?.stamp);return m?withEligible(m,'manual-only',()=>store.commitCandidates(result)):'manual-only'},
  readPrivateCandidates(stamp){const m=known(stamp);return m?withEligible(m,undefined,()=>store.readPrivateCandidates(stamp)):undefined},
  close(){store.close();db.close()}
 });
}
