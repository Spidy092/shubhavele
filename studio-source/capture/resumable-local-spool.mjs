// LIVE-02 / LIVE-03: private single-host spool from an already authorized
// completed-journal reference to the existing local paired capture sink.
// No paths, directory walk, FTP listener, camera, R2, queue vendor, or guest route.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const sk=['workspace','project','event'],keys=[...sk,'device','function','source'];
const positive=n=>Number.isSafeInteger(n)&&n>0;
const clean=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v&&!v.includes('\0');
const pick=(x,ks)=>Object.freeze(Object.fromEntries(ks.map(k=>[k,x?.[k]])));
const same=(a,b,k)=>k.every(x=>a?.[x]===b?.[x]);
const valid=r=>keys.every(k=>clean(r?.[k]));
const name=(r,k=keys)=>JSON.stringify(k.map(x=>r[x]));
const sha=x=>createHash('sha256').update(x).digest('hex');
const held=status=>({status,localAction:'keep-original'});
const safe=f=>{try{return f()}catch{return null}};
const hasHash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function openResumableLocalSpool({file,journal,authorize,readPolicy,submitCapture}){
 if(typeof journal?.checkForRetry!=='function'||![authorize,readPolicy,submitCapture].every(x=>typeof x==='function'))throw TypeError('explicit journal/policy and private authorities required');
 const db=new DatabaseSync(file);db.exec(`PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS resume_source(sourceKey TEXT PRIMARY KEY,eventKey TEXT NOT NULL,bytes INTEGER NOT NULL,
 fingerprint TEXT NOT NULL,chunkBytes INTEGER NOT NULL,offset INTEGER NOT NULL CHECK(offset>=0),
 state TEXT NOT NULL CHECK(state IN ('collecting','ready','quarantined','sink-confirmed')));
 CREATE INDEX IF NOT EXISTS resume_scope ON resume_source(eventKey);
 CREATE TABLE IF NOT EXISTS resume_chunk(sourceKey TEXT NOT NULL,atByte INTEGER NOT NULL,fingerprint TEXT NOT NULL,
 content BLOB NOT NULL,PRIMARY KEY(sourceKey,atByte),FOREIGN KEY(sourceKey) REFERENCES resume_source(sourceKey));`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const v=f();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 const permit=(actor,r,op)=>valid(r)&&safe(()=>authorize(actor,pick(r,keys),op))===true;
 const policy=r=>{const p=safe(()=>readPolicy(pick(r,sk)));return p&&same(p,r,sk)&&p.open===true&&
  Number.isSafeInteger(p.maxReservedBytes)&&p.maxReservedBytes>=0&&(!Object.hasOwn(p,'maxReservedPhotos')||Number.isSafeInteger(p.maxReservedPhotos)&&p.maxReservedPhotos>=0)&&positive(p.maxSourceBytes)&&positive(p.chunkBytes)&&p.chunkBytes<=1048576?p:null};
 const get=db.prepare('SELECT * FROM resume_source WHERE sourceKey=?');
 const chunk=db.prepare('SELECT fingerprint,content FROM resume_chunk WHERE sourceKey=? AND atByte=?');
 const counts=db.prepare('SELECT COALESCE(SUM(bytes),0) AS n,COUNT(*) AS photos FROM resume_source WHERE eventKey=?');
 const retained=r=>counts.get(name(r,sk)).n;
 const fitsPhotos=(r,p,extra=0)=>!Object.hasOwn(p,'maxReservedPhotos')||counts.get(name(r,sk)).photos+extra<=p.maxReservedPhotos;
 const readState=q=>!q?held('not-staged'):{...held(q.state),receivedBytes:q.offset,totalBytes:q.bytes};
 function admission(actor,r,fingerprint){
  const key=name(r),e=name(r,sk);if(!permit(actor,r,'assemble'))return held('not-available');
  return tx(()=>{
   if(!permit(actor,r,'assemble'))return held('not-available');
   const prior=get.get(key);
   if(prior&&(prior.fingerprint!==fingerprint.sha||prior.bytes!==fingerprint.byteSize))return held('source-conflict');
   if(prior?.state==='quarantined'||prior?.state==='ready'||prior?.state==='sink-confirmed')return readState(prior);
   const p=policy(r),need=prior?0:fingerprint.byteSize;
   if(!p||fingerprint.byteSize>p.maxSourceBytes||need>p.maxReservedBytes-retained(r)||!fitsPhotos(r,p,prior?0:1))return held('staging-capacity-held');
   if(!prior)db.prepare("INSERT INTO resume_source VALUES(?,?,?,?,?,0,'collecting')").run(key,e,fingerprint.byteSize,fingerprint.sha,p.chunkBytes);
   return readState(get.get(key));
  });
 }
 // Re-read the exact staged bytes in bounded chunks. Never declare readiness
 // merely because the last offset or a filesystem/producer acknowledgement exists.
 function complete(key,q){
  const full=createHash('sha256');let offset=0;
  while(offset<q.bytes){
    const s=chunk.get(key,offset),expected=Math.min(q.chunkBytes,q.bytes-offset);
    if(!s||s.content.length!==expected||sha(s.content)!==s.fingerprint)return false;
    full.update(s.content);offset+=expected;
  }
  return full.digest('hex')===q.fingerprint;
 }
 async function append(actor,r,handle,{maxChunks}={}){
  if(!permit(actor,r,'assemble')||!positive(maxChunks)||maxChunks>256||typeof handle?.read!=='function'||typeof handle?.stat!=='function')return held('not-available');
  const ref=pick(r,keys),key=name(ref);let fp;
  if(!policy(ref))return held('staging-capacity-held');
  // Existing journal checks exact completed source fingerprint, not just its name.
  // It performs a whole-file reread; resumed spool writes only missing chunks.
  try{fp=await journal.checkForRetry(ref,handle);}catch{return held('original-not-confirmed');}
  if(!hasHash(fp?.sha)||!positive(fp.byteSize))return held('original-not-confirmed');
  const initial=admission(actor,ref,fp);if(initial.status!=='collecting')return initial;
  for(let attempt=0;attempt<maxChunks;attempt++){
   if(!permit(actor,ref,'assemble'))return held('not-available');
   const before=get.get(key),p=policy(ref);
   if(!before)return held('not-available');
   if(before.state!=='collecting')return readState(before);
   if(!p||before.bytes>p.maxSourceBytes||retained(ref)>p.maxReservedBytes||!fitsPhotos(ref,p))return held('staging-capacity-held');
   const at=before.offset,len=Math.min(before.chunkBytes,before.bytes-at);
   // A crash after the prior chunk transaction can resume at its durable offset.
   if(len>0){
    const b=Buffer.alloc(len);let read=0;
    try{while(read<len){const v=await handle.read(b,read,len-read,at+read);if(!positive(v?.bytesRead)||v.bytesRead>len-read)throw Error();read+=v.bytesRead;}}
    catch{return held('original-read-interrupted');}
    const outcome=tx(()=>{
      if(!permit(actor,ref,'assemble'))return held('not-available');const curr=get.get(key),live=policy(ref);
      if(!curr||curr.state!=='collecting')return readState(curr);
      if(!live||curr.bytes>live.maxSourceBytes||retained(ref)>live.maxReservedBytes||!fitsPhotos(ref,live))return held('staging-capacity-held');
      if(curr.offset!==at)return readState(curr); // competing worker already moved the cursor
      db.prepare('INSERT INTO resume_chunk VALUES(?,?,?,?)').run(key,at,sha(b),b);
      db.prepare('UPDATE resume_source SET offset=? WHERE sourceKey=?').run(at+len,key);
      return readState(get.get(key));
    });if(outcome.status!=='collecting')return outcome;
   }
   const ready=tx(()=>{
     if(!permit(actor,ref,'assemble'))return held('not-available');const q=get.get(key);
     if(!q||q.state!=='collecting'||q.offset!==q.bytes)return readState(q);
     const good=complete(key,q);if(!permit(actor,ref,'assemble'))return held('not-available');
     db.prepare('UPDATE resume_source SET state=? WHERE sourceKey=?').run(good?'ready':'quarantined',key);return readState(get.get(key));
   });
   if(ready.status!=='collecting')return ready;
  }
  return permit(actor,ref,'assemble')?readState(get.get(key)):held('not-available');
 }
 async function feed(actor,pairId,r){
  if(!permit(actor,r,'transfer'))return held('not-available');const ref=pick(r,keys),key=name(ref);
  const q=get.get(key),p=policy(ref);
  if(!q)return held('not-staged');
  if(q.state==='sink-confirmed')return readState(q);
  if(q.state!=='ready')return held(q.state);
  if(!p||retained(ref)>p.maxReservedBytes||q.bytes>p.maxSourceBytes||!fitsPhotos(ref,p))return held('staging-capacity-held');
  // check whole spool again before entering the paid/remote-capable boundary
  // (the supplied implementation here is only the local paired gateway).
  if(!complete(key,q)){return tx(()=>{if(!permit(actor,ref,'transfer'))return held('not-available');
   db.prepare("UPDATE resume_source SET state='quarantined' WHERE sourceKey=? AND state='ready'").run(key);return held('quarantined');});}
  if(!permit(actor,ref,'transfer'))return held('not-available');
  let result;
  try{result=await submitCapture(actor,pairId,pick(ref,sk),{...pick(ref,['device','function','source']),hash:q.fingerprint,bytes:q.bytes},
   async function*(){
    for(let offset=0;offset<q.bytes;){
     const live=policy(ref);if(!permit(actor,ref,'transfer')||!live||q.bytes>live.maxSourceBytes||retained(ref)>live.maxReservedBytes||!fitsPhotos(ref,live))throw Error('staging transfer held');
     const c=chunk.get(key,offset),len=Math.min(q.chunkBytes,q.bytes-offset);
     if(!c||c.content.length!==len||sha(c.content)!==c.fingerprint)throw Error('staging bytes changed');
     offset+=len;yield c.content;
    }
   });}catch{return held('sink-unconfirmed');}
  if(!permit(actor,ref,'transfer'))return held('not-available');
  // Unknown/inflight outcomes stay held. The real sink owns its receipt fencing;
  // the spool never fabricates absence or forces a resend after uncertainty.
  if(result?.status!=='committed')return held(['inflight','uncertain','unconfirmed','not-available','capacity-paused','released','source-conflict'].includes(result?.status)?result.status:'sink-unconfirmed');
  return tx(()=>{if(!permit(actor,ref,'transfer'))return held('not-available');
    db.prepare("UPDATE resume_source SET state='sink-confirmed' WHERE sourceKey=? AND state='ready'").run(key);return readState(get.get(key));});
 }
 return {append,feed,status:(actor,r)=>permit(actor,r,'inspect')?readState(get.get(name(r))):held('not-available'),close:()=>db.close()};
}
