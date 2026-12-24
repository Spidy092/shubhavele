// Production-scoped album layout metadata. Originals stay with the verified Studio editor;
// no user-supplied URL, renderer code, uploaded media or wider project permissions.
import {validateAlbumLayoutSnapshot,albumLayoutDigest} from '../../../album/layout-contract.mjs';
import {sessionFromBinding} from '../../worker.mjs';
const uri=/^[A-Za-z0-9_-]{1,128}$/;
const sha=/^[a-f0-9]{64}$/;
const validAsset=/^sha256:[a-f0-9]{64}$/;
const enc=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(value)))));
const json=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
const no=()=>json(404,{error:'Album layout unavailable'});
const failed=(code,status=400)=>Object.assign(Error(code),{status});
const safeKeys=(value,keys)=>value && typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
const all=async(db,q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const cap=131072;
const schema=['photo_hosted_album_layouts','photo_hosted_album_offer_links','photo_hosted_album_review_events','photo_hosted_album_final_fresh','photo_hosted_album_delivery_fresh','photo_hosted_album_link_fresh'];
export async function hostedAlbumLayoutReady(env){
 if(env.STUDIO_HOSTED_ALBUM_LAYOUT!=='enabled'||env.STUDIO_ENV!=='production'||!env.DB)return false;
 try{const names=new Set((await env.DB.prepare('SELECT name FROM sqlite_schema').all()).results.map(x=>x.name));return schema.every(n=>names.has(n));}catch{return false;}
}
async function body(req,limit=cap){
 if((req.headers.get('content-type')||'').split(';')[0]!=='application/json'||!req.body||Number(req.headers.get('content-length')||0)>limit)throw failed('Invalid album request',413);
 const r=req.body.getReader(),chunks=[];let n=0;
 try{for(;;){const next=await r.read();if(next.done)break;n+=next.value.length;if(n>limit){await r.cancel();throw failed('Album request too large',413)}chunks.push(next.value);}}finally{r.releaseLock();}
 try{return JSON.parse(await new Blob(chunks).text())}catch{throw failed('Invalid album request')}
}
const source=`FROM photo_galleries g JOIN photo_studios s ON s.id=g.studio_id
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject AND m.active=1
 JOIN photo_couple_final f ON f.studio_id=g.studio_id AND f.gallery_id=g.id
 JOIN photo_review_grants c ON c.id=f.grant_id AND c.studio_id=f.studio_id AND c.gallery_id=f.gallery_id AND c.version=f.version AND c.role='couple'
 JOIN photo_gallery_revisions r ON r.studio_id=g.studio_id AND r.gallery_id=g.id AND r.version=f.version
 WHERE g.studio_id=? AND g.project_id=? AND g.id=? AND f.version=? AND m.subject=?`;
const current=' AND f.version=(SELECT max(x.version) FROM photo_gallery_revisions x WHERE x.studio_id=g.studio_id AND x.gallery_id=g.id)';
const head=`(SELECT COALESCE(MAX(l.revision),0) FROM photo_hosted_album_layouts l WHERE l.studio_id=g.studio_id AND l.gallery_id=g.id AND l.source_version=f.version)`;
const rowFields='l.revision,l.selection_sha256 AS selectionSha256,l.layout_sha256 AS layoutSha256,l.layout_json AS layoutJson,l.saved_at AS savedAt';
const dto=row=>{if(!row)return null;const {layoutJson,...rest}=row;return {...rest,isCurrent:Boolean(rest.isCurrent),layout:JSON.parse(layoutJson)}};
async function approvedSource(db,scope,useCurrent){
 const row=await first(db,`SELECT f.grant_id AS approvalId,f.approved_at AS approvedAt,f.picks_json AS picksJson,r.items_json AS itemsJson ${source}${useCurrent?current:''}`,...scope);
 if(!row)return null;
 const picks=JSON.parse(row.picksJson),items=new Map(JSON.parse(row.itemsJson).map(x=>[x.assetId,x]));
 if(!Array.isArray(picks)||!picks.length||new Set(picks).size!==picks.length||picks.some(x=>typeof x!=='string'||!validAsset.test(x)||!items.has(x)))return null;
 row.picks=picks;row.pin=await digest(['shubhavele.hosted-layout-selection.v1',...scope.slice(0,4),row.approvalId,row.approvedAt,picks.map(x=>[x,items.get(x).fileName,items.get(x).ceremony??null])]);
 return row;
}
async function readLayout(db,scope,revision=null){
 // Read historical exact revisions under current Studio authority. They cannot be used as the head of a replacement gallery.
 const selected=await approvedSource(db,scope,false);
 if(!selected)return undefined;
 const row=await first(db,`SELECT ${rowFields},l.revision=${head} AND f.version=(SELECT max(x.version) FROM photo_gallery_revisions x WHERE x.studio_id=g.studio_id AND x.gallery_id=g.id) AS isCurrent
   ${source.replace(' WHERE g.studio_id',' JOIN photo_hosted_album_layouts l ON l.studio_id=g.studio_id AND l.project_id=g.project_id AND l.gallery_id=g.id AND l.source_version=f.version AND l.approval_id=f.grant_id AND l.approved_at=f.approved_at WHERE g.studio_id')}
   AND l.selection_sha256=? AND l.revision=COALESCE(?,${head})`,...scope,selected.pin,revision);
 return dto(row);
}
async function saveLayout(db,scope,input){
 if(!safeKeys(input,['expectedRevision','layout'])||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>=200)throw failed('Invalid or exhausted album revision');
 const selected=await approvedSource(db,scope,true);
 if(!selected)throw failed('Approved original IDs unavailable',404);
 let visible;
 try{visible=validateAlbumLayoutSnapshot(input.layout,selected.picks)}catch{throw failed('Invalid layout or photo outside approved selection')}
 const serialized=JSON.stringify(visible);if(enc.encode(serialized).length>cap)throw failed('Album layout too large',413);
 const hash=await albumLayoutDigest(selected.pin,serialized),revision=input.expectedRevision+1;
 await db.prepare(`INSERT INTO photo_hosted_album_layouts(studio_id,project_id,gallery_id,source_version,revision,approval_id,approved_at,selection_sha256,layout_sha256,layout_json,saved_by)
 SELECT g.studio_id,g.project_id,g.id,f.version,?,f.grant_id,f.approved_at,?,?,?,m.subject ${source}${current}
 AND f.grant_id=? AND f.approved_at=? AND f.picks_json=? AND r.items_json=? AND ${head}=?
 ON CONFLICT(studio_id,gallery_id,source_version,revision) DO NOTHING`)
 .bind(revision,selected.pin,hash,serialized,...scope,selected.approvalId,selected.approvedAt,selected.picksJson,selected.itemsJson,input.expectedRevision).run();
 if(!await approvedSource(db,scope,true))throw failed('Album selection changed',409);
 const row=await readLayout(db,scope,revision);
 if(!row||row.layoutSha256!==hash)throw failed('Album changed in another session. Reopen the saved version.',409);
 return row;
}
// Called by the shared storage upload adapter prior to reservation, and rechecked by link trigger inside the same D1 batch as the offer.
export async function currentHostedLayoutLink(db,actor,gallery,sourceVersion,revision,layoutSha256){
 if(!Number.isSafeInteger(revision)||revision<1||!sha.test(layoutSha256||''))return null;
 const row=await first(db,`SELECT g.studio_id AS studioId,g.project_id AS projectId FROM photo_galleries g JOIN photo_studios s ON s.id=g.studio_id AND s.owner_subject=?
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject AND m.active=1 WHERE g.id=?`,actor,gallery);
 if(!row)return null;
 const layout=await readLayout(db,[row.studioId,row.projectId,gallery,sourceVersion,actor],revision);
 if(!layout?.isCurrent||layout.layoutSha256!==layoutSha256||layout.layout.spreads.some(s=>Object.values(s).filter(x=>x?.boxes).some(p=>p.boxes.some(f=>!f.id))))return null;
 return {studioId:row.studioId,gallery,sourceVersion,revision,layoutSha256};
}
export function hostedLayoutLinkStatement(db,link,offer,pdf){
 return db.prepare(`INSERT INTO photo_hosted_album_offer_links(offer_id,studio_id,gallery_id,source_version,revision,layout_sha256,pdf_sha256)
 SELECT id,?,?,?,?,?,? FROM photo_album_offers WHERE id=?`).bind(link.studioId,link.gallery,link.sourceVersion,link.revision,link.layoutSha256,pdf,offer);
}
const linked=`FROM photo_hosted_album_offer_links p JOIN photo_hosted_album_layouts l ON l.studio_id=p.studio_id AND l.gallery_id=p.gallery_id AND l.source_version=p.source_version AND l.revision=p.revision AND l.layout_sha256=p.layout_sha256`;
const latest='l.revision=(SELECT MAX(q.revision) FROM photo_hosted_album_layouts q WHERE q.studio_id=l.studio_id AND q.gallery_id=l.gallery_id AND q.source_version=l.source_version)';
async function readProofLayout(db,offer,actor){
 // Owner may inspect exact historical comments; only the named recipient of the current proof can review.
 const row=await first(db,`SELECT l.layout_json AS layoutJson,p.layout_sha256 AS layoutSha256,p.pdf_sha256 AS pdfSha256,p.revision,
   o.owner=? AS isOwner,(${latest} AND EXISTS(SELECT 1 FROM photo_album_current c WHERE c.id=o.id)) AS isCurrent,o.decision
   ${linked} JOIN photo_album_history o ON o.id=p.offer_id WHERE o.id=? AND o.digest=p.pdf_sha256
   AND (o.owner=? OR (o.recipient=? AND ${latest} AND EXISTS(SELECT 1 FROM photo_album_current c WHERE c.id=o.id)))`,actor,offer,actor,actor);
 if(!row)return null;
 const events=await all(db,`SELECT request_id AS requestId,spread_id AS spreadId,side,frame_index AS frameIndex,asset_id AS assetId,decision,note,recorded_at AS recordedAt
 FROM photo_hosted_album_review_events WHERE offer_id=? ORDER BY id`,offer);
 const {layoutJson,...rest}=row;
 // Repeat authority after fetching event metadata. No token, storage key, recipient ID or raw internal actor ID is returned.
 const still=await first(db,`SELECT 1 ${linked} JOIN photo_album_history o ON o.id=p.offer_id WHERE o.id=? AND o.digest=p.pdf_sha256
 AND (o.owner=? OR (o.recipient=? AND ${latest} AND EXISTS(SELECT 1 FROM photo_album_current c WHERE c.id=o.id)))`,offer,actor,actor);
 return still?{...rest,isOwner:Boolean(rest.isOwner),isCurrent:Boolean(rest.isCurrent),layout:JSON.parse(layoutJson),events}:null;
}
async function appendReview(db,offer,actor,input){
 if(!safeKeys(input,['requestId','layoutSha256','pdfSha256','spreadId','side','frameIndex','assetId','decision','note'])||
 !uri.test(input.requestId||'')||!sha.test(input.layoutSha256||'')||!sha.test(input.pdfSha256||'')||
 typeof input.spreadId!=='string'||!['note','approved','changes'].includes(input.decision)||
 typeof input.note!=='string'||input.note.length>500||/[\u0000-\u001f\u007f]/u.test(input.note))throw failed('Invalid review action');
 const note=input.note.trim();if(input.decision!=='approved'&&!note)throw failed('Add a correction note');
 const state=await readProofLayout(db,offer,actor);
 if(!state?.isCurrent||state.isOwner||state.layoutSha256!==input.layoutSha256||state.pdfSha256!==input.pdfSha256)throw failed('Proof changed',409);
 const spread=state.layout.spreads.find(s=>s.id===input.spreadId);if(!spread)throw failed('Unknown spread');
 if(input.side!==null||input.frameIndex!==null||input.assetId!==null){
   if(input.decision!=='note'||!['left','right','panorama'].includes(input.side)||!Number.isInteger(input.frameIndex)||input.frameIndex<0||
    typeof input.assetId!=='string'||!validAsset.test(input.assetId)||spread[input.side]?.boxes?.[input.frameIndex]?.id!==input.assetId)throw failed('Frame does not match proof');
 }
 const prior=state.events.find(e=>e.requestId===input.requestId);
 const same=e=>e&&e.spreadId===input.spreadId&&e.side===input.side&&e.frameIndex===input.frameIndex&&e.assetId===input.assetId&&e.decision===input.decision&&e.note===note;
 if(prior){if(!same(prior))throw failed('Review request changed',409);return {saved:true,replayed:true};}
 if(state.decision)throw failed('This review is final',409);
 const result=await db.prepare(`INSERT INTO photo_hosted_album_review_events(offer_id,request_id,actor,spread_id,side,frame_index,asset_id,decision,note)
 SELECT p.offer_id,?,o.recipient,?,?,?,?,?,? ${linked} JOIN photo_album_current o ON o.id=p.offer_id
 WHERE o.id=? AND o.recipient=? AND o.decision IS NULL AND ${latest} AND p.layout_sha256=? AND p.pdf_sha256=?
 AND (SELECT count(*) FROM photo_hosted_album_review_events e WHERE e.offer_id=p.offer_id)<500
 ON CONFLICT(offer_id,request_id) DO NOTHING`).bind(input.requestId,input.spreadId,input.side,input.frameIndex,input.assetId,input.decision,note,offer,actor,input.layoutSha256,input.pdfSha256).run();
 if(!result.meta?.changes){
   const again=await readProofLayout(db,offer,actor);
   if(!again?.isCurrent||!same(again.events.find(e=>e.requestId===input.requestId)))throw failed('Proof changed or review capacity exhausted',409);
   return {saved:true,replayed:true};
 }
 return {saved:true};
}
export async function handleHostedAlbumLayout(request,env){
 const url=new URL(request.url);
 const layout=/^\/api\/studios\/([A-Za-z0-9_-]{1,128})\/galleries\/([A-Za-z0-9_-]{1,128})\/album-layout\/([1-9][0-9]{0,7})$/.exec(url.pathname);
 const review=/^\/api\/albums\/([A-Za-z0-9_-]{1,128})\/layout-review$/.exec(url.pathname);
 if(!layout&&!review)return null;
 if(url.origin!==env.AUTH_ORIGIN||!await hostedAlbumLayoutReady(env))return no();
 if(!['GET','POST'].includes(request.method)||request.headers.get('sec-fetch-site')==='cross-site')return no();
 if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return no();
 try {
  const actor=await sessionFromBinding(request,env);
  if(!actor||request.headers.get('x-studio-context')!==encodeURIComponent(actor.subject))return no();
  if(layout){
   const [,studio,gallery,sourceVersion]=layout;
   const project=url.searchParams.get('project');
   const rev=url.searchParams.get('revision');
   if(!uri.test(project||'')||[...url.searchParams.keys()].some(k=>!['project','revision'].includes(k))||
      url.searchParams.getAll('project').length!==1||url.searchParams.getAll('revision').length>1||
      (rev!==null&&!/^[1-9][0-9]{0,2}$/.test(rev))||(request.method==='POST'&&rev!==null))return no();
   const scope=[studio,project,gallery,Number(sourceVersion),actor.subject];
   if(request.method==='POST')return json(200,{head:await saveLayout(env.DB,scope,await body(request))});
   const head=await readLayout(env.DB,scope,rev===null?null:Number(rev));
   return head===undefined?no():json(200,{head});
  }
  if(url.search||env.STUDIO_ALBUM_PILOT!=='enabled'||!env.ALBUM_FILES?.get)return no();
  const offer=review[1];
  if(request.method==='POST')return json(200,await appendReview(env.DB,offer,actor.subject,await body(request,4096)));
  const result=await readProofLayout(env.DB,offer,actor.subject);return result?json(200,result):no();
 }catch(error){
  if(error.status&&[400,404,409,413].includes(error.status))return json(error.status,{error:error.message});
  return json(503,{error:'Album layout temporarily unavailable'});
 }
}
