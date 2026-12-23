// Local single-host admission control. No host credentials, uploader, network or camera.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
const fields=['workspace','project','event'];
const parts=['device','function','source'];
const clean=s=>typeof s==='string'&&s.length>0&&s.length<=256&&s.trim()===s;
const photosPolicy=p=>!Object.hasOwn(p,'photos')||Number.isSafeInteger(p.photos)&&p.photos>=0;
const size=n=>Number.isSafeInteger(n)&&n>0;
const sha=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const keys=(s,a)=>a.map(k=>s?.[k]);
const supported=(o,a)=>keys(o,a).every(clean);
const same=(a,b,f)=>f.every(k=>a?.[k]===b?.[k]);
const scopeSQL='workspace=? AND project=? AND event=?';
const rowSQL=scopeSQL+' AND device=? AND function=? AND source=?';
const keep=status=>({status,localAction:'keep-original'});

// authorize, allowance, verifyOutcome must be synchronous trusted server adapters,
// not client-supplied assertions. Uncertainty holds bytes across restarts indefinitely
// until verified absence + a fence, or a committed receipt; no retention rule is chosen.
export class CaptureCapacity {
  constructor({file,authorize,allowance,verifyOutcome}) {
    if(![authorize,allowance,verifyOutcome].every(x=>typeof x==='function'))throw new TypeError('missing authority');
    Object.assign(this,{authorize,allowance,verifyOutcome});
    this.db=new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS intake(workspace TEXT NOT NULL,project TEXT NOT NULL,event TEXT NOT NULL,
      device TEXT NOT NULL,function TEXT NOT NULL,source TEXT NOT NULL,hash TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0),
      reservation TEXT NOT NULL UNIQUE,policyVersion TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN
      ('reserved','inflight','uncertain','committed','released')),object TEXT,version TEXT,
      PRIMARY KEY(workspace,project,event,device,function,source));
      CREATE UNIQUE INDEX IF NOT EXISTS exact_object ON intake(workspace,project,event,object,version)
        WHERE state='committed';`);
  }
  close(){this.db.close();}
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const v=fn();this.db.exec('COMMIT');return v;}
    catch(e){this.db.exec('ROLLBACK');throw e;}}
  permitted(actor,scope,mode){return supported(scope,fields)&&this.authorize(actor,scope,mode)===true;}
  total(scope){
    const r=this.db.prepare(`SELECT COALESCE(SUM(CASE WHEN state IN ('reserved','inflight','uncertain') THEN bytes END),0) held,
      COALESCE(SUM(CASE WHEN state='committed' THEN bytes END),0) used FROM intake WHERE `+scopeSQL).get(...keys(scope,fields));
    return {held:r.held,used:r.used};
  }
  photoTotal(scope){return this.db.prepare("SELECT COUNT(*) AS n FROM intake WHERE "+scopeSQL+" AND state!='released'").get(...keys(scope,fields)).n;}
  inspect(actor,scope){if(!this.permitted(actor,scope,'inspect'))return null;return this.total(scope);}
  ticket(row){return {...keep(row.state),reservation:row.reservation};}
  reserve(actor,scope,input){
    if(!this.permitted(actor,scope,'reserve'))return keep('not-available');
    if(!supported(input,parts)||!sha(input.hash)||!size(input.bytes))return keep('invalid-source');
    return this.tx(()=>{
      const k=[...keys(scope,fields),...keys(input,parts)];
      const row=this.db.prepare('SELECT * FROM intake WHERE '+rowSQL).get(...k);
      if(row&&(row.hash!==input.hash||row.bytes!==input.bytes))return keep('source-conflict');
      if(row&&row.state!=='released')return this.ticket(row);
      const policy=this.allowance(scope);
      if(!policy || !same(scope,policy,fields) || !clean(policy.version) || policy.open!==true ||
        !Number.isSafeInteger(policy.bytes) || policy.bytes<0 || !photosPolicy(policy)) return keep('allowance-unavailable');
      const {held,used}=this.total(scope);
      if(input.bytes>policy.bytes-used-held || (Object.hasOwn(policy,'photos')&&this.photoTotal(scope)>=policy.photos))return {...keep('capacity-paused'),studioNotice:'event-capacity-reached'};
      const token=randomUUID();
      this.db.prepare(`INSERT INTO intake(workspace,project,event,device,function,source,hash,bytes,reservation,policyVersion,state)
        VALUES(?,?,?,?,?,?,?,?,?,?,'reserved') ON CONFLICT(workspace,project,event,device,function,source)
        DO UPDATE SET reservation=excluded.reservation,policyVersion=excluded.policyVersion,state='reserved',object=NULL,version=NULL`)
        .run(...k,input.hash,input.bytes,token,policy.version);
      return {...keep('reserved'),reservation:token};
    });
  }
  row(scope,reservation){return this.db.prepare('SELECT * FROM intake WHERE '+scopeSQL+' AND reservation=?')
    .get(...keys(scope,fields),reservation);}
  start(actor,scope,reservation){
    if(!clean(reservation)||!this.permitted(actor,scope,'start'))return keep('not-available');
    return this.tx(()=>{
      const row=this.row(scope,reservation);if(!row)return keep('not-available');
      if(row.state!=='reserved')return keep(row.state); // never issues a second write on an uncertain retry
      const p=this.allowance(scope), t=this.total(scope);
      if(!p||!same(p,scope,fields)||!clean(p.version)||p.open!==true||!Number.isSafeInteger(p.bytes)||
        p.bytes<t.held+t.used||!photosPolicy(p)||(Object.hasOwn(p,'photos')&&this.photoTotal(scope)>p.photos))return {...keep('capacity-paused'),studioNotice:'event-capacity-unavailable'};
      this.db.prepare("UPDATE intake SET state='inflight' WHERE reservation=?").run(reservation);
      return {...keep('send-once'),reservation};
    });
  }
  markUncertain(actor,scope,reservation){
    if(!clean(reservation)||!this.permitted(actor,scope,'start'))return keep('not-available');
    return this.tx(()=>{
      const row=this.row(scope,reservation);if(!row)return keep('not-available');
      if(row.state==='inflight')this.db.prepare("UPDATE intake SET state='uncertain' WHERE reservation=?").run(reservation);
      return keep(row.state==='inflight'?'uncertain':row.state);
    });
  }
  reconcile(actor,scope,reservation){
    if(!clean(reservation)||!this.permitted(actor,scope,'reconcile'))return keep('not-available');
    return this.tx(()=>{
      const row=this.row(scope,reservation);if(!row)return keep('not-available');
      if(row.state==='committed'||row.state==='released')return keep(row.state);
      const evidence=this.verifyOutcome({...scope},reservation);
      if(!evidence||!same(row,evidence,[...fields,...parts,'reservation','hash','bytes']))return keep('unconfirmed');
      if(evidence.state==='absent'&&evidence.writerFenced===true){
        this.db.prepare("UPDATE intake SET state='released' WHERE reservation=?").run(reservation);
        return keep('released');
      }
      if(!['inflight','uncertain'].includes(row.state)||evidence.state!=='stored'||!clean(evidence.object)||!clean(evidence.version))
        return keep('unconfirmed');
      const conflict=this.db.prepare("SELECT 1 FROM intake WHERE "+scopeSQL+" AND state='committed' AND object=? AND version=?")
        .get(...keys(scope,fields),evidence.object,evidence.version);
      if(conflict)return keep('object-conflict');
      this.db.prepare("UPDATE intake SET state='committed', object=?,version=? WHERE reservation=?")
        .run(evidence.object,evidence.version,reservation);
      return keep('committed');
    });
  }
}
