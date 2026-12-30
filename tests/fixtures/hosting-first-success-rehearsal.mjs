// NONSHIPPING rehearsal only. Not imported by any product route or worker.
// Every writer in this isolated rehearsal goes through this coordinator.
// D1 and R2 are not one transaction: once-only D1 receipt, serialized eligibility
// for a later generation, and exact R2 lost-ACK reconciliation are separate.
import {liveKey,promoteArtifact} from '../../workers/application/publication.mjs';
import {resolveHostingSoldTerm,FIRST_HOSTING_SUCCESS_CONTRACT} from '../../workers/application/hosting-calendar-term.mjs';
const encoder=new TextEncoder();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=code=>{throw Object.assign(new Error(code),{code})};
const db=(env,sql,...params)=>env.DB.prepare(sql).bind(...params);
const row=(env,id)=>db(env,'SELECT * FROM hosting_first_success_rehearsal WHERE invitation_id=?',id).first();
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=128&&/^[A-Za-z0-9_.:-]+$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const exactDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function initialSold(soldTerm){
 const result=resolveHostingSoldTerm({soldTerm,existingActivation:null,firstSuccessReceipt:null});
 if(result.status==='legacy-retained')return result;
 if(result.status!=='awaiting-first-publication'||result.soldTerm.months!==12||result.soldTerm.calendar!=='Asia/Kolkata')fail('rehearsal-invalid-sold-term');
 return result;
}
function marker(target){
 const rev=encodeURIComponent(target.revisionId||'').replaceAll('-','%2D');
 return `<!doctype html>\n<!-- sv:1:${target.publicId.replaceAll('-','%2D')}:${target.generation}:${target.kind}:${rev}:${target.expiresAt??''} -->\n`;
}
async function targetOf(artifact){
 if(!artifact||!['live','tombstone'].includes(artifact.kind)||
   (artifact.kind==='live'?!opaque(artifact.revisionId):artifact.revisionId!==null)||
   !positive(artifact.generation)||
   (artifact.kind==='live'?!(artifact.expiresAt===null||positive(artifact.expiresAt)):artifact.expiresAt!==null)||!exactDigest(artifact.sha256)||
   typeof artifact.html!=='string'||encoder.encode(artifact.html).length>512*1024)fail('rehearsal-invalid-artifact');
 liveKey(artifact.publicId); // reuse current exact public ID validation
 const target={publicId:artifact.publicId,generation:artifact.generation,revisionId:artifact.revisionId,kind:artifact.kind,expiresAt:artifact.expiresAt,sha256:artifact.sha256};
 if(!artifact.html.startsWith(marker(target))||await sha(artifact.html)!==target.sha256)fail('rehearsal-invalid-artifact');
 return target;
}
async function parseRecorded(r){
 if(!r)fail('rehearsal-record-missing');
 const soldTerm=JSON.parse(r.sold_term_json),target=JSON.parse(r.first_target_json);
 if(soldTerm.invitationId!==r.invitation_id||soldTerm.orderId!==r.order_id||target.publicId!==r.public_id)fail('rehearsal-record-scope');
 if(initialSold(soldTerm).status!=='awaiting-first-publication')fail('rehearsal-record-scope');
 if(r.activation_json===null&&r.r2_receipt_json===null)return {soldTerm,target,activation:null};
 if(r.activation_json===null||r.r2_receipt_json===null)fail('rehearsal-incomplete-receipt');
 const activation=JSON.parse(r.activation_json),raw=JSON.parse(r.r2_receipt_json);
 const verified=resolveHostingSoldTerm({soldTerm,existingActivation:activation,firstSuccessReceipt:null});
 if(verified.status!=='recorded'||raw.publicId!==target.publicId||raw.generation!==target.generation||
   raw.revisionId!==target.revisionId||raw.sha256!==target.sha256||raw.expiresAt!==target.expiresAt||
   raw.kind!==target.kind||raw.uploaded!==activation.firstSuccess.firstSucceededAtMs||
   activation.firstSuccess.publicationGeneration!==target.generation||
   activation.firstSuccess.publishedRevisionId!==target.revisionId||
   activation.firstSuccess.artifactSha256!==target.sha256||
   typeof raw.version!=='string'||!raw.version||raw.version.length>256||
   typeof raw.etag!=='string'||!raw.etag||raw.etag.length>256||raw.receiptRef!==activation.firstSuccess.receiptRef||
   raw.receiptRef!=='r2receipt:'+await sha(JSON.stringify({...target,uploaded:raw.uploaded,version:raw.version,etag:raw.etag})))fail('rehearsal-record-conflict');
 return {soldTerm,target,activation:verified.activation};
}
// Trusted local fixture registration only. No user-controlled order or price.
// A pre-existing R2 live key without our registered candidate is not a
// trustable new sale; never infer its first successful publication.
export async function registerFirstSuccess(env,{soldTerm,artifact}){
 const checked=initialSold(soldTerm);
 if(checked.status==='legacy-retained')return checked; // no legacy write or promotion
 const sold=checked.soldTerm,target=await targetOf(artifact);
 if(target.kind!=='live')fail('rehearsal-invalid-first-candidate');
 let r=await row(env,sold.invitationId);
 if(!r){
  const prior=await env.PUBLISHED_HTML.head(liveKey(target.publicId));
  if(prior){
   r=await row(env,sold.invitationId);
   if(!r)fail('rehearsal-untracked-live');
  }else{
   await db(env,`INSERT OR IGNORE INTO hosting_first_success_rehearsal
    (invitation_id,order_id,public_id,sold_term_json,first_target_json)
    VALUES (?,?,?,?,?)`,sold.invitationId,sold.orderId,target.publicId,JSON.stringify(sold),JSON.stringify(target)).run();
   r=await row(env,sold.invitationId);
  }
 }
 if(!r||r.order_id!==sold.orderId||r.public_id!==target.publicId)fail('rehearsal-registration-conflict');
 const record=await parseRecorded(r);
 if(!same(record.soldTerm,sold)||!same(record.target,target))fail('rehearsal-registration-conflict');
 return {status:r.withdrawal_intent_json!==null?'withdrawn-or-pending':record.activation?'recorded':'awaiting-first-publication',activation:record.activation};
}
async function readLive(env,target){
 const obj=await env.PUBLISHED_HTML.get(liveKey(target.publicId));
 if(!obj)return null;
 try{
  const metadata=obj.customMetadata,uploaded=obj.uploaded?.getTime();
  if(!metadata||metadata.publicId!==target.publicId||metadata.generation!==String(target.generation)||
    metadata.kind!==target.kind||(metadata.revisionId||null)!==target.revisionId||metadata.sha256!==target.sha256||
    (target.expiresAt===null?metadata.expiresAt!=null:metadata.expiresAt!==String(target.expiresAt))||
    !positive(uploaded)||typeof obj.version!=='string'||!obj.version||obj.version.length>256||
    typeof obj.httpEtag!=='string'||!obj.httpEtag||obj.httpEtag.length>256||obj.size>512*1024)
    fail('rehearsal-live-not-exact');
  const html=await obj.text();
  if(!html.startsWith(marker(target))||await sha(html)!==target.sha256)fail('rehearsal-live-not-exact');
  const raw={...target,uploaded,version:obj.version,etag:obj.httpEtag};
  return {...raw,receiptRef:'r2receipt:'+await sha(JSON.stringify(raw))};
 }finally{if(!obj.bodyUsed)await obj.body?.cancel().catch(()=>{});}
}
async function saveFirstSuccess(env,r,record,raw){
 const sold=record.soldTerm,target=record.target;
 const receipt={contract:FIRST_HOSTING_SUCCESS_CONTRACT,invitationId:sold.invitationId,orderId:sold.orderId,
  offerRevision:sold.offerRevision,paidRevisionId:sold.paidRevisionId,publishedRevisionId:target.revisionId,
  receiptRef:raw.receiptRef,publicationGeneration:target.generation,kind:'live',
  firstSuccessfulPublication:true,firstSucceededAtMs:raw.uploaded,artifactSha256:target.sha256};
 const candidate=resolveHostingSoldTerm({soldTerm:sold,existingActivation:null,firstSuccessReceipt:receipt});
 if(candidate.status!=='activation-candidate')fail('rehearsal-first-receipt-invalid');
 // Actual once-only private native D1 CAS. Both records become durable or
 // neither does. No newer R2 generation is eligible here until this commits.
 await db(env,`UPDATE hosting_first_success_rehearsal SET activation_json=?,r2_receipt_json=?
  WHERE invitation_id=? AND order_id=? AND public_id=? AND sold_term_json=? AND first_target_json=?
  AND activation_json IS NULL AND r2_receipt_json IS NULL AND withdrawal_receipt_json IS NULL`,JSON.stringify(candidate.activation),JSON.stringify(raw),
  r.invitation_id,r.order_id,r.public_id,r.sold_term_json,r.first_target_json).run();
 const saved=await row(env,r.invitation_id),parsed=await parseRecorded(saved);
 if(!parsed.activation||!same(parsed.activation,candidate.activation)||!same(JSON.parse(saved.r2_receipt_json),raw))
   fail('rehearsal-first-receipt-cas-conflict');
 return parsed.activation;
}
export async function promoteWithFirstSuccess(env,{invitationId,orderId,artifact}){
 const target=await targetOf(artifact);
 if(target.kind!=='live')fail('rehearsal-invalid-first-candidate');
 let r=await row(env,invitationId);
 if(!r||r.order_id!==orderId||r.public_id!==target.publicId)fail('rehearsal-scope-denied');
 let record=await parseRecorded(r);
 if(r.withdrawal_intent_json!==null)fail('rehearsal-withdrawn-or-pending');
 if(record.activation){
   // After the first receipt is durable, the existing generation/ETag CAS
   // drives ordinary re-publications; this never mutates the term record.
   if(target.generation<record.target.generation||
     (target.generation===record.target.generation&&!same(target,record.target)))fail('rehearsal-older-or-conflicting-generation');
   // The first native upload time was unknowable when that initial artifact
   // was prepared. After the private activation is durable, every newer
   // rehearsal live artifact must carry its one exact immutable India cutoff.
   // This does not authorize an initial production provisional expiry/grace.
   if(target.generation>record.target.generation&&target.expiresAt!==record.activation.expiresAtMs)
     fail('rehearsal-calendar-expiry-conflict');
   const current=await env.PUBLISHED_HTML.head(liveKey(target.publicId));
   if(!current||current.customMetadata?.kind!=='live'||current.customMetadata?.publicId!==target.publicId||
     !positive(Number(current.customMetadata?.generation))||
     Number(current.customMetadata.generation)<record.target.generation)fail('rehearsal-recorded-live-missing');
   const result=await promoteArtifact(env.PUBLISHED_HTML,artifact,async()=>!(await row(env,invitationId)).withdrawal_intent_json);
   return {status:'recorded',outcome:result.outcome,activation:record.activation};
 }
 // Unknown first visibility cannot be superseded by another generation.
 // This small rehearsal intentionally does not implement target correction.
 if(!same(target,record.target))fail('rehearsal-awaiting-original-first-receipt');
 try{
   let raw=await readLive(env,record.target);
   if(!raw){
     const result=await promoteArtifact(env.PUBLISHED_HTML,artifact,async()=>!(await row(env,invitationId)).withdrawal_intent_json);
     if(result.outcome!=='done')fail('rehearsal-first-promotion-unconfirmed');
     raw=await readLive(env,record.target);
   }
   if(!raw)fail('rehearsal-first-readback-unconfirmed');
   const activation=await saveFirstSuccess(env,r,record,raw);
   return {status:'recorded',outcome:'done',activation};
 }catch(error){
   // If another same-target worker already made the identical D1 row
   // durable, a newer generation may legitimately have replaced the key.
   // Return that known receipt; do not infer success from the new object.
   r=await row(env,invitationId);record=await parseRecorded(r);
   if(r.withdrawal_intent_json!==null)fail('rehearsal-withdrawn-or-pending');
   if(record.activation)return {status:'recorded',outcome:'reconciled',activation:record.activation};
   throw error;
 }
}

// NONSHIPPING already-authorized fixture withdrawal only. Caller authority
// comes from the existing synthetic withdrawal scenario, never from this
// term state, provider status, or a caller-supplied commercial decision.
// Urgent denial does not wait for a failed/unresolved first-success receipt.
export async function withdrawAuthorizedFixture(env,{invitationId,orderId,artifact}){
 const target=await targetOf(artifact);
 let r=await row(env,invitationId);
 if(!r||r.order_id!==orderId||r.public_id!==target.publicId||target.kind!=='tombstone')fail('rehearsal-scope-denied');
 let record=await parseRecorded(r);
 if(target.generation<=record.target.generation)fail('rehearsal-withdrawal-generation-conflict');
 const expected=JSON.stringify(target);
 const intentMatches=current=>current?.withdrawal_intent_json===expected;
 const bindIntent=async()=>{
  await db(env,`UPDATE hosting_first_success_rehearsal SET withdrawal_intent_json=?
    WHERE invitation_id=? AND order_id=? AND public_id=? AND withdrawal_intent_json IS NULL`,
    expected,invitationId,orderId,target.publicId).run();
  const current=await row(env,invitationId);
  if(!intentMatches(current))fail('rehearsal-withdrawal-generation-conflict');
  return current;
 };
 if(r.withdrawal_intent_json!==null&&!intentMatches(r))fail('rehearsal-withdrawal-generation-conflict');
 // Record the fence when possible. A term-table write fault alone must not
 // override previously authorized guest withdrawal. Exact tombstone readback
 // and another attempt to persist the local disposition will follow.
 try{r=await bindIntent();}catch(error){
  if(error.code==='rehearsal-withdrawal-generation-conflict')throw error;
 }
 // Preserve exact already-observed first success if feasible, but make only
 // one ordinary recovery attempt; never wait for the term receipt or infer
 // success from prepared history, payment, or the current tombstone.
 if(!record.activation){
  try{
   const original=await readLive(env,record.target);
   if(original)await saveFirstSuccess(env,r,record,original);
  }catch{/* unresolved term, continue the authorized tombstone */}
 }
 let denied;
 try{
  const outcome=await promoteArtifact(env.PUBLISHED_HTML,artifact);
  if(outcome.outcome!=='done')fail('rehearsal-withdrawal-unconfirmed');
  denied=await readLive(env,target);
 }catch(error){
  // Native PUT acknowledgement can itself be lost after successful
  // conditional promotion; only an exact current tombstone can confirm it.
  try{denied=await readLive(env,target);}catch{throw error;}
  if(!denied)throw error;
 }
 if(!denied)fail('rehearsal-withdrawal-unconfirmed');
 try{
  r=await bindIntent();
  // Atomic private disposition: use the current durable activation field,
  // not an earlier read that may race a same-candidate exact receipt CAS.
  const disposition=termStatus=>JSON.stringify({termStatus,tombstone:denied});
  await db(env,`UPDATE hosting_first_success_rehearsal
    SET withdrawal_receipt_json=CASE WHEN activation_json IS NULL THEN ? ELSE ? END
    WHERE invitation_id=? AND order_id=? AND public_id=? AND withdrawal_intent_json=?
    AND withdrawal_receipt_json IS NULL`,
    disposition('unresolved-first-success'),disposition('recorded'),invitationId,orderId,target.publicId,expected).run();
  r=await row(env,invitationId);record=await parseRecorded(r);
  const saved=JSON.parse(r.withdrawal_receipt_json);
  if(!same(saved.tombstone,denied)||
    saved.termStatus!==(record.activation?'recorded':'unresolved-first-success'))fail('rehearsal-withdrawal-receipt-conflict');
  return {status:'withdrawn',termStatus:saved.termStatus,activation:record.activation};
 }catch{
  // Actual guest denial remains; do not report a durable term decision.
  // A retry of the exact authorized tombstone can reconcile this receipt.
  return {status:'withdrawn-receipt-pending',termStatus:'unconfirmed'};
 }
}
