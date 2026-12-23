// Offline operator reconciliation for synthetic, already-authorized, normalized evidence.
// No guest delivery, raw filenames/photos, face model, device enrollment or remote operation.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {reconcileCaptureReceipts} from './receipt-reconciliation.mjs';
const sk=['workspace','project','event'],source=['device','function','source'],obj=['objectId','objectVersion'],byteFields=[...obj,'sha','byteSize'];
const all=['manifest','gateway','originals','processing','index','release'];
const states={processing:['waiting','running','failed','complete'],index:['pending','accepted','visible','failed','not-applicable'],release:['pending','released','suppressed','not-applicable']};
const own=(a,k)=>a&&Object.prototype.hasOwnProperty.call(a,k);
const exact=(a,k)=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===k.length&&k.every(f=>own(a,f));
const safeId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const eq=(a,b,k)=>k.every(f=>a?.[f]===b?.[f]);
const pick=(a,k)=>Object.fromEntries(k.map(f=>[f,a[f]]));
const key=(r,k)=>JSON.stringify(k.map(f=>r[f]));
const ok=b=>{if(!b)throw Error('invalid-normalized-source');};
const digest=a=>typeof a.sha==='string'&&/^[0-9a-f]{64}$/.test(a.sha)&&pos(a.byteSize);
const by=(a,b)=>a<b?-1:a>b?1:0;
function normalize(stage,input){
 let fields;
 if(stage==='manifest')fields=source;
 else if(stage==='originals'){fields=['kind',...byteFields];ok(['immutable-original','derivative'].includes(input?.kind)&&digest(input));}
 else if(stage==='gateway'){
  const st=input?.status;
  if(st==='verified'){fields=[...source,'status',...byteFields];ok(digest(input));}
  else if(st==='pending')fields=[...source,'status'];
  else {ok(st==='rejected'||st==='excluded');fields=[...source,'status','reason'];ok(['decode-failed','integrity-mismatch','source-incomplete','source-unreadable','operator-excluded','unsupported-format'].includes(input.reason));}
 }else {fields=[...obj,'state'];ok(states[stage].includes(input?.state));}
 ok(exact(input,fields));for(const f of [...source,...obj])if(fields.includes(f))ok(safeId(input[f]));
 return pick(input,fields);
}
export function openSourceExceptionLedger({file,authorize,readStage,readRecheckPolicy,maxRows}){
 if(![authorize,readStage,readRecheckPolicy].every(f=>typeof f==='function')||!pos(maxRows))throw TypeError('explicit private authorities and row budget required');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS capture_stage_snapshots(scope TEXT NOT NULL,stage TEXT NOT NULL,revision INTEGER NOT NULL,
 health TEXT NOT NULL,conflict INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(scope,stage));
 CREATE TABLE IF NOT EXISTS capture_exception_checks(scope TEXT NOT NULL,objectId TEXT NOT NULL,objectVersion TEXT NOT NULL,
 ticket TEXT NOT NULL UNIQUE,PRIMARY KEY(scope,objectId,objectVersion));`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const out=f();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 const permit=(actor,s,op)=>{try{return exact(s,sk)&&sk.every(f=>safeId(s[f]))&&authorize(actor,Object.freeze({...s}),op)===true;}catch{return false;}};
 const policy=s=>{try{const p=readRecheckPolicy(Object.freeze({...s}));return exact(p,[...sk,'allowRecheck'])&&eq(p,s,sk)&&p.allowRecheck===true;}catch{return false;}};
 const sel=db.prepare('SELECT * FROM capture_stage_snapshots WHERE scope=? AND stage=?');
 function refresh(actor,scope,stage){
  if(!all.includes(stage)||!permit(actor,scope,'observe-'+stage))return 'not-available';const s=Object.freeze({...scope}),k=key(s,sk);
  let list,revision,availability='available';
  try{
   const frame=readStage(s,stage);
   // A full inventory announcement is a producer contract, not inferred from an empty page or expired queue.
   ok(exact(frame,[...sk,'stage','revision','complete','rows'])&&eq(s,frame,sk)&&frame.stage===stage&&pos(frame.revision)&&
     frame.complete===true&&Array.isArray(frame.rows)&&frame.rows.length<=maxRows);
   revision=frame.revision;
   const unique=new Map();for(const row of frame.rows){
    ok(eq(row,s,sk)&&sk.every(f=>own(row,f)));
    const normalized=normalize(stage,Object.fromEntries(Object.entries(row).filter(([f])=>!sk.includes(f))));const v=JSON.stringify(normalized);
    if(stage==='manifest')ok(!unique.has(v));unique.set(v,normalized);
   }
   list=JSON.stringify([...unique.keys()].sort(by).map(x=>unique.get(x)));
  }catch{availability='unavailable';}
  return tx(()=>{
   if(!permit(actor,s,'observe-'+stage))return 'not-available';
   const old=sel.get(k,stage);
   if(availability==='unavailable'){
    if(old)db.prepare("UPDATE capture_stage_snapshots SET health='unavailable' WHERE scope=? AND stage=?").run(k,stage);
    return 'unavailable';
   }
   if(old&&revision<old.revision)return 'stale';
   if(old?.revision===revision){
    if(old.conflict||old.body!==list){db.prepare("UPDATE capture_stage_snapshots SET health='conflict',conflict=1 WHERE scope=? AND stage=?").run(k,stage);return 'conflict';}
    db.prepare("UPDATE capture_stage_snapshots SET health='available' WHERE scope=? AND stage=?").run(k,stage);return 'duplicate';
   }
   db.prepare(`INSERT INTO capture_stage_snapshots VALUES(?,?,?,'available',0,?) ON CONFLICT(scope,stage) DO UPDATE SET
     revision=excluded.revision,body=excluded.body,health='available',conflict=0`).run(k,stage,revision,list);return 'observed';
  });
 }
 function inspect(s){
  const k=key(s,sk),frames=Object.fromEntries(all.map(n=>{const r=sel.get(k,n);
   return [n,{health:r?.health??'unobserved',revision:r?.revision??null,rows:r?.health==='available'&&!r.conflict?JSON.parse(r.body):null}];}));
  const rows=n=>frames[n].rows?.map(r=>({...s,...r}));
  const counts=reconcileCaptureReceipts({scope:s,manifest:rows('manifest')??null,receipts:rows('gateway')??[],inventory:rows('originals')??[]});
  const observed={};for(const [n] of Object.entries(states)){const m=new Map();
   for(const row of frames[n].rows??[]){const k=key(row,obj);const prior=m.get(k);m.set(k,prior&&prior!==row.state?'conflict':row.state);}observed[n]=m;}
  const items=counts.classifications.map(row=>{const line={...row,stages:{}};for(const n of Object.keys(states)){
   line.stages[n]=row.status!=='verified'?'unconfirmed-original':!frames[n].rows?'unknown':(observed[n].get(key(row,obj))??'not-observed');
  }return line;});
  return {kind:'private-last-observed-not-handover',expectedSourceCount:counts.expectedSourceCount,
   stages:Object.fromEntries(all.map(n=>[n,{health:frames[n].health,revision:frames[n].revision}])),counts:counts.counts,
   sources:items,unexpectedSources:counts.unexpectedSources,unmatchedOriginals:counts.unmatchedObjects,guestReleaseAuthorized:false};
 }
 // A recheck is an operator verification item only: never enqueue a biometric job or resend an original.
 function rebuild(s){
  const k=key(s,sk),report=inspect(s),eligible=new Map();
  if(!policy(s)||!['manifest','gateway','originals','processing'].every(n=>report.stages[n].health==='available'))return []; // hold existing tickets while facts/authority are unknown
  for(const row of report.sources)if(row.status==='verified'&&row.stages.processing==='not-observed')eligible.set(key(row,obj),pick(row,obj));
  const prior=db.prepare('SELECT objectId,objectVersion,ticket FROM capture_exception_checks WHERE scope=?').all(k);
  const keep=[];for(const row of prior){const o=key(row,obj);if(eligible.has(o)){keep.push(row);eligible.delete(o);}
   else db.prepare('DELETE FROM capture_exception_checks WHERE scope=? AND ticket=?').run(k,row.ticket);}
  for(const row of eligible.values()){const ticket=randomUUID();db.prepare('INSERT INTO capture_exception_checks VALUES(?,?,?,?)').run(k,row.objectId,row.objectVersion,ticket);
   keep.push({...row,ticket});}
  return keep.sort((a,b)=>by(key(a,obj),key(b,obj))).map(r=>({...r,action:'verify-processing-status-only'}));
 }
 return {refresh,report(actor,scope){if(!permit(actor,scope,'report'))return null;return tx(()=>permit(actor,scope,'report')?inspect(scope):null);},
  rebuildRechecks(actor,scope){if(!permit(actor,scope,'recheck'))return null;return tx(()=>permit(actor,scope,'recheck')?rebuild(scope):null);},close:()=>db.close()};
}
