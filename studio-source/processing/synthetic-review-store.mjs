// Isolated, non-shipping SQLite candidate cache. No weights, identity data,
// image I/O, guest endpoint, or permission to release anything. Current scope
// snapshots come ONLY from an independently authorized fixture-side caller.
import {randomUUID} from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isSyntheticManifest, isSyntheticStamp } from './candidate-scan.mjs';
const alias=v=>typeof v==='string' && /^fixture-[a-z0-9-]+$/.test(v);
const clock=n=>Number.isSafeInteger(n) && n>=0;
const aliases = s=>[s.scope.workspace,s.scope.project,s.scope.event,s.subject];
const scopeKey=s=>JSON.stringify(aliases(s));
const stampKey=s=>JSON.stringify([...aliases(s),s.mode,s.generation,s.profile,s.notice,s.consentRevision,s.indexRevision]);
const okIds=ids=>Array.isArray(ids) && Array.from(ids).every(v=>typeof v==='string' && /^fixture-[a-z0-9-]+$/.test(v)) && new Set(ids).size===ids.length;

/** A file created for this rehearsal only. No production migration or grants. */
export function openSyntheticReviewStore(path=':memory:') {
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS fixture_review_scope(
      key TEXT PRIMARY KEY, revision TEXT, manifest TEXT, reviewed_candidates TEXT, withdrawn INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS fixture_used_revision(key TEXT NOT NULL, revision TEXT NOT NULL,
      PRIMARY KEY(key,revision)) STRICT;
    CREATE TABLE IF NOT EXISTS fixture_probe_policy(key TEXT PRIMARY KEY,rules TEXT NOT NULL,last_clock INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS fixture_probe_request(nonce TEXT PRIMARY KEY,key TEXT NOT NULL,revision TEXT NOT NULL,
      session TEXT NOT NULL,issued INTEGER NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS fixture_probe_budget ON fixture_probe_request(key,issued);`);
  const read=(key)=>db.prepare('SELECT * FROM fixture_review_scope WHERE key=?').get(key);
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r=fn(); db.exec('COMMIT');return r; }
    catch(e){ db.exec('ROLLBACK');throw e; }
  }
  const current=(s,r)=>isSyntheticStamp(s) && !!r && !r.withdrawn && r.revision===stampKey(s);
  return {
    close:()=>db.close(),
    // Fixture-only, trusted operator input: a QR or user-provided capture flag
    // cannot issue a session grant. Durations and query budget are explicit
    // test inputs, NOT defaults or approved commercial/security policy.
    issueProbe(stamp,session,now,policy) {
      if (!isSyntheticStamp(stamp) || !alias(session) || !clock(now) || !policy ||
          !clock(policy.validFor) || !policy.validFor || !clock(now+policy.validFor) ||
          !clock(policy.window) || !policy.window || !clock(policy.max) || !policy.max) return undefined;
      const k=scopeKey(stamp);
      return atomic(()=>{
        if(!current(stamp,read(k))) return undefined;
        const rev=stampKey(stamp), rules=JSON.stringify([policy.validFor,policy.window,policy.max]);
        const prior=db.prepare('SELECT rules,last_clock FROM fixture_probe_policy WHERE key=?').get(k);
        if (prior && (prior.rules!==rules || prior.last_clock>now)) return undefined;
        db.prepare(`INSERT INTO fixture_probe_policy VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET last_clock=excluded.last_clock`).run(k,rules,now);
        const budget=db.prepare('SELECT COUNT(*) AS n FROM fixture_probe_request WHERE key=? AND issued>?').get(k,now-policy.window).n;
        if (budget>=policy.max) return undefined; // across sessions, in-flight requests included
        const nonce=randomUUID(); // opaque synthetic request ID, never a real access token
        db.prepare('DELETE FROM fixture_probe_request WHERE key=? AND issued<=? AND expires<=?').run(k,now-policy.window,now);
        db.prepare('INSERT INTO fixture_probe_request VALUES(?,?,?,?,?,?,0)').run(nonce,k,rev,session,now,now+policy.validFor);
        return nonce;
      });
    },
    consumeProbe(stamp,session,nonce,now,sourceAssessment) {
      const held='manual-review'; // no information about which value failed
      if(!isSyntheticStamp(stamp) || !alias(session) || typeof nonce!=='string' || nonce.length!==36 || !clock(now)) return held;
      const k=scopeKey(stamp);
      return atomic(()=>{
        if (!current(stamp,read(k))) return held;
        const policy=db.prepare('SELECT last_clock FROM fixture_probe_policy WHERE key=?').get(k);
        if(!policy || now<policy.last_clock)return held;
        const consumed=db.prepare(`UPDATE fixture_probe_request SET used=1
          WHERE nonce=? AND key=? AND revision=? AND session=? AND issued<=? AND expires>? AND used=0`)
          .run(nonce,k,stampKey(stamp),session,now,now).changes;
        if(!consumed)return held;
        db.prepare('UPDATE fixture_probe_policy SET last_clock=? WHERE key=?').run(now,k);
        // This label is set by a trusted simulation, not evidence of human
        // liveness. There is no route accepting it. Unknown/screenshot/reused
        // sources consume their request and cannot be reclassified on replay.
        return sourceAssessment==='fixture-observed-fresh'?'candidate-evaluation-only':held;
      });
    },

    // Explicit privileged fixture setup; bootstrap only once. Prevent ABA
    // (the same revision cannot be restored to make an old worker current).
    putManifest(previous,manifest) {
      if (!isSyntheticManifest(manifest)) return 'invalid-manifest';
      const next=manifest.stamp,key=scopeKey(next),revision=stampKey(next);
      return atomic(()=>{
        const prior=read(key);
        if ((previous===null && prior) ||
            (previous!==null && (!current(previous,prior) || scopeKey(previous)!==key))) return 'stale-or-withdrawn';
        const desc=JSON.stringify({stamp:next,assetIds:manifest.assetIds});
        if (!db.prepare('INSERT OR IGNORE INTO fixture_used_revision VALUES(?,?)').run(key,revision).changes) return 'revision-reused';
        db.prepare(`INSERT INTO fixture_review_scope VALUES(?,?,?,NULL,0)
          ON CONFLICT(key) DO UPDATE SET revision=excluded.revision, manifest=excluded.manifest,reviewed_candidates=NULL`)
          .run(key,revision,desc);
        return 'current';
      });
    },
    readCurrent(stamp) {
      if (!isSyntheticStamp(stamp)) return undefined;
      const r=read(scopeKey(stamp));
      return current(stamp,r)?JSON.parse(r.manifest):undefined;
    },
    // Validate against the current exhaustive manifest in the same transaction
    // as storing the result. Empty checks, like positives, are version-bound.
    commitCandidates(result) {
      const stamp=result?.stamp;
      if(result?.state!=='candidate-review-only' || !isSyntheticStamp(stamp) || !okIds(result.candidateIds)) return 'invalid-result';
      const key=scopeKey(stamp),encoded=JSON.stringify([...result.candidateIds].sort());
      return atomic(()=>{
        const r=read(key); if(!current(stamp,r)) return 'stale-or-withdrawn';
        const approved=new Set(JSON.parse(r.manifest).assetIds);
        if(result.examined!==approved.size || result.candidateIds.some(id=>!approved.has(id))) return 'invalid-coverage';
        if(r.reviewed_candidates!==null) return r.reviewed_candidates===encoded?'replayed':'conflicting-result';
        db.prepare('UPDATE fixture_review_scope SET reviewed_candidates=? WHERE key=?').run(encoded,key);
        return 'recorded-for-review';
      });
    },
    // Internal operator seam only. A stored result must never be given to an
    // end-user; manual approval and asset delivery are separately authorized.
    readPrivateCandidates(stamp) {
      if(!isSyntheticStamp(stamp)) return undefined;
      const r=read(scopeKey(stamp));
      return current(stamp,r) && r.reviewed_candidates!==null ? JSON.parse(r.reviewed_candidates) : undefined;
    },
    withdraw(stamp) {
      if(!isSyntheticStamp(stamp)) return 'invalid-request';
      const key=scopeKey(stamp);
      return atomic(()=>{
        const r=read(key); if(!current(stamp,r)) return 'stale-or-withdrawn';
        db.prepare('UPDATE fixture_review_scope SET revision=NULL,manifest=NULL,reviewed_candidates=NULL,withdrawn=1 WHERE key=?').run(key);
        db.prepare('DELETE FROM fixture_used_revision WHERE key=?').run(key);
        db.prepare('DELETE FROM fixture_probe_request WHERE key=?').run(key);
        db.prepare('DELETE FROM fixture_probe_policy WHERE key=?').run(key);
        return 'erased'; // terminal scope tombstone, no photos or model results
      });
    }
  };
}
