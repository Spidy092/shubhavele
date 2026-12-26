// Local-only review data contract. No route, reviewer grant or publication
// authority. A future trusted server adapter must derive actorId from the
// existing verified owner session and localReviewEnabled from its separately
// approved release; never map either from a browser body or a marker.
import { NAADU_FORMAL_V8_PINS, normalizeNaaduFormalV8Draft, formalNaaduV8Review } from '../shared/naadu-formal-v8.mjs';

const unavailable=()=>({state:'review-unavailable'});
const whole=(pattern,value)=>typeof value==='string'&&pattern.exec(value)?.[0]===value;
const key=value=>whole(/^[A-Za-z0-9_-]{1,128}$/,value);
const projectKey=value=>whole(/^[A-Za-z0-9_-]{1,80}$/,value);
const uuid=value=>whole(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,value);
const digest=value=>whole(/^[a-f0-9]{64}$/,value);
const version=value=>Number.isSafeInteger(value)&&value>0;
const exact=(object,keys)=>object!==null&&typeof object==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(object))&&
 Reflect.ownKeys(object).every(k=>typeof k==='string')&&Object.keys(object).length===Reflect.ownKeys(object).length&&Object.keys(object).sort().join(',')===keys;
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=253402300799999;
const clock="CAST(unixepoch('now','subsec')*1000 AS INTEGER)";
const sha256=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const isPin=p=>exact(p,'renderer,schema,template')&&p.schema===NAADU_FORMAL_V8_PINS.schema&&p.template===NAADU_FORMAL_V8_PINS.template&&p.renderer===NAADU_FORMAL_V8_PINS.renderer;
const markerList=x=>Array.isArray(x)&&x.length>0&&x.length<=32&&x.every(m=>exact(m,'marker,sectionId')&&projectKey(m.sectionId)&&digest(m.marker))&&new Set(x.map(m=>m.sectionId)).size===x.length;

function localEnabled(env,trusted){
 if(trusted?.localReviewEnabled!==true||env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||!env.DB?.prepare)return false;
 try{
  const origin=new URL(env.APP_ORIGIN);
  return origin.protocol==='https:'&&['localhost','127.0.0.1'].includes(origin.hostname)&&origin.origin===env.APP_ORIGIN;
 }catch{return false;}
}
const validRequest=input=>exact(input,'actorId,expectedDraftVersion,invitationId')&&key(input.actorId)&&projectKey(input.invitationId)&&version(input.expectedDraftVersion);

// The opaque trusted actor is supplied separately by the future authenticated
// server route; the database rechecks its current verified owner association.
const rowSQL=`FROM invitations i JOIN user u ON u.id=i.owner_id AND u.emailVerified=1
 WHERE i.id=? AND i.owner_id=? AND i.draft_version=? AND i.template_id='naadu'
 AND json_extract(i.draft,'$._versions.schema')=2
 AND json_extract(i.draft,'$._versions.template')=8
 AND json_extract(i.draft,'$._versions.renderer')=8`;
const rowArgs=input=>[input.invitationId,input.actorId,input.expectedDraftVersion];

async function current(env,input){
 const row=await env.DB.prepare('SELECT i.draft AS draft,i.updated_at AS updated_at '+rowSQL).bind(...rowArgs(input)).first();
 if(!row||typeof row.draft!=='string'||!time(row.updated_at))return null;
 const raw=JSON.parse(row.draft);
 if(!isPin(raw?._versions)||Object.hasOwn(raw,'_formalReview'))return null;
 const draft=normalizeNaaduFormalV8Draft(raw,{projectId:input.invitationId});
 // The new V8 save boundary must persist exact canonical normalized JSON.
 const canonical=JSON.stringify(draft);
 if(!isPin(draft?._versions)||row.draft!==canonical)return null;
 const review=await formalNaaduV8Review(draft,{projectId:input.invitationId});
 if(!exact(review,'markers,status')||!['ready','not-required','needs-edit'].includes(review.status))return null;
 if(review.status==='ready'?!markerList(review.markers):!Array.isArray(review.markers)||review.markers.length!==0)return null;
 return {row,draft,review,draftSha256:await sha256(row.draft),snapshotSha256:await sha256(canonical)};
}

async function receipt(env,input,c){
 // Require the same currently owned, verified, exact draft bytes/version for
 // readback as for INSERT. A later edit never makes an old receipt current.
 const row=await env.DB.prepare(`SELECT q.* FROM formal_invitation_reviews q
 JOIN invitations i ON i.id=q.invitation_id AND i.owner_id=q.owner_id AND i.draft_version=q.draft_version
 JOIN user u ON u.id=i.owner_id AND u.emailVerified=1
 WHERE i.id=? AND i.owner_id=? AND i.draft_version=? AND i.template_id='naadu'
 AND i.draft=? AND q.schema_version=2 AND q.template_version=8 AND q.renderer_version=8
 AND q.reviewed_at>=i.updated_at AND q.reviewed_at<=${clock}
 AND q.draft_sha256=? AND q.snapshot_sha256=? AND q.markers_json=?`)
 .bind(...rowArgs(input),c.row.draft,c.draftSha256,c.snapshotSha256,JSON.stringify(c.review.markers)).first();
 if(!row||!uuid(row.receipt_id)||!time(row.reviewed_at))return null;
 return {receiptId:row.receipt_id,draftVersion:row.draft_version,draftSha256:row.draft_sha256,
  snapshotSha256:row.snapshot_sha256,markers:c.review.markers,reviewedAt:row.reviewed_at};
}

/** Explicit owner confirmation of the exact persisted formal wording. This is
 * called only after the trusted adapter has authenticated the verified host
 * and the host has deliberately requested review of expectedDraftVersion.
 * A review receipt alone never issues a purchase, publication or guest grant. */
export async function recordNaaduFormalReview(env,input,trusted){
 if(!localEnabled(env,trusted)||!validRequest(input))return unavailable();
 try{
  const c=await current(env,input);if(!c)return unavailable();
  if(c.review.status!=='ready')return {state:c.review.status,draftVersion:input.expectedDraftVersion};
  const id=crypto.randomUUID();
  const result=await env.DB.prepare(`INSERT INTO formal_invitation_reviews
  (receipt_id,invitation_id,owner_id,draft_version,schema_version,template_version,renderer_version,draft_sha256,snapshot_sha256,markers_json,reviewed_at)
  SELECT ?,i.id,i.owner_id,i.draft_version,2,8,8,?,?,?,${clock} ${rowSQL}
  AND i.draft=? AND i.updated_at<=${clock}
  ON CONFLICT(invitation_id,draft_version) DO NOTHING`)
  .bind(id,c.draftSha256,c.snapshotSha256,JSON.stringify(c.review.markers),...rowArgs(input),c.row.draft).run();
  const proof=await receipt(env,input,c);
  if(!proof)return unavailable();
  return {state:'review-recorded',receiptId:proof.receiptId,draftVersion:proof.draftVersion,replayed:result.meta?.changes!==1};
 }catch{return unavailable();}
}

/** Internal candidate for the future freeze consumer. This read is NOT a
 * write fence: the actual revision INSERT must recheck the exact saved raw
 * bytes/version/owner and matching immutable receipt in the same statement.
 * No external API may return the private draft bytes or marker list. */
export async function prepareReviewedNaaduFormalSnapshot(env,input,trusted){
 if(!localEnabled(env,trusted)||!validRequest(input))return unavailable();
 try{
  const c=await current(env,input);if(!c)return unavailable();
  if(c.review.status==='needs-edit')return {state:'needs-edit'};
  const base={draftVersion:input.expectedDraftVersion,observedDraftJson:c.row.draft};
  if(c.review.status==='not-required')return {state:'not-required',...base,snapshot:c.draft};
  const proof=await receipt(env,input,c);
  if(!proof)return {state:'needs-review'};
  return {state:'reviewed',...base,snapshot:{...c.draft,_formalReview:proof}};
 }catch{return unavailable();}
}

/** Validate only a server-stored immutable frozen revision, not a request or
 * private preview. This check establishes content/proof consistency, not
 * identity or authorization. It never substitutes a current mutable draft. */
export async function validateFrozenNaaduFormalReview(snapshot,{projectId,draftVersion}={}){
 if(!projectKey(projectId)||!version(draftVersion)||!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))return unavailable();
 try{
  const hasProof=Object.hasOwn(snapshot,'_formalReview');
  const {_formalReview:proof,...raw}=snapshot;
  if(!isPin(raw._versions))return unavailable();
  const draft=normalizeNaaduFormalV8Draft(raw,{projectId});
  const canonical=JSON.stringify(draft);
  if(JSON.stringify(raw)!==canonical)return unavailable();
  const review=await formalNaaduV8Review(draft,{projectId});
  if(review.status==='not-required'&&!hasProof)return {state:'not-required',draft,markers:[]};
  if(review.status!=='ready'||!hasProof||!markerList(review.markers)||
   !exact(proof,'draftSha256,draftVersion,markers,receiptId,reviewedAt,snapshotSha256')||
   proof.draftVersion!==draftVersion||!uuid(proof.receiptId)||!time(proof.reviewedAt)||
   !digest(proof.draftSha256)||!digest(proof.snapshotSha256)||!markerList(proof.markers)||
   proof.draftSha256!==proof.snapshotSha256||proof.snapshotSha256!==await sha256(canonical)||!same(proof.markers,review.markers))return unavailable();
  return {state:'reviewed',draft,markers:review.markers};
 }catch{return unavailable();}
}
