// Owner-evaluation internal event records. A record ID is never a guest
// registration code, share token or public photo-delivery grant.
import {eventOwnerPage} from '../../event-owner-page.mjs';
const UUID=/^[a-f0-9-]{36}$/;
const error=(status,message='Event record unavailable')=>Response.json({error:message},{status,headers:{'cache-control':'private, no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff'}});
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow','x-content-type-options':'nosniff'}});
const ownerScope=`EXISTS(SELECT 1 FROM photo_evaluation_grants eg JOIN photo_studio_memberships em
 ON em.studio_id=eg.studio_id AND em.subject=eg.owner_subject AND em.active=1
 WHERE eg.studio_id=? AND eg.owner_subject=?)`;
const state=`CASE WHEN e.closed_at IS NOT NULL THEN 'closed' WHEN e.until<=unixepoch() THEN 'expired' ELSE 'open' END`;
const count=`(SELECT count(*) FROM json_each(r.items_json) j JOIN photo_proofs pp ON pp.studio_id=r.studio_id AND pp.gallery_id=r.gallery_id AND pp.asset_id=json_extract(j.value,'$.assetId'))`;
const projection=`SELECT e.code,e.until,e.closed_at AS closedAt,e.created_at AS createdAt,e.studio_id AS studioId,e.gallery_id,e.version,
 s.name studio,g.name gallery,g.project_id AS projectId,p.name project,${state} AS state,json_array_length(r.items_json) revisionItems,${count} proofRecords
 FROM photo_evaluation_events e JOIN photo_studios s ON s.id=e.studio_id AND s.owner_subject=e.owner_subject
 JOIN photo_galleries g ON g.id=e.gallery_id AND g.studio_id=e.studio_id
 JOIN photo_projects p ON p.id=g.project_id AND p.studio_id=g.studio_id
 JOIN photo_gallery_revisions r ON r.studio_id=e.studio_id AND r.gallery_id=e.gallery_id AND r.version=e.version
 WHERE e.studio_id=? AND e.owner_subject=? AND ${ownerScope}`;
export const evaluationEventPath=path=>/^\/(?:desk\/events|api\/events)(?:\/|$)/.test(path);
export async function evaluationEventReady(db){
 const expected={photo_evaluation_events:'table',photo_eval_events_history:'index',photo_eval_event_valid:'trigger',photo_eval_event_close_only:'trigger',photo_eval_event_keep:'trigger'};
 const keys=Object.keys(expected),rows=(await db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name IN ("+keys.map(()=>'?').join(',')+",'photo_events','photo_guest_requests','photo_guest_releases')").bind(...keys).all()).results;
 return Array.isArray(rows)&&rows.length===keys.length&&rows.every(r=>expected[r.name]===r.type)&&
  ['photo_eval_event_valid','photo_eval_event_close_only'].every(n=>/JOIN photo_studio_memberships\b/.test(rows.find(r=>r.name===n)?.sql||''));
}
async function body(req){
 if((req.headers.get('content-type')||'').split(';')[0].trim()!=='application/json'||!req.body)return null;
 const r=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let total=0,raw='';
 try{
  for(;;){const item=await r.read();if(item.done)break;total+=item.value.byteLength;if(total>8192){await r.cancel();return null;}raw+=decoder.decode(item.value,{stream:true});}
  const obj=JSON.parse(raw+decoder.decode());return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj:null;
 }catch{return null;}finally{r.releaseLock();}
}
export async function evaluationEventRecords(request,db,grant,owner){
 const u=new URL(request.url),path=u.pathname,method=request.method,sid=grant.studio_id;
 const first=(sql,...args)=>db.prepare(sql).bind(...args).first();
 const all=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
 const args=[sid,owner,sid,owner];
 const active=()=>first(`SELECT eg.expires_at AS expiresAt,unixepoch() AS now FROM photo_evaluation_grants eg JOIN photo_studio_memberships em ON em.studio_id=eg.studio_id AND em.subject=eg.owner_subject AND em.active=1 WHERE eg.studio_id=? AND eg.owner_subject=?`,sid,owner);
 const lease=await active();if(!lease)return error(403);
 if(path.startsWith('/desk/events')){
  if(method!=='GET')return error(405);
  return eventOwnerPage(path,true)??error(404);
 }
 if(path==='/api/events/'){
  if(method==='GET'){
   const filter=u.searchParams.get('historyState')||'',beforeUntil=u.searchParams.get('beforeUntil'),beforeCode=u.searchParams.get('beforeCode');
   if(!['','open','closed','expired'].includes(filter)||[...u.searchParams.keys()].some(k=>!['historyState','beforeUntil','beforeCode'].includes(k)||u.searchParams.getAll(k).length!==1)||
      (beforeUntil===null)!==(beforeCode===null)||(beforeUntil!==null&&(!/^\d{1,16}$/.test(beforeUntil)||!Number.isSafeInteger(Number(beforeUntil))||Number(beforeUntil)<1||!UUID.test(beforeCode))))return error(400,'Check event record filters');
   const galleries=await all(`SELECT s.name studio,s.id studioId,g.name,g.id,g.project_id projectId,r.version,json_array_length(r.items_json) revisionItems,${count} proofRecords
    FROM photo_galleries g JOIN photo_studios s ON s.id=g.studio_id AND s.owner_subject=?
    JOIN photo_gallery_revisions r ON r.studio_id=g.studio_id AND r.gallery_id=g.id AND r.version=(SELECT max(l.version) FROM photo_gallery_revisions l WHERE l.studio_id=g.studio_id AND l.gallery_id=g.id)
    WHERE g.studio_id=? AND ${ownerScope} ORDER BY g.name,g.id`,owner,sid,sid,owner);
   const value=beforeUntil===null?null:Number(beforeUntil);
   const records=await all(projection+` AND (?='' OR ${state}=?) AND (? IS NULL OR e.until<? OR (e.until=? AND e.code<?)) ORDER BY e.until DESC,e.code DESC LIMIT 26`,...args,filter,filter,value,value,value,beforeCode);
   const current=await active();if(!current)return error(403);
   const history=records.slice(0,25),last=history.at(-1);
   return json({internalOnly:true,ownedStudioCount:1,galleries,history,historyNext:records.length>25?{until:last.until,code:last.code}:null,
     serverNow:current.now,expiresAt:current.expiresAt,maxMinutes:Math.max(0,Math.min(1440,Math.floor((current.expiresAt-current.now)/60)))});
  }
  if(method!=='POST'||u.search)return error(404);
  const values=await body(request);
  if(!values||Object.keys(values).length!==3||typeof values.gallery!=='string'||!values.gallery||values.gallery.length>128||
     !Number.isSafeInteger(values.version)||values.version<1||!Number.isSafeInteger(values.minutes)||values.minutes<1||values.minutes>1440)return error(400,'Choose a current gallery revision and a review window of 1–1440 minutes');
  if(lease.now+values.minutes*60>lease.expiresAt)return error(400,'Review window must end within your evaluation access');
  const code=crypto.randomUUID();
  const row=await first(`INSERT INTO photo_evaluation_events(code,studio_id,gallery_id,version,owner_subject,created_at,until)
    SELECT ?,g.studio_id,g.id,r.version,?,unixepoch(),unixepoch()+? FROM photo_galleries g JOIN photo_gallery_revisions r ON r.studio_id=g.studio_id AND r.gallery_id=g.id AND r.version=(SELECT max(l.version) FROM photo_gallery_revisions l WHERE l.studio_id=g.studio_id AND l.gallery_id=g.id)
    JOIN photo_evaluation_grants eg ON eg.studio_id=g.studio_id AND eg.owner_subject=?
    WHERE g.studio_id=? AND g.id=? AND r.version=? AND eg.expires_at>=unixepoch()+? AND ${ownerScope}
    RETURNING code`,code,owner,values.minutes*60,owner,sid,values.gallery,values.version,values.minutes*60,sid,owner);
  if(!row)return error(409,'Gallery revision or evaluation window changed. Refresh before retrying.');
  return json({code:row.code},201);
 }
 const m=/^\/api\/events\/([a-f0-9-]{36})\/(manage|close)$/.exec(path);
 // No guest request, media, QR, ticket, release, withdrawal or public endpoint
 // exists on this evaluation record service.
 if(!m||!UUID.test(m[1]))return error(404);
 const [_,code,action]=m;
 if(action==='manage'&&method==='GET'){
  const after=u.searchParams.get('after');
  if([...u.searchParams.keys()].some(k=>k!=='after'||u.searchParams.getAll(k).length!==1)||
    (after!==null&&(!/^\d{1,8}$/.test(after)||!Number.isSafeInteger(Number(after)))))return error(400,'Check proof record page');
  const summary=await first(projection+` AND e.code=? AND ${state}='open'`,...args,code);
  if(!summary)return error(404);
  const items=await all(`SELECT CAST(j.key AS INTEGER) position,json_extract(j.value,'$.assetId') asset,
    json_extract(j.value,'$.fileName') fileName,json_extract(j.value,'$.ceremony') ceremony,
    EXISTS(SELECT 1 FROM photo_proofs pp WHERE pp.studio_id=e.studio_id AND pp.gallery_id=e.gallery_id AND pp.asset_id=json_extract(j.value,'$.assetId')) proofRecord
    FROM photo_evaluation_events e JOIN photo_gallery_revisions r ON r.studio_id=e.studio_id AND r.gallery_id=e.gallery_id AND r.version=e.version
    JOIN json_each(r.items_json) j WHERE e.studio_id=? AND e.owner_subject=? AND ${ownerScope} AND e.code=?
    AND e.closed_at IS NULL AND e.until>unixepoch() AND CAST(j.key AS INTEGER)>? ORDER BY CAST(j.key AS INTEGER) LIMIT 13`,...args,code,after===null?-1:Number(after));
  const check=await first(projection+` AND e.code=? AND ${state}='open'`,...args,code);const current=await active();
  if(!check||!current)return error(404);
  const page=items.slice(0,12);
  return json({internalOnly:true,summary:check,until:check.until,serverNow:current.now,items:page,next:items.length>12?page.at(-1).position:null});
 }
 if(action==='close'&&method==='POST'&&!u.search){
  const values=await body(request);if(!values||Object.keys(values).length!==0)return error(400,'Confirm record closure');
  const row=await first(`UPDATE photo_evaluation_events SET closed_at=unixepoch() WHERE code=? AND studio_id=? AND owner_subject=? AND closed_at IS NULL AND until>unixepoch() AND ${ownerScope} RETURNING code`,code,sid,owner,sid,owner);
  return row?json({saved:true}):error(404);
 }
 return error(404);
}
