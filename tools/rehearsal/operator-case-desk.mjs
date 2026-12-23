// Isolated local service; no Worker/UI route, real operator grants or public storage.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const none = () => ({status:'unavailable'});
const positive = n => Number.isSafeInteger(n) && n > 0;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (o,keys) => plain(o) && Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const ref = s => typeof s === 'string' && /^CASE-[A-Z0-9]{6,10}$/.test(s);
const fields = new Set(['reference','category','status','updatedAt']);
const states = new Set(['open','review','closed']);
const categories = new Set(['order','publishing','access','refund','abuse','dispute']);
const epoch = n => positive(n) && n <= 8640000000000000;
const busy = e => e?.errcode===5 || e?.errcode===6;

export class LocalCaseDesk {
  #db; #verify; #authorize; #clock;
  constructor({file, verifySession, authorizeCase, now=Date.now}) {
    this.#verify=verifySession; this.#authorize=authorizeCase; this.#clock=now;
    this.#db=new DatabaseSync(file);
    this.#db.exec('PRAGMA busy_timeout=1500');
    this.#db.exec(readFileSync(new URL('./operator-case.sql',import.meta.url),'utf8'));
  }
  close(){ this.#db.close(); }

  #guard(session,req,action,body){
    if (typeof this.#verify!=='function' || typeof this.#authorize!=='function' ||
        !positive(req?.tenant) || !ref(req?.reference) || !positive(req?.reason)) return none();
    const db=this.#db;
    let began=false;
    try {
      db.exec('BEGIN IMMEDIATE'); began=true;
      const unavailable=()=>{db.exec('ROLLBACK');began=false;return none();};
      const now=this.#clock(), actor=this.#verify(session);
      if (!epoch(now) || !plain(actor) || actor.kind!=='platform-operator' || !positive(actor.id) ||
          actor.mfaVerified!==true || !epoch(actor.mfaUntil) || actor.mfaUntil<=now) return unavailable();
      // The injected server-side authority is re-evaluated for EVERY read, change
      // and idempotent replay, before looking up a case. A claimed name/URL is never authority.
      const g=this.#authorize({actor:actor.id,tenant:req.tenant,reference:req.reference,action,reason:req.reason,now});
      if (!plain(g) || g.actor!==actor.id || g.tenant!==req.tenant || g.reference!==req.reference ||
          g.action!==action || g.reason!==req.reason || !positive(g.id) || !epoch(g.validFrom) || g.validFrom>now ||
          !epoch(g.validUntil) || g.validUntil<=now) return unavailable();
      const row=db.prepare('SELECT id,reference,category,status,revision,updated_at FROM operator_fixture_case WHERE tenant=? AND reference=?')
        .get(req.tenant,req.reference);
      if (!row || !categories.has(row.category) || !states.has(row.status) || !epoch(row.updated_at)) return unavailable();
      const out=body(db,row,g,actor.id,now);
      if (!out || out.status==='unavailable') return unavailable();
      db.exec('COMMIT');began=false;return out;
    } catch(e) {
      if(began) {try{db.exec('ROLLBACK');}catch{}}
      // Unknown policy/auth exceptions, audit-write errors, busy storage, or a faulty
      // clock never return private content or report a state change as accepted.
      return busy(e)?{status:'retry'}:none();
    }
  }

  read(session,req) {
    if(!exact(req,['tenant','reference','reason']))return none();
    return this.#guard(session,req,'read',(db,row,g,actor,now)=>{
      if(!Array.isArray(g.fields) || !g.fields.length || g.fields.length>fields.size ||
        new Set(g.fields).size!==g.fields.length || !g.fields.every(f=>fields.has(f)))return none();
      const dto={reference:row.reference,category:row.category,status:row.status,
        updatedAt:new Date(row.updated_at).toISOString().replace(/\.\d{3}Z$/,'Z')};
      const summary=Object.fromEntries(g.fields.map(f=>[f,dto[f]]));
      db.prepare("INSERT INTO operator_fixture_audit(case_id,actor,grant_id,reason,at,action,before_revision,result_revision) VALUES(?,?,?,?,?,'read',?,?)")
        .run(row.id,actor,g.id,req.reason,now,row.revision,row.revision);
      return {status:'read',summary};
    });
  }

  // Only internal case classification changes here. Never invokes payment,
  // publication, identity, deletion, seizure, notification or other product APIs.
  change(session,req) {
    if (!exact(req,['tenant','reference','reason','expectedRevision','command','from','to']) ||
        !positive(req.expectedRevision)||!positive(req.command)||!states.has(req.from)||
        !states.has(req.to)||req.from===req.to)return none();
    return this.#guard(session,req,'transition',(db,row,g,actor,now)=>{
      if (!Array.isArray(g.transitions) || !g.transitions.some(t=>exact(t,['from','to']) && t.from===req.from && t.to===req.to))return none();
      const prior=db.prepare("SELECT reason,from_status,to_status,before_revision,result_revision FROM operator_fixture_audit WHERE case_id=? AND actor=? AND command=?").get(row.id,actor,req.command);
      if (prior) {
        if(prior.reason!==req.reason || prior.from_status!==req.from || prior.to_status!==req.to ||
            prior.before_revision!==req.expectedRevision)return {status:'conflict'};
        return {status:'recorded',revision:prior.result_revision};
      }
      if(row.status!==req.from || row.revision!==req.expectedRevision)return {status:'conflict'};
      const revision=row.revision+1;
      db.prepare('UPDATE operator_fixture_case SET status=?,revision=?,updated_at=? WHERE id=? AND revision=?')
        .run(req.to,revision,now,row.id,req.expectedRevision);
      db.prepare("INSERT INTO operator_fixture_audit(case_id,actor,grant_id,reason,at,action,command,from_status,to_status,before_revision,result_revision) VALUES(?,?,?,?,?,'transition',?,?,?,?,?)")
        .run(row.id,actor,g.id,req.reason,now,req.command,req.from,req.to,row.revision,revision);
      return {status:'recorded',revision};
    });
  }
}

// Shape-compatible with the existing non-shipping four-field desk's injected source.
// readContext is trusted session state, not form input or a decision by the browser.
export function caseDeskSource(service,readContext) {
  return (reference,{signal}={})=>{
    if(signal?.aborted || typeof readContext!=='function')return null;
    try {
      const ctx=readContext();
      const r=service.read(ctx.session,{tenant:ctx.tenant,reference,reason:ctx.reason});
      return r.status==='read' && Object.keys(r.summary).length===fields.size ? r.summary : null;
    } catch {return null;}
  };
}
