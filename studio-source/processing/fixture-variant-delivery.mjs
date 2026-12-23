// LIVE-11 offline, fixed synthetic packet grammar only. Not a media loader, HTTP route, or guest role issuer.
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const alias=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const digest=x=>createHash('sha256').update(x).digest('hex');
const token=x=>typeof x==='string'&&/^fixture-delivery\.[A-Za-z0-9_-]{43}$/.test(x);
const sourceKeys=['tenant','project','event','guest','grantId','grantEpoch','sessionHash'];
const proofKeys=['asset','version','generation','fingerprint','variant','purpose','sha256','byteCount'];
const same=(a,b,ks)=>!!a&&!!b&&ks.every(k=>a[k]===b[k]);
const read=f=>{try{return f()}catch{return null}};
const held=()=>({state:'not_available'});
const privateHeaders={'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Accept-Ranges':'none'};
const unavailable=method=>new Response(method==='HEAD'?null:'Private packet unavailable.',{status:404,headers:privateHeaders});
// The fixture source is not an image. Keep every other payload outside this rehearsal regardless of MIME.
function packetOk(b,row){
 if(!(b instanceof Uint8Array)||b.length!==row.byteCount||b.length>512||digest(b)!==row.sha256)return false;
 const s=Buffer.from(b).toString('utf8'),prefix='fixture-packet/'+row.variant+'/'+row.asset+'/'+row.version+'/';
 return s.startsWith(prefix)&&/^[A-Z0-9_-]{1,32}$/.test(s.slice(prefix.length))&&Buffer.from(s).equals(Buffer.from(b));
}
const validAuth=(a,n)=>a&&sourceKeys.slice(0,5).every(k=>id(a[k]))&&pos(a.grantEpoch)&&hex(a.sessionHash)&&pos(a.expires)&&a.expires>n;
const validDecision=d=>d&&alias(d.ref)&&alias(d.asset)&&alias(d.version)&&pos(d.generation)&&hex(d.fingerprint)&&
  (d.variant==='thumbnail'&&d.purpose==='view'||d.variant==='original'&&d.purpose==='download')&&hex(d.sha256)&&pos(d.byteCount)&&d.byteCount<=512&&
  alias(d.policyRevision)&&pos(d.until)&&d.current===true;
export function openFixtureVariantDelivery({file,resolveSession,readRelease,readDecision,readManifest,readPrivatePacket,now}={}){
 if(![resolveSession,readRelease,readDecision,readManifest,readPrivatePacket,now].every(x=>typeof x==='function'))throw TypeError('Explicit session, release, variant permission, manifest and clock authorities required');
 const db=new DatabaseSync(file);db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS demo_fixture_variant_links(
  token_hash TEXT PRIMARY KEY, tenant TEXT NOT NULL, project TEXT NOT NULL,event TEXT NOT NULL,decision_ref TEXT NOT NULL,
  frozen TEXT NOT NULL, UNIQUE(tenant,project,event,decision_ref)) STRICT;`);
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const v=f();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}};
 function facts(peer,session,ref,frozen=null){
   const time=read(now),a=read(()=>resolveSession(peer,session));
   if(!pos(time)||!validAuth(a,time))return null;
   const d=read(()=>readDecision(ref,Object.freeze({...a})));
   if(!validDecision(d)||d.ref!==ref||!same(a,d,sourceKeys)||d.until<=time||d.until>a.expires)return null;
   const r=read(()=>readRelease(a,d.asset));
   if(r?.status!=='fixture-approved'||!same(r,d,['version','generation','fingerprint']))return null;
   const m=read(()=>readManifest(a,d));
   if(!m||m.ready!==true||!same(m,d,[...sourceKeys.slice(0,3),...proofKeys]))return null;
   const row=Object.fromEntries([...sourceKeys,...proofKeys,'ref','until','policyRevision'].map(k=>[k,d[k]]));
   return frozen&&JSON.stringify(row)!==JSON.stringify(frozen)?null:row;
 }
 return Object.freeze({
  // An independently supplied variant decision, not a release or session, authorizes this exact bearer reference.
  issue(peer,session,ref){
   if(!alias(ref))return held();
   return tx(()=>{
    const row=facts(peer,session,ref);if(!row)return held();
    const value='fixture-delivery.'+randomBytes(32).toString('base64url');
    const put=db.prepare('INSERT INTO demo_fixture_variant_links VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,project,event,decision_ref) DO NOTHING')
      .run(digest(value),row.tenant,row.project,row.event,row.ref,JSON.stringify(row));
    return put.changes===1?{state:'private_fixture_link',token:value}:held();
   });
  },
  // No direct object key is accepted. No conditional or public caching response. Interrupted clients must recheck rights.
  deliver(peer,session,reference,method='GET'){
   if(!token(reference)||!['GET','HEAD'].includes(method))return unavailable(method);
   return tx(()=>{
    const result=db.prepare('SELECT frozen FROM demo_fixture_variant_links WHERE token_hash=?').get(digest(reference));
    if(!result)return unavailable(method);const row=JSON.parse(result.frozen);
    const current=facts(peer,session,row.ref,row);if(!current)return unavailable(method);
    const b=read(()=>readPrivatePacket(Object.freeze({...current})));
    if(!(b instanceof Uint8Array)||b.byteLength!==current.byteCount)return unavailable(method);
    const copy=Uint8Array.from(b);
    if(!packetOk(copy,current)||!facts(peer,session,row.ref,row))return unavailable(method);
    const headers={...privateHeaders,'Content-Length':String(copy.length),'Content-Disposition':row.purpose==='download'?'attachment; filename="fictional-packet.txt"':'inline'};
    return new Response(method==='HEAD'?null:copy,{status:200,headers});
   });
  },close(){db.close()}
 });
}
