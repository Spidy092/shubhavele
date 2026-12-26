// Internal, separately gated Naadu V8 immutable revision writer only. The
// actual app's trusted owner adapter must establish the current verified host,
// local release and exact actual request origin before invoking it, and render
// preflight the expected canonical snapshot. No API, access, purchase, media,
// public preview, publication job or production authority is supplied here.
import {prepareReviewedNaaduFormalSnapshot,validateFrozenNaaduFormalReview} from './formal-invitation-review.mjs';

const unavailable=()=>({state:'review-unavailable'});
const clock="CAST(unixepoch('now','subsec')*1000 AS INTEGER)";
const shape=x=>x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&
 Reflect.ownKeys(x).every(k=>typeof k==='string')&&Reflect.ownKeys(x).length===Object.keys(x).length&&
 Object.keys(x).sort().join(',')==='actorId,expectedDraftVersion,expectedSnapshotJson,invitationId';
const from=`FROM invitations i JOIN user u ON u.id=i.owner_id AND u.emailVerified=1`;
const scope=`WHERE i.id=? AND i.owner_id=? AND i.draft_version=? AND i.template_id='naadu'
 AND i.draft=? AND i.updated_at<=${clock}
 AND json_extract(i.draft,'$._versions.schema')=2
 AND json_extract(i.draft,'$._versions.template')=8
 AND json_extract(i.draft,'$._versions.renderer')=8
 AND NOT EXISTS(SELECT 1 FROM revisions prior WHERE prior.invitation_id=i.id AND
   (json_extract(prior.snapshot,'$.templateId') IS NOT 'naadu'
    OR json_extract(prior.snapshot,'$._versions.schema') IS NOT 2
    OR json_extract(prior.snapshot,'$._versions.template') IS NOT 8
    OR json_extract(prior.snapshot,'$._versions.renderer') IS NOT 8))`;
const reviewedScope=` AND EXISTS(SELECT 1 FROM formal_invitation_reviews q
 WHERE q.invitation_id=i.id AND q.owner_id=i.owner_id AND q.draft_version=i.draft_version
 AND q.schema_version=2 AND q.template_version=8 AND q.renderer_version=8
 AND q.receipt_id=? AND q.draft_sha256=? AND q.snapshot_sha256=? AND q.markers_json=?
 AND q.reviewed_at=? AND q.reviewed_at>=i.updated_at AND q.reviewed_at<=${clock})`;
// No visible block has no review requirement, not an implied review. If a
// prior receipt somehow exists for the SAME draft version, hold the mismatch.
const optionalScope=` AND NOT EXISTS(SELECT 1 FROM formal_invitation_reviews q
 WHERE q.invitation_id=i.id AND q.draft_version=i.draft_version)`;

/** The expectedSnapshotJson is produced only by the trusted app's prior render
 * preflight of prepareReviewedNaaduFormalSnapshot, never from the client.
 * Recompute the current exact snapshot and proof; one native conditional write
 * rechecks all mutable facts before insertion. A returned row is a private
 * immutable content candidate, not an authorization or publication receipt. */
export async function commitReviewedNaaduFormalRevision(env,input,trusted){
 if(!shape(input)||typeof input.expectedSnapshotJson!=='string'||!input.expectedSnapshotJson)return unavailable();
 try{
  const request={actorId:input.actorId,invitationId:input.invitationId,expectedDraftVersion:input.expectedDraftVersion};
  const prepared=await prepareReviewedNaaduFormalSnapshot(env,request,trusted);
  if(!['reviewed','not-required'].includes(prepared.state))return {state:prepared.state};
  const snapshot=JSON.stringify(prepared.snapshot);
  if(snapshot!==input.expectedSnapshotJson)return unavailable();
  const proof=prepared.state==='reviewed'?prepared.snapshot._formalReview:null;
  const args=[input.invitationId,input.actorId,input.expectedDraftVersion,prepared.observedDraftJson];
  if(proof)args.push(proof.receiptId,proof.draftSha256,proof.snapshotSha256,JSON.stringify(proof.markers),proof.reviewedAt);
  const condition=scope+(proof?reviewedScope:optionalScope);
  const id=crypto.randomUUID();
  const result=await env.DB.prepare(`INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at)
   SELECT ?,i.id,i.draft_version,?,${clock} ${from} ${condition}
   ON CONFLICT(invitation_id,draft_version) DO NOTHING`).bind(id,snapshot,...args).run();
  // Readback also requires the exact still-current owner, bytes, receipt and
  // historical pin. A concurrent later save may retain a valid old immutable
  // artifact, but must not return it as the current confirmed candidate.
  const row=await env.DB.prepare(`SELECT r.* ${from}
   JOIN revisions r ON r.invitation_id=i.id AND r.draft_version=i.draft_version
   ${condition} AND r.snapshot=? AND r.created_at>=i.updated_at AND r.created_at<=${clock}
   ${proof?'AND r.created_at>=?':''}`)
   .bind(...args,snapshot,...(proof?[proof.reviewedAt]:[])).first();
  if(!row||row.snapshot!==snapshot||row.draft_version!==input.expectedDraftVersion)return unavailable();
  const confirmed=await validateFrozenNaaduFormalReview(JSON.parse(row.snapshot),{projectId:input.invitationId,draftVersion:row.draft_version});
  if(confirmed.state!==prepared.state)return unavailable();
  return {state:'frozen',revision:row,replayed:result.meta?.changes!==1};
 }catch{return unavailable();}
}
