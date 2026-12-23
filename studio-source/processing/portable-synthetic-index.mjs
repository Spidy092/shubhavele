// Receiver-side private staging index. This is a runnable SQLite surrogate for
// an approved local/hybrid/cloud adapter, not an R2 deployment or face index.
// Only fictional asset/glyph tokens can enter. Never accepts images or vectors.
import {DatabaseSync} from 'node:sqlite';
import {collectSyntheticCandidates,isSyntheticManifest,isSyntheticStamp} from './candidate-scan.mjs';
import {examineCandidateFence,examineIndependentReadiness} from './processor-evidence.mjs';
const id=x=>typeof x==='string' && /^fixture-[a-z0-9-]+$/.test(x);
const ids=xs=>Array.isArray(xs) && Array.from(xs).every(id) && new Set(xs).size===xs.length;
const exact=(o,k)=>o!=null && typeof o==='object' && Object.keys(o).length===k.length && k.every(x=>Object.hasOwn(o,x));
const valid=t=>exact(t,['scope','mode','profile','generation','indexRevision']) &&
  exact(t.scope,['workspace','project','event']) && [t.scope.workspace,t.scope.project,t.scope.event,t.profile,t.indexRevision].every(id) &&
  ['hybrid','cloud'].includes(t.mode) && Number.isSafeInteger(t.generation) && t.generation>=0;
const stamp=t=>({scope:t.scope,mode:t.mode,profile:t.profile,generation:t.generation,indexRevision:t.indexRevision});
const key=t=>JSON.stringify([t.scope.workspace,t.scope.project,t.scope.event,t.mode,t.profile,t.generation,t.indexRevision]);
const same=(t,s)=>!!s && examineCandidateFence(s,t)==='eligible-for-current-generation-check' && t.indexRevision===s.indexRevision;
const held=reason=>({state:'manual-only',reason});
const sort=arr=>[...arr].sort();
const equal=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i]);
export function openPortableSyntheticIndex(file,{readImportGrant,readProbeGrant,readCurrentRoute,readPurgeGrant}) {
  if(![readImportGrant,readProbeGrant,readCurrentRoute].every(x=>typeof x==='function')) throw new TypeError('Missing independent authority adapters');
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS synthetic_revision(rev TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('staging','visible','invalid','retired'))) STRICT;
    CREATE TABLE IF NOT EXISTS synthetic_index_row(rev TEXT NOT NULL REFERENCES synthetic_revision(rev),asset TEXT NOT NULL,tags TEXT,
      PRIMARY KEY(rev,asset)) STRICT;
    CREATE TABLE IF NOT EXISTS synthetic_probe_once(rev TEXT NOT NULL REFERENCES synthetic_revision(rev),challenge TEXT NOT NULL,verified INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(rev,challenge)) STRICT;`);
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  const state=k=>db.prepare('SELECT state FROM synthetic_revision WHERE rev=?').get(k)?.state;
  const allowedImport=t=>valid(t) && same(t,readImportGrant(t.scope));
  const fetchTags=(k,asset)=>db.prepare('SELECT tags FROM synthetic_index_row WHERE rev=? AND asset=?').get(k,asset);
  return {
    close:()=>db.close(),
    begin(t,assetIds) {
      if(!valid(t)|| !ids(assetIds))return 'invalid-input';
      const k=key(t),planned=sort(assetIds);
      return tx(()=>{
        if(!allowedImport(t))return 'import-held';
        if(state(k)==='retired')return 'retired';
        if(state(k)){
          const prior=db.prepare('SELECT asset FROM synthetic_index_row WHERE rev=? ORDER BY asset').all(k).map(r=>r.asset);
          return equal(planned,prior)?state(k):'manifest-conflict';
        }
        db.prepare("INSERT INTO synthetic_revision VALUES(?,'staging')").run(k);
        const create=db.prepare('INSERT INTO synthetic_index_row VALUES(?,?,NULL)');
        for(const asset of planned)create.run(k,asset);
        return 'staging';
      });
    },
    stage(t,rows) {
      if(!valid(t) || !Array.isArray(rows) || !Array.from(rows).every(r=>exact(r,['asset','tags']) && id(r.asset) && ids(r.tags))) return 'invalid-input';
      const k=key(t);
      return tx(()=>{
        if(!allowedImport(t))return 'import-held';
        if(state(k)!=='staging')return 'not-staging';
        const batch=new Map();const all=rows.map(r=>[r.asset,JSON.stringify(sort(r.tags))]);
        for(const [asset,tags] of all) {
          const prior=fetchTags(k,asset);
          if(!prior)return 'outside-manifest';
          if ((batch.has(asset)&&batch.get(asset)!==tags) || (prior.tags!==null&&prior.tags!==tags)) {
            db.prepare("UPDATE synthetic_revision SET state='invalid' WHERE rev=?").run(k);return 'conflicting-evidence';
          }
          batch.set(asset,tags);
        }
        const set=db.prepare('UPDATE synthetic_index_row SET tags=? WHERE rev=? AND asset=?');
        for(const [asset,tags] of batch)set.run(tags,k,asset);
        return 'staged';
      });
    },
    // Explicit receiver-side erasure invalidates this entire immutable shard,
    // not an individual synthetic tag. A successor must use a new revision.
    // Caller coordinates separate session/candidate-cache erasure.
    retire(t) {
      if(!valid(t) || typeof readPurgeGrant!=='function')return 'retirement-held';
      const k=key(t);
      return tx(()=>{
        if(!same(t,readPurgeGrant(t.scope)))return 'retirement-held';
        // Record tombstone even if deletion arrived before its data.
        db.prepare("INSERT INTO synthetic_revision VALUES(?,'retired') ON CONFLICT(rev) DO UPDATE SET state='retired'").run(k);
        db.prepare('DELETE FROM synthetic_index_row WHERE rev=?').run(k);
        db.prepare('DELETE FROM synthetic_probe_once WHERE rev=?').run(k);
        return 'retired';
      });
    },
    seal(t) {
      if(!valid(t))return 'invalid-input';
      const k=key(t);
      return tx(()=>{
        if(!allowedImport(t))return 'import-held';
        const s=state(k);if(s==='visible')return 'visible';if(s!=='staging')return 'not-staging';
        if(db.prepare('SELECT 1 FROM synthetic_index_row WHERE rev=? AND tags IS NULL LIMIT 1').get(k))return 'incomplete';
        db.prepare("UPDATE synthetic_revision SET state='visible' WHERE rev=?").run(k);
        return 'visible';
      });
    },
    // Trusted probe grant exists outside staged data, contains an independent
    // expected reference set and one-time challenge. No guest-supplied labels.
    probe(t) {
      if(!valid(t))return 'probe-unavailable';
      const k=key(t);
      return tx(()=>{
        const g=readProbeGrant(t.scope);
        if(!g || !same(t,g.target) || !id(g.subject) || !id(g.challenge?.id) || !ids(g.challenge.expectedAssetIds) ||
          !g.challenge.expectedAssetIds.length || state(k)!=='visible')return 'probe-unavailable';
        if(!db.prepare('INSERT OR IGNORE INTO synthetic_probe_once(rev,challenge) VALUES(?,?)').run(k,g.challenge.id).changes)return 'challenge-used';
        const assetIds=db.prepare('SELECT asset,tags FROM synthetic_index_row WHERE rev=? ORDER BY asset').all(k)
          .filter(r=>JSON.parse(r.tags).includes(g.subject)).map(r=>r.asset);
        // Processor executes new lookup after visibility; doesn't copy an earlier guest result.
        const verified=examineIndependentReadiness({...t,challenge:g.challenge},{visible:{...t,status:'observed-visible'},
          probe:{...t,status:'completed',fresh:true,independent:true,challengeId:g.challenge.id,assetIds}});
        if(verified==='current-independent-probe-verified')db.prepare('UPDATE synthetic_probe_once SET verified=1 WHERE rev=? AND challenge=?').run(k,g.challenge.id);
        return verified;
      });
    },
    async query(manifest,readGate,pageSize) {
      if(!isSyntheticManifest(manifest) || !Number.isSafeInteger(pageSize) || pageSize<1) return held('unknown-manifest');
      const t=stamp(manifest.stamp);if(!valid(t))return held('consent-or-route-changed');
      const k=key(t), independentlyVisible=r=>same(t,r) && id(r.probeId) &&
        db.prepare('SELECT verified FROM synthetic_probe_once WHERE rev=? AND challenge=?').get(k,r.probeId)?.verified===1;
      const snap=structuredClone(manifest),subject=snap.stamp.subject;
      // Only reveal transfer progress after confirming the person can ask
      // about this exact snapshot; otherwise disclose no event/route detail.
      try {
        const g=await readGate(),r=readCurrentRoute(t.scope);
        if(!isSyntheticStamp(g) || !same(t,g) || !same(t,r) ||
          ['subject','notice','consentRevision'].some(f=>snap.stamp[f]!==g[f])) return held('consent-or-route-changed');
        if(!independentlyVisible(r)) return held('incomplete-coverage');
      } catch {return held('processor-unavailable');}
      const current=()=>independentlyVisible(readCurrentRoute(t.scope))?readGate():undefined;
      return collectSyntheticCandidates({enabled:true,manifest:snap,readGate:current,readPage:cursor=>{
        if(state(k)!=='visible')throw new Error('not independently visible');
        const start=cursor===null?0:Number(cursor.slice('fixture-page-'.length));
        const assets=snap.assetIds.slice(start,start+pageSize);
        const rows=assets.map(asset=>{
          const row=fetchTags(k,asset);if(!row||row.tags===null)throw new Error('missing row');
          return {asset,candidate:JSON.parse(row.tags).includes(subject)};
        });
        const end=start+rows.length;
        return {stamp:snap.stamp,rows,next:end===snap.assetIds.length?null:'fixture-page-'+end};
      }});
    },
  };
}
