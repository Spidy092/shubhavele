// Normal Studio production adapter. Existing albumPilot handles recipient access and decisions.
import {albumPilot} from '../../album-pilot.mjs';
import {hostedAlbumLayoutReady,currentHostedLayoutLink,hostedLayoutLinkStatement} from '../hosted-album-layout/entry.mjs';
const maxBytes=16*1024*1024;
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const requiredNames=['photo_album_offers','photo_album_answers','photo_album_deliveries','photo_album_history','photo_album_current',
 'photo_album_reservations','photo_album_usage','photo_studio_shared_storage','photo_shared_album_reserve','photo_shared_gallery_reserve',
 'photo_shared_gallery_commit','photo_shared_album_commit','photo_shared_album_settle'];
const source=`FROM photo_couple_final f JOIN photo_studios s ON s.id=f.studio_id
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject
 WHERE f.gallery_id=? AND f.version=? AND m.subject=? AND m.active=1
 AND f.version=(SELECT MAX(version) FROM photo_gallery_revisions WHERE gallery_id=f.gallery_id AND studio_id=f.studio_id)`;
const storageSource=source.replace(' WHERE f.gallery_id',' JOIN photo_studio_shared_storage a ON a.studio_id=f.studio_id WHERE f.gallery_id');
export async function hostedAlbumEditorReady(env){
 if(env.STUDIO_ALBUM_EDITOR!=='enabled'||!env.ALBUM_UI?.fetch)return false;
 try{const r=await env.ALBUM_UI.fetch(new Request(env.AUTH_ORIGIN+'/desk/album/',{redirect:'manual'}));return r.ok && (r.headers.get('content-type')||'').includes('text/html');}catch{return false;}
}
export async function hostedAlbumReady(env){
 if(env.STUDIO_ALBUM_PILOT!=='enabled'||env.STUDIO_SHARED_ALBUM_QUOTA!=='enabled'||env.STUDIO_PROOF_ALLOWANCE!=='enabled'||!env.DB||!env.ALBUM_UI?.fetch||
   !env.ALBUM_FILES?.put||!env.ALBUM_FILES?.get||!env.ALBUM_FILES?.head||!env.ALBUM_FILES?.delete)return false;
 try{
   const names=new Set((await env.DB.prepare('SELECT name FROM sqlite_schema').all()).results.map(x=>x.name));
   if(!requiredNames.every(n=>names.has(n)))return false;
   // Every frozen stored offer must already have an independently accounted object.
   const legacy=await env.DB.prepare('SELECT 1 FROM photo_album_offers o LEFT JOIN photo_album_usage u ON u.offer_id=o.id WHERE u.offer_id IS NULL LIMIT 1').first();
   return !legacy;
 }catch{return false;}
}
export async function hostedAlbumEnvironment(env) {
 if(env.STUDIO_ENV!=='production')return env;
 const editor=await hostedAlbumEditorReady(env),review=editor&&await hostedAlbumReady(env);
 return {...env,STUDIO_ALBUM_PILOT:review?'enabled':'disabled',ALBUM_UI:editor?env.ALBUM_UI:undefined};
}
async function boundedPdf(request,reject){
 const size=Number(request.headers.get('content-length')||0);
 if(!Number.isSafeInteger(size)||size<1||size>maxBytes||!request.body)reject(413,'Proof must fit in 16 MiB');
 const reader=request.body.getReader(),chunks=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;
 if(length>size||length>maxBytes){await reader.cancel();reject(413,'Proof must fit in 16 MiB');}chunks.push(value);}}
 finally{reader.releaseLock();}
 if(length!==size)reject(400,'Proof length changed');
 const result=new Uint8Array(length);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
 const decoder=new TextDecoder();
 if(!decoder.decode(result.slice(0,9)).startsWith('%PDF-1.4')||!decoder.decode(result.slice(-6)).startsWith('%%EOF'))reject(400,'Expected a Studio proof');
 return result;
}
async function releaseVerifiedAbsent(env,db,key){
 try{
   // A write may have succeeded despite an ambiguous transport response. Never delete an issued offer.
   if(await db.prepare('SELECT 1 FROM photo_album_offers WHERE storage_key=?').bind(key).first())return false;
   await env.ALBUM_FILES.delete(key);
   if(await env.ALBUM_FILES.head(key))return false;
   await db.prepare('DELETE FROM photo_album_reservations WHERE storage_key=? AND NOT EXISTS(SELECT 1 FROM photo_album_offers WHERE storage_key=?)').bind(key,key).run();
   return true;
 }catch{return false;} // retain the reservation for explicit recovery if deletion cannot be verified
}
async function quotaPut(args){
 const {request,db,actor,env,parts,first,json,reject,notFound,subject,version}=args;
 if(request.headers.get('x-studio-context')!==encodeURIComponent(actor))reject(403,'Refresh account');
 const gallery=parts[2];let recipient;
 try{recipient=subject(decodeURIComponent(request.headers.get('x-recipient')||''))}catch{reject(400,'Check recipient account');}
 const rev=version(Number(request.headers.get('x-version'))),expected=version(Number(request.headers.get('x-edition')),true),minutes=version(Number(request.headers.get('x-minutes')));
 if(minutes>1440||recipient===actor||request.headers.get('content-type')!=='application/pdf')reject(400,'Check recipient, lifetime and proof format');
 const params=[gallery,rev,actor];
 if(!await first(db,`SELECT 1 ${source}`,...params))notFound();
 let layout=null;
 if(env.STUDIO_HOSTED_ALBUM_LAYOUT==='enabled'){
   if(!await hostedAlbumLayoutReady(env))reject(503,'Album layout unavailable');
   layout=await currentHostedLayoutLink(db,actor,gallery,rev,Number(request.headers.get('x-layout-revision')),request.headers.get('x-layout-sha256'));
   if(!layout)reject(409,'Open the current complete saved layout before sharing.');
 }
 const bytes=await boundedPdf(request,reject),digest=await sha(bytes);
 if(request.headers.get('x-digest')!==digest)reject(400,'Proof bytes changed');
 const offer=crypto.randomUUID(),key=crypto.randomUUID();
 let reserved;
 try{
  reserved=await db.prepare(`INSERT INTO photo_album_reservations(storage_key,studio_id,gallery_id,version,actor,offer_version,byte_size,digest)
   SELECT ?,f.studio_id,f.gallery_id,f.version,m.subject,a.offer_version,?,? ${storageSource}
   AND EXISTS(SELECT 1 FROM photo_studio_shared_storage x WHERE x.studio_id=f.studio_id AND x.expires_at>unixepoch() AND x.max_bytes>=x.bytes_used+?)
   AND ?=coalesce((SELECT max(edition) FROM photo_album_offers WHERE gallery_id=f.gallery_id AND studio_id=f.studio_id),0)`)
    .bind(key,bytes.byteLength,digest,...params,bytes.byteLength,expected).run();
 }catch(err){
   if(String(err?.message||'').includes('Shared proof storage allowance exhausted'))reject(507,'Shared Studio storage allowance exhausted');
   // Unknown DB failure: no R2 write, but preserve potential reservation for reconciliation.
   reject(503,'Album reservation unavailable');
 }
 if(!reserved.meta?.changes) {
   if(!await first(db,`SELECT 1 ${source}`,...params))notFound();
   const space=await first(db,`SELECT a.bytes_used,a.max_bytes,a.expires_at ${storageSource}`,...params);
   if(!space||space.expires_at<=Math.floor(Date.now()/1000)||space.bytes_used+bytes.byteLength>space.max_bytes)reject(507,'Shared Studio storage allowance exhausted');
   reject(409,'Proof history changed. Reload the latest version.');
 }
 try{
   await env.ALBUM_FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf',cacheControl:'private, no-store'}});
   const stored=await env.ALBUM_FILES.get(key);
   if(!stored||await sha(await stored.arrayBuffer())!==digest){await releaseVerifiedAbsent(env,db,key);reject(503,'Proof could not be verified');}
 }catch{await releaseVerifiedAbsent(env,db,key);reject(503,'Proof upload unavailable');}
 let result;
 try{
   const insertion=db.prepare(`INSERT INTO photo_album_offers(id,studio_id,gallery_id,version,edition,owner,recipient,storage_key,digest,until)
    SELECT ?,f.studio_id,f.gallery_id,f.version,?,m.subject,?,?,?,unixepoch()+? ${source}
    AND ?=coalesce((SELECT max(edition) FROM photo_album_offers WHERE gallery_id=f.gallery_id AND studio_id=f.studio_id),0)`)
    .bind(offer,expected+1,recipient,key,digest,minutes*60,...params,expected);
   if(layout){
     const [written,linked]=await db.batch([insertion,hostedLayoutLinkStatement(db,layout,offer,digest)]);
     if(Boolean(written.meta?.changes)!==Boolean(linked.meta?.changes))reject(503,'Proof confirmation unavailable');
     result=written;
   }else result=await insertion.run();
 }catch{
   // Do not discard possibly committed bytes on a lost D1 acknowledgement. If committed, return no
   // fabricated success. The staff history can reconcile the exact immutable digest on refresh.
   // The existing reservation or settled usage remains charged.
   reject(503,'Proof confirmation unavailable. Refresh proof history before retrying.');
 }
 if(!result.meta?.changes){await releaseVerifiedAbsent(env,db,key);reject(409,'Proof history changed. Reload the latest version.');}
 return json({id:offer,digest},201);
}
export const hostedAlbumPilot={
 page:albumPilot.page,
 async api(args){
   if(args.env.STUDIO_ENV==='production'){
      if(!await hostedAlbumReady(args.env))args.notFound();
      if(args.request.method==='PUT'&&args.parts.length===3)return quotaPut(args);
      if(args.request.method==='POST'&&['decide','deliver'].includes(args.parts[3])&&await args.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='photo_hosted_album_offer_links' AND type='table'").first()){
        const link=await args.db.prepare(`SELECT l.revision=(SELECT MAX(q.revision) FROM photo_hosted_album_layouts q WHERE q.studio_id=l.studio_id AND q.gallery_id=l.gallery_id AND q.source_version=l.source_version) AS isCurrent
          FROM photo_hosted_album_offer_links p JOIN photo_hosted_album_layouts l ON l.studio_id=p.studio_id AND l.gallery_id=p.gallery_id AND l.source_version=p.source_version AND l.revision=p.revision
          JOIN photo_album_current o ON o.id=p.offer_id WHERE o.id=? AND (o.owner=? OR o.recipient=?)`).bind(args.parts[2],args.actor,args.actor).first();
        if(link?.isCurrent===0)args.reject(409,'The saved album changed. Review the new version.');
      }
   }
   const response=await albumPilot.api(args);
   if(args.env.STUDIO_ENV==='production'&&args.request.method==='GET'&&args.parts.length===2&&response.ok&&
      await args.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='photo_hosted_album_offer_links' AND type='table'").first()){
     const rows=await response.json();
     return args.json(await Promise.all(rows.map(async row=>({...row,layoutLinked:Boolean(await args.db.prepare("SELECT 1 FROM photo_hosted_album_offer_links WHERE offer_id=?").bind(row.id).first())}))));
   }
   return response;
 }
};
