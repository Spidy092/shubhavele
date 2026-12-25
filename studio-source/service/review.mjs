import {proofPNG, MediaError} from './images.mjs';
const scope=`g.revoked=0 AND g.expires_at>unixepoch() AND EXISTS(SELECT 1 FROM photo_studio_memberships m WHERE m.studio_id=g.studio_id AND m.subject=g.created_by AND m.active=1)
 AND g.version=(SELECT MAX(r.version) FROM photo_gallery_revisions r WHERE r.studio_id=g.studio_id AND r.gallery_id=g.gallery_id)`;
const notFinal='NOT EXISTS(SELECT 1 FROM photo_couple_final f WHERE f.studio_id=g.studio_id AND f.gallery_id=g.gallery_id AND f.version=g.version)';
const HEX=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
const digest=async s=> HEX(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const one=(db,q,...a)=>db.prepare(q).bind(...a).first();
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const list=async(db,q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const match='EXISTS(SELECT 1 FROM photo_studio_memberships m WHERE m.studio_id=? AND m.subject=? AND m.active=1)';
// Capacity is released only after a fresh key is confirmed unreferenced and
// absent from private storage. Transport or DB uncertainty keeps it reserved.
async function releaseVerifiedAbsent(env,db,key){
 try{
   if(await one(db,'SELECT 1 FROM photo_proofs WHERE storage_key=?',key))return false;
   await env.PROOFS.delete(key);
   if(await env.PROOFS.head(key)!==null)return false;
   await run(db,'DELETE FROM photo_proof_reservations WHERE storage_key=? AND NOT EXISTS(SELECT 1 FROM photo_proofs WHERE storage_key=?)',key,key);
   return true;
 }catch{return false;}
}
function assertEdition(body,h){if(!Number.isSafeInteger(body.expectedEdition)||body.expectedEdition<0)h.reject(400,'Expected the saved selection edition');return body.expectedEdition}
function approvedDto(row){return row?{version:row.version,assetIds:JSON.parse(row.picks_json),approvedAt:row.approved_at}:null}
async function proofRead(env,readAuthorization,h){
 if(!env.PROOFS)h.reject(503,'Private proof storage unavailable');
 const proof=await readAuthorization();
 if(!proof)h.notFound();
 const object=await env.PROOFS.get(proof.storage_key);
 // Storage can stall long enough for the pass or membership to be withdrawn.
 // Recheck before sending headers or any bytes.
 if((await readAuthorization())?.storage_key!==proof.storage_key){
   if(object)await object.body.cancel().catch(()=>{});
   h.notFound();
 }
 if(!object)h.reject(503,'Proof file unavailable');
 return new Response(object.body,{headers:{
   'content-type':'image/png','cache-control':'private, no-store',
   'referrer-policy':'no-referrer','x-content-type-options':'nosniff',
 }});
}
export async function studioReview(request,env,parts,actor,h){
 const [, , sid,kind,gid,action,aid]=parts;
 const db=env.DB,method=request.method;
 if(env.STUDIO_PROOF_ALLOWANCE==='enabled' && kind==='galleries' && !gid && method==='GET' && new URL(request.url).searchParams.has('usage')){
   const scope=await one(db,`SELECT 1 FROM photo_studios s WHERE id=? AND owner_subject=? AND ${match}`,sid,actor,sid,actor);
   if(!scope)h.notFound();
   const albumQuota=env.STUDIO_SHARED_ALBUM_QUOTA==='enabled';
   const albumStored=albumQuota?' + (SELECT COALESCE(SUM(byte_size),0) FROM photo_album_usage WHERE studio_id=photo_proof_allowances.studio_id)':'';
   const albumReserved=albumQuota?' + (SELECT COALESCE(SUM(byte_size),0) FROM photo_album_reservations WHERE studio_id=photo_proof_allowances.studio_id)':'';
   const usage=await one(db,`SELECT offer_version AS offerVersion,max_bytes AS limitBytes,expires_at AS expiresAt,
     (SELECT coalesce(sum(byte_size),0) FROM photo_proofs WHERE studio_id=?)${albumStored} AS storedBytes,
     (SELECT coalesce(sum(byte_size),0) FROM photo_proof_reservations WHERE studio_id=?)${albumReserved} AS reservedBytes
     FROM photo_proof_allowances WHERE studio_id=? AND ${match}`,sid,sid,sid,sid,actor);
   return h.json({allowance:usage});
 }
 if(kind!=='galleries'||!gid)return null;
 if(action==='grants'&&parts.length===6&&method==='POST'){
 const gallery=await h.requireGallery(db,sid,gid,actor),b=await h.jsonBody(request),ver=b.version,role=b.role,hours=b.expiresInHours;
 if(!['family','couple'].includes(role)||!Number.isSafeInteger(hours)||hours<1||hours>168||!Number.isSafeInteger(ver)||ver<1)h.reject(400,'Choose a role, current revision and expiry between 1 and 168 hours');
 if(gallery.currentVersion!==ver)h.reject(409,'Refresh the current gallery');
 const token='ps1_'+HEX(crypto.getRandomValues(new Uint8Array(32))),id=crypto.randomUUID();
 const result=await run(db,`INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at)
 SELECT ?,?,r.studio_id,r.gallery_id,r.version,?,?,unixepoch()+? FROM photo_gallery_revisions r WHERE r.studio_id=? AND r.gallery_id=? AND r.version=?
 AND r.version=(SELECT MAX(a.version) FROM photo_gallery_revisions a WHERE a.studio_id=r.studio_id AND a.gallery_id=r.gallery_id) AND ${match}`,id,await digest(token),role,actor,hours*3600,sid,gid,ver,sid,actor);
 if(!result.meta.changes)h.reject(409,'Gallery changed');return h.json({id,role,version:ver,token,reviewPath:"/review/#review="+token,expiresInHours:hours},201);
 }
 if(action==='grants'&&parts.length===6&&method==='GET'){
 await h.requireGallery(db,sid,gid,actor);
 return h.json({grants:await list(db,`SELECT id,role,version,expires_at AS expiresAt,revoked FROM photo_review_grants WHERE studio_id=? AND gallery_id=? AND ${match} ORDER BY expires_at DESC,id`,sid,gid,sid,actor)});
 }
 if(action==='grants'&&parts.length===7&&method==='DELETE'){
 const result=await run(db,`UPDATE photo_review_grants SET revoked=1 WHERE id=? AND studio_id=? AND gallery_id=? AND ${match}`,aid,sid,gid,sid,actor);
 if(!result.meta.changes)h.notFound();return h.json({revoked:true});
 }
 if(action==='couple-approval'&&[6,7].includes(parts.length)&&method==='GET'){
 const gallery=await h.requireGallery(db,sid,gid,actor);
 const chosen=parts.length===7?Number(aid):gallery.currentVersion;if(!Number.isSafeInteger(chosen)||chosen<0)h.notFound();
 const notes=env.STUDIO_REVIEW_NOTES==='enabled';
 const row=await one(db,`SELECT f.*${notes?',g.notes_json':''} FROM photo_couple_final f
 JOIN photo_review_grants g ON g.id=f.grant_id AND g.studio_id=f.studio_id AND g.gallery_id=f.gallery_id AND g.version=f.version
 WHERE f.studio_id=? AND f.gallery_id=? AND f.version=? AND ${match}`,sid,gid,chosen,sid,actor);
 const approval=approvedDto(row);
 if(notes&&approval)approval.notes=JSON.parse(row.notes_json).filter(n=>approval.assetIds.includes(n.assetId));
 return h.json({approval});
 }
 if(action==='proofs'&&parts.length===7){
 h.assetId(aid);await h.requireGallery(db,sid,gid,actor);
 if(method==='GET')return proofRead(env,()=>one(db,`SELECT storage_key FROM photo_proofs WHERE studio_id=? AND gallery_id=? AND asset_id=? AND ${match}`,sid,gid,aid,sid,actor),h);
 if(method!=='PUT')return null;if(!env.PROOFS)h.reject(503,'Private proof storage unavailable');
 if(env.STUDIO_ENV==='production' && env.STUDIO_PROOF_ALLOWANCE!=='enabled')h.reject(503,'Studio proof uploads are unavailable. Keep the original.');
 const key='proofs/'+crypto.randomUUID(),canWrite=await one(db,`SELECT 1 ok FROM photo_gallery_revisions r,json_each(r.items_json) j WHERE r.studio_id=? AND r.gallery_id=? AND json_extract(j.value,'$.assetId')=? AND ${match} LIMIT 1`,sid,gid,aid,sid,actor);
 if(!canWrite)h.reject(404,'Add the photo to a gallery revision first');
 const old=await one(db,'SELECT 1 ok FROM photo_proofs WHERE studio_id=? AND gallery_id=? AND asset_id=?',sid,gid,aid);
 if(old)h.reject(409,'Proof already exists. Assign a new asset ID to a replacement.');
 let data;try {data=await proofPNG(request)}catch(e){if(e instanceof MediaError)h.reject(e.status,e.message);throw e}
 if(env.STUDIO_PROOF_ALLOWANCE==='enabled'){
   const albumQuota=env.STUDIO_SHARED_ALBUM_QUOTA==='enabled';
   const reserveBytes=albumQuota?'(SELECT bytes_used FROM photo_studio_shared_storage WHERE studio_id=a.studio_id)':
     '(SELECT coalesce(sum(byte_size),0) FROM photo_proofs WHERE studio_id=a.studio_id) + (SELECT coalesce(sum(byte_size),0) FROM photo_proof_reservations WHERE studio_id=a.studio_id)';
   const settleBytes=albumQuota?'(SELECT bytes_used FROM photo_studio_shared_storage WHERE studio_id=r.studio_id)':
     '(SELECT coalesce(sum(byte_size),0) FROM photo_proofs WHERE studio_id=r.studio_id) + (SELECT coalesce(sum(byte_size),0) FROM photo_proof_reservations WHERE studio_id=r.studio_id)';
   const reserved=await run(db,`INSERT INTO photo_proof_reservations(storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size)
     SELECT ?,a.studio_id,?,?,?,a.offer_version,? FROM photo_proof_allowances a
     WHERE a.studio_id=? AND a.expires_at>unixepoch() AND ${match}
     AND a.max_bytes >= ? + ${reserveBytes}
     AND NOT EXISTS(SELECT 1 FROM photo_proofs WHERE studio_id=a.studio_id AND gallery_id=? AND asset_id=?)
     ON CONFLICT DO NOTHING`,key,gid,aid,actor,data.byteLength,sid,sid,actor,data.byteLength,gid,aid);
   if(!reserved.meta.changes){
     const existing=await one(db,`SELECT 1 AS found FROM photo_proofs WHERE studio_id=? AND gallery_id=? AND asset_id=?
       UNION ALL SELECT 1 FROM photo_proof_reservations WHERE studio_id=? AND gallery_id=? AND asset_id=? LIMIT 1`,sid,gid,aid,sid,gid,aid);
     if(existing)h.reject(409,'Proof already exists or upload is in progress');
     h.reject(507,'Proof storage is full or the allowance is unavailable. Keep the original.');
   }
   try{
     await env.PROOFS.put(key,data,{httpMetadata:{contentType:'image/png',cacheControl:'private, no-store'}});
     const stored=await env.PROOFS.head(key);
     if(stored?.size!==data.byteLength)throw Error('Proof readback failed');
   }catch{
     // If object absence cannot be confirmed, retain capacity for reconciliation.
     await releaseVerifiedAbsent(env,db,key)
     h.reject(503,'Private proof could not be saved');
   }
   let settled;
   try{
     settled=await run(db,`INSERT INTO photo_proofs(studio_id,gallery_id,asset_id,storage_key,byte_size)
       SELECT r.studio_id,r.gallery_id,r.asset_id,r.storage_key,r.byte_size FROM photo_proof_reservations r
       JOIN photo_proof_allowances a USING(studio_id) WHERE r.storage_key=? AND a.offer_version=r.offer_version
       AND a.expires_at>unixepoch() AND ${match}
       AND a.max_bytes >= ${settleBytes}
       ON CONFLICT DO NOTHING`,key,sid,actor);
   }catch{
     // The write might have committed. Keep the object and let readback resolve it.
     h.reject(503,'Proof write could not be confirmed. Refresh before retrying.');
   }
   if(!settled.meta.changes){
     await releaseVerifiedAbsent(env,db,key)
     h.reject(409,'Proof access or allowance changed during upload');
   }
   return h.json({assetId:aid,bytes:data.byteLength},201);
 }
 try {await env.PROOFS.put(key,data,{httpMetadata:{contentType:'image/png',cacheControl:'private, no-store'}})}catch{h.reject(503,'Private proof could not be saved')}
 const result=await run(db,`INSERT INTO photo_proofs(studio_id,gallery_id,asset_id,storage_key,byte_size) SELECT ?,?,?,?,? WHERE ${match} ON CONFLICT(studio_id,gallery_id,asset_id) DO NOTHING`,sid,gid,aid,key,data.byteLength,sid,actor);
 if(!result.meta.changes){try{await env.PROOFS.delete(key)}catch{}h.reject(409,'Gallery access or proof changed');}return h.json({assetId:aid,bytes:data.byteLength},201);
 }return null;
}
export async function recipientReview(request,env,parts,h){
 const db=env.DB, auth=request.headers.get('authorization')||'',m=/^Bearer (ps1_[a-f0-9]{64})$/.exec(auth);
 if(!m)h.reject(401,'Review pass required');if(!db)h.reject(503,'Photo Studio is unavailable');
 const tokenHash=await digest(m[1]),g=await one(db,`SELECT g.*,r.items_json,gl.name FROM photo_review_grants g JOIN photo_gallery_revisions r USING(studio_id,gallery_id,version)
 JOIN photo_galleries gl ON gl.id=g.gallery_id AND gl.studio_id=g.studio_id WHERE g.token_digest=? AND ${scope}`,tokenHash);
 if(!g)h.reject(404,'This review has expired, changed or been closed');
 const revision=JSON.parse(g.items_json),ids=new Set(revision.map(o=>o.assetId)),method=request.method;
 if(method==='GET'&&parts.length===2){
 const proofs=new Set((await list(db,'SELECT asset_id FROM photo_proofs WHERE studio_id=? AND gallery_id=?',g.studio_id,g.gallery_id)).map(o=>o.asset_id));
 const approval=approvedDto(await one(db,'SELECT * FROM photo_couple_final WHERE studio_id=? AND gallery_id=? AND version=?',g.studio_id,g.gallery_id,g.version));
 const familyCounts={};if(g.role==='couple'){const rows=await list(db,`SELECT p.value AS assetId,COUNT(*) AS n FROM photo_review_grants g,json_each(g.picks_json) p WHERE g.studio_id=? AND g.gallery_id=? AND g.version=? AND g.role='family' AND ${scope} GROUP BY p.value`,g.studio_id,g.gallery_id,g.version);for(const r of rows)Object.defineProperty(familyCounts,r.assetId,{value:r.n,enumerable:true})}
 if(!await one(db,`SELECT 1 ok FROM photo_review_grants g WHERE g.id=? AND ${scope}`,g.id))h.notFound();
 const notes=env.STUDIO_REVIEW_NOTES==='enabled'&&g.role==='couple'&&!approval?JSON.parse(g.notes_json):null;
 return h.json({...(notes?{notes}:{}),name:g.name,role:g.role,version:g.version,items:revision.map(({assetId,fileName,ceremony})=>({assetId,fileName,...(ceremony?{ceremony}:{}),hasProof:proofs.has(assetId)})),edition:g.edition,selectedAssetIds:JSON.parse(g.picks_json),familyCounts,locked:!!approval,approval:g.role==='couple'?approval:null});
 }
 if(method==='GET'&&parts.length===4&&parts[2]==='proofs'){
 if(!ids.has(parts[3]))h.notFound();return proofRead(env,()=>one(db,`SELECT p.storage_key FROM photo_proofs p JOIN photo_review_grants g ON p.studio_id=g.studio_id AND p.gallery_id=g.gallery_id WHERE g.id=? AND p.asset_id=? AND ${scope}`,g.id,parts[3]),h);
 }
 if(env.STUDIO_REVIEW_NOTES==='enabled'&&parts.length===3&&parts[2]==='note'&&method==='PUT'){
   if(g.role!=='couple')h.reject(403,'Only the couple can add retouching notes');
   const b=await h.jsonBody(request),exp=assertEdition(b,h);
   if(exp!==g.edition)h.reject(409,'The selection changed. Check the saved notes.');
   if(!ids.has(b.assetId)||!JSON.parse(g.picks_json).includes(b.assetId))h.reject(400,'Select the photo first');
   if(typeof b.text!=='string'||b.text.length>500||/[\u0000-\u0008\u000b-\u001f]/u.test(b.text))h.reject(400,'Enter up to 500 characters');
   const notes=JSON.parse(g.notes_json).filter(n=>n.assetId!==b.assetId);
   if(b.text.trim())notes.push({assetId:b.assetId,text:b.text.trim()});
   const serialized=JSON.stringify(notes);
   if(serialized.length>50000)h.reject(400,'Shorten the retouching notes');
   const res=await run(db,`UPDATE photo_review_grants AS g SET notes_json=?,edition=edition+1
     WHERE g.id=? AND g.edition=? AND ${scope} AND ${notFinal}`,serialized,g.id,exp);
   if(!res.meta.changes)h.reject(409,'Review changed. Check the saved notes.');
   return h.json({edition:exp+1,notes});
 }
 if(parts.length===3&&parts[2]==='picks'&&method==='PUT'){
 const b=await h.jsonBody(request),exp=assertEdition(b,h),selection=b.selectedAssetIds;
 if(!Array.isArray(selection)||selection.length>2500||new Set(selection).size!==selection.length||selection.some(s=>!ids.has(s)))h.reject(400,'Choose items from this gallery revision');
 const res=await run(db,`UPDATE photo_review_grants AS g SET picks_json=?,edition=edition+1 WHERE g.id=? AND g.edition=? AND ${scope} AND ${notFinal}`,JSON.stringify(selection),g.id,exp);
 if(!res.meta.changes)h.reject(409,'Selections changed or were approved; reload before retrying');return h.json({edition:exp+1,selectedAssetIds:selection});
 }
 if(parts.length===3&&parts[2]==='approve'&&method==='POST'){
 if(g.role!=='couple')h.reject(403,'Only the couple can approve');const b=await h.jsonBody(request),exp=assertEdition(b,h);
 if(exp!==g.edition)h.reject(409,env.STUDIO_REVIEW_NOTES==='enabled'?'Review the latest retouching notes before approval':'Review the current selection before approval');
 const receipt=await one(db,`SELECT f.* FROM photo_couple_final f JOIN photo_review_grants g ON g.id=f.grant_id
 WHERE g.id=? AND g.edition=? AND ${scope}`,g.id,exp);
 if(receipt)return h.json({approval:approvedDto(receipt)});
 if(g.notes_json && g.notes_json!=='[]'){
   const active=JSON.parse(g.notes_json).filter(n=>JSON.parse(g.picks_json).includes(n.assetId));
   if(active.length && (env.STUDIO_REVIEW_NOTES!=='enabled'||JSON.stringify(active)!==JSON.stringify(b.notes)))
     h.reject(409,'Review the latest retouching notes before approval');
 }
 if(!JSON.parse(g.picks_json).length)h.reject(400,'Choose at least one photo');
 // A D1 record alone cannot establish that the approved preview is still present.
 // Bound open R2 operations. Recheck the edition and live authority at commit.
 const selected=JSON.parse(g.picks_json);
 const proofs=await list(db,`SELECT p.storage_key,p.byte_size FROM photo_proofs p
   JOIN json_each(?) j ON j.value=p.asset_id WHERE p.studio_id=? AND p.gallery_id=?`,
   g.picks_json,g.studio_id,g.gallery_id);
 if(proofs.length!==selected.length)h.reject(409,'Ask the studio to upload a preview for every selected photo before approving.');
 if(!env.PROOFS?.head)h.reject(503,'Private proof storage unavailable');
 for(let i=0;i<proofs.length;i+=4){
   const ready=await Promise.all(proofs.slice(i,i+4).map(async proof=>{
     const stored=await env.PROOFS.head(proof.storage_key);
     return stored?.size===proof.byte_size;
   }));
   if(ready.includes(false))h.reject(409,'Selected preview unavailable. Ask the studio to restore the proof before approving.');
 }
 const res=await run(db,`INSERT INTO photo_couple_final(studio_id,gallery_id,version,grant_id,picks_json,approved_at) SELECT g.studio_id,g.gallery_id,g.version,g.id,g.picks_json,? FROM photo_review_grants g
 WHERE g.id=? AND g.role='couple' AND g.edition=? AND json_array_length(g.picks_json)>0 AND ${scope}
 ON CONFLICT(studio_id,gallery_id,version) DO NOTHING`,new Date().toISOString(),g.id,exp);
 const final=await one(db,`SELECT f.* FROM photo_couple_final f JOIN photo_review_grants g ON g.id=f.grant_id WHERE f.grant_id=? AND g.edition=? AND ${scope}`,g.id,exp);
 if(!final)h.reject(409,'Another approval won or your picks changed. Reload.');return h.json({approval:approvedDto(final)},res.meta.changes?201:200);
 }
 h.notFound();
}
