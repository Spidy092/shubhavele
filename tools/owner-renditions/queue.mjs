// Local-only Node worker. Never import native image codecs into the Cloudflare app.
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { imageInfo } from '../../workers/application/media.mjs';
const require = createRequire(import.meta.url);
const digest = b => createHash('sha256').update(b).digest('hex');
const positive = n => Number.isSafeInteger(n) && n > 0;
const types = new Set(['image/jpeg','image/png','image/webp']);
const id = x => typeof x === 'string' && x.length > 0 && x.length <= 256;
const fields = ['owner','invitation','asset'];
const args = s => fields.map(k => s[k]);
const where = 'owner=? AND invitation=? AND asset=?';
function validateScope(s) {
  if (!s || !fields.every(k => id(s[k]))) throw new TypeError('invalid scope');
}
class InvalidSource extends Error {}
const bad = reason => { throw new InvalidSource(reason); };

// The path comes from a trusted private immutable-object map, never the owner/browser.
// A bounded read also detects an incomplete copy or growth since the intake receipt.
export async function readPrivateFile(path, expectedBytes, maxBytes) {
  if (!positive(expectedBytes) || expectedBytes > maxBytes) bad('source-size');
  const file = await open(path, 'r');
  try {
    if ((await file.stat()).size !== expectedBytes) bad('source-size');
    const bytes = Buffer.alloc(expectedBytes + 1);
    let n = 0;
    while (n < bytes.length) {
      const { bytesRead } = await file.read(bytes, n, bytes.length - n, n);
      if (!bytesRead) break;
      n += bytesRead;
    }
    if (n !== expectedBytes) bad('source-size');
    return bytes.subarray(0,n);
  } finally { await file.close(); }
}

async function webp(source, mime, p) {
  const info = imageInfo(source);
  if (!info || info.mime !== mime) bad('unsupported-image');
  if (!positive(info.width) || !positive(info.height) || info.width * info.height > p.maxPixels)
    bad('source-dimensions');
  const sharp = require('sharp');
  // Full decode is necessary: header validation alone cannot establish usable pixels.
  const img = sharp(source,{failOn:'warning',limitInputPixels:p.maxPixels});
  let output;
  try {
    output = await img.autoOrient().resize({width:p.width,height:p.height,fit:'inside',
      withoutEnlargement:true}).webp({quality:p.quality}).toBuffer({resolveWithObject:true});
  } catch (_) { bad('decode-failed'); }
  if (output.data.length > p.maxOutputBytes) bad('rendition-size');
  return output;
}

// All numbers are explicit adapter policy, not default customer entitlements. One
// ledger uses one immutable profile: changing it requires a separately versioned ledger.
export class OwnerRenditions {
  constructor({file, policy, lookup, readSource, now = Date.now}) {
    for (const k of ['width','height','quality','maxPixels','maxInputBytes','maxOutputBytes',
      'maxOwnerBytes','leaseMs','retryMs','maxAttempts'])
      if (!positive(policy?.[k])) throw new TypeError('missing rendition policy: '+k);
    if (policy.quality > 100 || policy.width * policy.height > policy.maxPixels)
      throw new TypeError('invalid output policy');
    if (typeof lookup !== 'function' || typeof readSource !== 'function') throw new TypeError('missing source adapter');
    this.p=Object.freeze({...policy}); this.lookup=lookup; this.readSource=readSource; this.now=now;
    this.db=new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS spec(id INTEGER PRIMARY KEY, profile TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS job(
        owner TEXT, invitation TEXT, asset TEXT, revision INTEGER NOT NULL, hash TEXT NOT NULL,
        size INTEGER NOT NULL, mime TEXT NOT NULL, state TEXT NOT NULL, reason TEXT, attempts INTEGER NOT NULL DEFAULT 0,
        due INTEGER NOT NULL, token TEXT, expires INTEGER, goodRevision INTEGER, good BLOB, goodHash TEXT,
        width INTEGER, height INTEGER, PRIMARY KEY(owner,invitation,asset));
      CREATE INDEX IF NOT EXISTS pending_rendition ON job(state,due,expires);`);
    const profile=JSON.stringify(Object.entries(this.p).sort(([a],[b])=>a.localeCompare(b)));
    // Atomic initialize-if-absent, followed by exact equality, also across processes.
    this.db.prepare('INSERT OR IGNORE INTO spec VALUES(1,?)').run(profile);
    if (this.db.prepare('SELECT profile FROM spec WHERE id=1').get().profile!==profile) {
      this.db.close(); throw new Error('incompatible ledger profile');
    }
  }
  close(){this.db.close();}
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); this.db.exec('COMMIT'); return result; }
    catch(e){this.db.exec('ROLLBACK'); throw e;}
  }
  // lookup must synchronously consult authoritative private owner/asset membership,
  // returning null when revoked; it must never trust a browser-supplied receipt.
  receipt(s) {
    validateScope(s);
    const r=this.lookup(Object.freeze({...s}));
    if (!r || !fields.every(k=>r[k]===s[k]) || !positive(r.revision) || !/^[a-f0-9]{64}$/.test(r.hash)
        || !positive(r.size) || r.size > this.p.maxInputBytes || !types.has(r.mime)) return null;
    return r;
  }
  enqueue(s) {
    const r=this.receipt(s); if (!r) return 'not-available';
    return this.tx(()=>{
      const prior=this.db.prepare('SELECT revision, hash, size, mime, state FROM job WHERE '+where).get(...args(s));
      if(prior && r.revision < prior.revision) return 'stale-source';
      if(prior && r.revision===prior.revision) {
        if(r.hash!==prior.hash || r.size!==prior.size || r.mime!==prior.mime) return 'conflicting-receipt';
        return prior.state;
      }
      this.db.prepare(`INSERT INTO job (owner,invitation,asset,revision,hash,size,mime,state,due)
        VALUES(?,?,?,?,?,?,?,'queued',?) ON CONFLICT(owner,invitation,asset) DO UPDATE SET
        revision=excluded.revision,hash=excluded.hash,size=excluded.size,mime=excluded.mime,
        state='queued',reason=NULL,attempts=0,due=excluded.due,token=NULL,expires=NULL`)
        .run(...args(s),r.revision,r.hash,r.size,r.mime,this.now());
      return 'queued';
    });
  }
  valid(s,row) {
    const r=this.receipt(s);
    return Boolean(r && r.hash===row.hash && r.size===row.size && r.mime===row.mime && r.revision===row.revision);
  }
  status(s) {
    if(!this.receipt(s)) return null;
    const row=this.db.prepare('SELECT revision,hash,size,mime,state,reason,attempts,goodRevision FROM job WHERE '+where).get(...args(s));
    if(!row || !this.valid(s,row)) return null;
    const {revision,state,reason,attempts,goodRevision}=row;
    return {revision,state,reason,attempts,goodRevision};
  }
  // Private fallback for editor only. Publication must use its separately verified,
  // frozen version; this API deliberately generates no public link.
  read(s,{allowPrevious=false}={}) {
    const info=this.status(s);
    if(!info?.goodRevision || (!allowPrevious && (info.state!=='ready'||info.goodRevision!==info.revision))) return null;
    const row=this.db.prepare('SELECT goodRevision AS revision,goodHash AS hash,width,height,good AS bytes FROM job WHERE '
      +where+' AND revision=? AND goodRevision=?').get(...args(s),info.revision,info.goodRevision);
    // The locally persisted rendition is a cache, not proof that its bytes are intact.
    // A corrupt current or previous entry is unavailable, with source and queue unchanged.
    if(!row || !(row.bytes instanceof Uint8Array) || !positive(row.bytes.length) ||
      row.bytes.length>this.p.maxOutputBytes || digest(row.bytes)!==row.hash) return null;
    return row;
  }
  claim() {
    return this.tx(()=>{
      const t=this.now(), p=this.p;
      this.db.prepare("UPDATE job SET state='failed',reason='attempts-exhausted',token=NULL,expires=NULL WHERE state='working' AND expires<=? AND attempts>=?").run(t,p.maxAttempts);
      const row=this.db.prepare(`SELECT owner,invitation,asset,revision,hash,size,mime,attempts FROM job
        WHERE (state IN ('queued','retry') AND due<=?) OR (state='working' AND expires<=?)
        ORDER BY CASE WHEN state='working' THEN expires ELSE due END,rowid LIMIT 1`).get(t,t);
      if(!row) return null;
      const token=randomUUID();
      this.db.prepare("UPDATE job SET state='working',reason=NULL,attempts=attempts+1,token=?,expires=? WHERE "+where)
        .run(token,t+p.leaseMs,...args(row));
      return {...row,attempts:row.attempts+1,token};
    });
  }
  async workOne() {
    const j=this.claim(); if(!j) return 'idle';
    const s=Object.fromEntries(fields.map(k=>[k,j[k]]));
    let state='ready',reason=null,out;
    try {
      if(!this.valid(s,j)) bad('source-unavailable');
      const bytes=await this.readSource(Object.freeze({...s,revision:j.revision}),j.size,this.p.maxInputBytes);
      if(!(bytes instanceof Uint8Array) || bytes.length!==j.size || digest(bytes)!==j.hash) bad('source-mismatch');
      out=await webp(bytes,j.mime,this.p);
    } catch(e) {
      if(e instanceof InvalidSource) {state='rejected';reason=e.message;}
      else {state=j.attempts<this.p.maxAttempts?'retry':'failed';reason='source-or-worker-unavailable';}
    }
    return this.tx(()=>{
      const t=this.now();
      const row=this.db.prepare("SELECT 1 AS found FROM job WHERE "+where+" AND revision=? AND token=? AND state='working' AND expires>?")
        .get(...args(s),j.revision,j.token,t);
      if(!row) return 'superseded';
      if(!this.valid(s,j)){state='rejected';reason='source-unavailable';}
      if(state==='ready'){
        const usage=this.db.prepare('SELECT COALESCE(SUM(length(good)),0) AS n FROM job WHERE owner=? AND NOT (invitation=? AND asset=?)').get(...args(s)).n;
        if(usage+out.data.length>this.p.maxOwnerBytes){state='failed';reason='storage-full';}
      }
      if(state==='ready') {
        this.db.prepare(`UPDATE job SET state='ready',reason=NULL,token=NULL,expires=NULL,
          goodRevision=revision,good=?,goodHash=?,width=?,height=? WHERE `+where)
          .run(out.data,digest(out.data),out.info.width,out.info.height,...args(s));
      } else this.db.prepare('UPDATE job SET state=?,reason=?,due=?,token=NULL,expires=NULL WHERE '+where)
        .run(state,reason,t+this.p.retryMs,...args(s));
      return state;
    });
  }
  // An owner may recover a transient terminal failure after capacity/service
  // recovery. Never reprocess rejected bytes; replace with a new receipt instead.
  retry(s) {
    return this.tx(()=>{
      if(this.status(s)?.state!=='failed') return false;
      return this.db.prepare("UPDATE job SET state='queued',reason=NULL,due=?,attempts=0 WHERE "+where+" AND state='failed'")
        .run(this.now(),...args(s)).changes===1;
    });
  }
}
