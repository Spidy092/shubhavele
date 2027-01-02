import {isTeamTestAuthority,verifyTeamTestAccess,issueTeamTestPaymentContext,validTeamTestPaymentContext,teamTestAuthRoute,teamTestAppRoute} from './team-test-payment-authority.mjs';
import {readSuggestionStatus} from './customer-settings-local.mjs';
import {boundCustomerSettings} from './customer-settings-binding.mjs';
import {renderSVG} from 'uqr';
import * as commerce from './commerce.mjs';
import { hostingOffer } from './hosting-offer.mjs';
import { emptyInvitation, normalizeInvitation, renderInvitationHtml, getInvitationAssetIds, INVITATION_TEMPLATES, SECTION_TYPES, ordinaryNaaduV1Capability } from '../shared/invitations.mjs';
import { currentTemplatePins, navigationPinsForNewInvitation, formalNaaduLocalReleaseEnabled } from './template-version.mjs';
import { checkedRevisionDraft, readPinnedPaidDraft, isFormalV8DraftReference, checkedCurrentNaaduFormalDraft } from './pinned-revision.mjs';
import { NAADU_FORMAL_V8_PINS, NAADU_FORMAL_V8_MANIFEST, normalizeNaaduFormalV8Draft, validateNaaduFormalV8Transition } from '../shared/naadu-formal-v8.mjs';
import { recordNaaduFormalReview, prepareReviewedNaaduFormalSnapshot } from './formal-invitation-review.mjs';
import { commitReviewedNaaduFormalRevision } from './formal-invitation-freeze.mjs';
import { prepareInvitationRender } from './naadu-formal-render-dispatch.mjs';
import { privateLayoutComparison } from './template-comparison.mjs';
import { templateDraftCopyLocalEnabled, readTemplateDraftCopyPlan, copyTemplateDraft, readLocalPaidTemplateDraftCopyPlan, copyLocalPaidTemplateDraft } from './template-draft-copy.mjs';
import { templateDraftSwitchLocalEnabled, readLocalTemplateDraftSwitchPlan, readLocalTemplateDraftSwitchPreview, applyLocalTemplateDraftSwitch, readLocalTemplateDraftRestoreCapability, readLocalTemplateDraftRestorePlan, restoreLocalTemplateDraftSwitch } from './template-draft-switch.mjs';
import { CUSTOMER_PLANNING_MODULES, customerPlanningLocalEnabled, readCustomerPlanningCapabilities, readCustomerPlanning, writeCustomerPlanning } from './customer-planning.mjs';
import { eventRegistrationDraftLocalEnabled, readEventRegistrationDraft, saveEventRegistrationDraft } from './event-registration-drafts.mjs';
import { readNamedRegistrationCapabilities, listNamedRegistrations, createNamedRegistration, renameNamedRegistration, readNamedRegistrationReceipt } from './event-registration-names.mjs';
import { handleAuth, getIdentity } from './auth.mjs';
import * as auth from './auth.mjs';
import { isStudyVersion, privateWoodlandSnapshot, renderPrivateWoodlandSnapshot, renderFrozenWoodlandSnapshot, savePrivateWoodlandSnapshot } from './woodland-study-preview.mjs';
import { handleWoodlandChapters } from './woodland-chapters.mjs';
import * as payments from './payments.mjs';
import { getPublicationStatus, queuePublication, queueUnpublication, runPublicationJobs, retryPublication, PublicationError, PUBLICATION_MEDIA_UNAVAILABLE } from './publication.mjs';
import { boundedBody, imageInfo, validPngScanlines } from './media.mjs';
import { privateDraftUploadAllowed } from './private-draft-upload-pilot.mjs';
import { readSharedPreviewMaterial } from './shared-preview-read.mjs';
import {classifyPrivateSharedPreviewRecipients,privateSharedPreviewPilotKeys,privateSharedPreviewPilotIssuanceReady} from './private-shared-preview-pilot.mjs';
import {issuePrivateSharedPreviewPilot} from './private-shared-preview-pilot-issue.mjs';
import { handleSuperAdmin } from './admin.mjs';
import { handleOperatorPricing } from './operator-pricing.mjs';
import { publicInvitationOfferField } from './public-invitation-offer-response.mjs';
import { handleSaveDatePrivate } from './save-date/private-drafts.mjs';
import { INVITATION_CARDS_VIEW, invitationListCard } from './invitation-list-cards.mjs';
import { handlePrintableLocalAccount } from './printable/local-account-adapter.mjs';
import { handleCustomerSupport } from './customer-support-entry.mjs';
import { handleStudioTrialStatus } from './studio-trial-status-entry.mjs';

const ID='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const localQR=env=>env.APP_ENV==='development' && env.AUTH_LOCAL_DEV==='true' &&
 /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN);
const asJSON=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const headers={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const csp="default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; font-src 'self' https:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const html=(s,req,status=200)=>new Response(req.method==='HEAD'?null:s,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp}});
const missing=()=>asJSON({error:'not_found'},404);
const uuid=()=>crypto.randomUUID();
const stmt=(env,sql,...values)=>env.DB.prepare(sql).bind(...values);
const now=()=>Date.now();
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
async function json(req){
 const b=await boundedBody(req,196608);
 if(!b)fail(413,'request_too_large');
 try{const v=JSON.parse(new TextDecoder().decode(b));if(!v||typeof v!=='object'||Array.isArray(v))throw 0;return v;}catch{fail(400,'invalid_json');}
}
function normalized(data,templateId,requireTitle=false){
 try{return normalizeInvitation(data,{templateId,requireTitle});}catch{fail(400,'invalid_invitation_content');}
}
function templateList(){return Object.entries(INVITATION_TEMPLATES).map(([id,info])=>({id,...info}));}
function sharedPolicy(env){
 try{
  const p=JSON.parse(env.SHARED_PREVIEW_POLICY||'null');
  if(!p || !['account','preview'].includes(p.scope) || p.recipientVerification!=='verified-email' ||
   typeof p.ownerCounts!=='boolean'||p.pendingReserves!==true||p.replacements!==false||
   p.clock!=='issuance'||p.replenish!==false) return null;
  return p;
 }catch{return null;}
}
function assetRefs(snapshot, visible=false){
 return Array.from(new Set(getInvitationAssetIds(visible?{...snapshot,sections:snapshot.sections.filter(s=>s.enabled)}:snapshot)));
}
async function assertOwnedMedia(env,invitation,snapshot){
 const ids=assetRefs(snapshot);
 if(!ids.length)return;
 const result=await stmt(env,'SELECT count(*) AS n FROM media WHERE invitation_id=? AND id IN (SELECT value FROM json_each(?))',invitation,JSON.stringify(ids)).first();
 if(result.n!==ids.length)fail(400,'invalid_media_reference');
}
async function ownInvitation(env,id,owner){
 const r=await stmt(env,'SELECT * FROM invitations WHERE id=? AND owner_id=?',id,owner).first();
 if(!r)fail(404,'not_found');
 return r;
}
const invitationDTO=(r)=>({id:r.id,templateId:r.template_id,version:r.draft_version,draft:JSON.parse(r.draft),updatedAt:r.updated_at});
// Select at authoritative creation, not at a mutable later preview. V1 records
// remain byte-identical; new source-capable pins persist in the draft JSON.
function createdDraft(env,draft,at,identity,request,id){
 if(draft.templateId==='naadu'&&identity.emailVerified===true&&formalNaaduLocalReleaseEnabled(env,request,at,at))
  return normalizeNaaduFormalV8Draft({...draft,formalBindings:[],_versions:NAADU_FORMAL_V8_PINS},{projectId:id});
 const pins=navigationPinsForNewInvitation(draft.templateId,env.INVITATION_NAVIGATION_RELEASE,at,at);
 return pins?.renderer!==currentTemplatePins(draft.templateId)?.renderer ? {...draft,_versions:pins} : draft;
}
function retainedDraftPins(row){
 const old=JSON.parse(row.draft);
 // Temporary phase-1 guard: old preview/freeze paths must never render V8.
 // Version-specific current GET/PUT below do not use this legacy helper.
 if(isFormalV8DraftReference(old))fail(409,'revision_requires_compatible_renderer');
 return Object.hasOwn(old,'_versions') ? checkedRevisionDraft(row.draft,row.template_id)._versions : null;
}
// Scope the retry identifier to the verified account. Replays never replace saved edits.
async function claimLocalDraft(request,env,identity){
 if(identity.emailVerified!==true)fail(403,'verified_email_required');
 const input=await json(request), owner=identity.id;
 if(typeof input.expectedOwnerId!=='string'||input.expectedOwnerId!==owner)fail(409,'claim_account_changed');
 if(input.templateId!=='naadu')fail(400,'invalid_template');
 const localId=typeof input.localDraftId==='string'?input.localDraftId.toLowerCase():'';
 if(localId.length!==36||!new RegExp('^'+ID+'$').test(localId))fail(400,'local_draft_id_required');
 const draft=normalized(input.draft,'naadu',true);
 if(assetRefs(draft).length||draft.coverImageAlt||draft.address||draft.mapUrl||
    draft.sections.some(x=>x.type!=='text'||x.imageAlt))fail(400,'local_draft_content_not_supported');
 if(draft.eventTime&&!draft.eventDate)fail(400,'invalid_invitation_content');
 const key=new TextEncoder().encode(JSON.stringify(['shubhavele:claim-local:v1',owner,localId]));
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',key)).slice(0,16);
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
 const ts=now();
 const write=await stmt(env,'INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',id,owner,uuid(),'naadu',JSON.stringify(createdDraft(env,draft,ts,identity,request,id)),ts,ts).run();
 const row=await ownInvitation(env,id,owner);
 if(row.template_id!=='naadu')fail(409,'claim_conflict');
 return asJSON(invitationDTO(row),write.meta.changes===1?201:200);
}
// Dashboard create retries use their own account-scoped intent namespace. The
// legacy non-intent request remains unchanged for older clients. This is not
// a guest draft import and a retry cannot overwrite the existing working copy.
const createIntentPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const createSessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER))`;
async function createDashboardInvitation(request,env,identity){
 if(request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_not_allowed');
 const input=await json(request),{templateId}=input,owner=identity.id;
 if(typeof templateId!=='string'||templateId.length<1||templateId.length>100)fail(400,'invalid_template');
 if(Object.keys(input).sort().join(',')!=='createIntentId,expectedOwnerId,templateId'||typeof input.createIntentId!=='string'||!createIntentPattern.test(input.createIntentId)||typeof input.expectedOwnerId!=='string')fail(400,'invalid_create_intent');
 if(input.expectedOwnerId!==owner)fail(409,'create_account_changed');
 if(identity.emailVerified!==true)fail(403,'verified_email_required');
 // Fresh server-side Better Auth receipt; the supplied account is only a
 // mismatch fence, never authority. Recheck the exact session in the write.
 const authResponse=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:request.headers.get('cookie')||''}}),env);
 if(authResponse.status>=500)fail(503,'temporary_failure');
 const authValue=authResponse.ok?await authResponse.json():null,session=authValue?.session;
 if(authValue?.user?.id!==owner||authValue.user.emailVerified!==true||typeof session?.id!=='string'||session.userId!==owner||!Number.isFinite(Date.parse(session.expiresAt))||Date.parse(session.expiresAt)<=now())fail(401,'verified_sign_in_required');
 const scope=[session.id,owner],enforce=async()=>{if(!(await stmt(env,'SELECT 1 AS ok WHERE '+createSessionFence,...scope).first())?.ok)fail(401,'verified_sign_in_required');};
 const key=new TextEncoder().encode(JSON.stringify(['shubhavele:create-invitation:v1',owner,input.createIntentId]));
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',key)).slice(0,16);bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');const id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-'),time=now();
 const read=()=>stmt(env,'SELECT * FROM invitations WHERE id=? AND owner_id=? AND '+createSessionFence,id,owner,...scope).first();
 // A prior creation remains recoverable even if its design is no longer in
 // the current catalogue. Authenticate and bind the request before readback.
 const prior=await read();await enforce();
 if(prior){if(prior.template_id!==templateId)fail(409,'create_intent_conflict');return asJSON({...invitationDTO(prior),createIntentId:input.createIntentId},200);}
 // This response proves only that this invocation did not start a draft. An
 // earlier transport-uncertain invocation on a different Worker may still
 // commit; never advertise general cancellation of the stable intent.
 if(!Object.hasOwn(INVITATION_TEMPLATES,templateId))return asJSON({error:'create_intent_template_unavailable',noWrite:true,ownerId:owner,templateId,createIntentId:input.createIntentId},400);
 const write=await stmt(env,`INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ${createSessionFence} ON CONFLICT(id) DO NOTHING`,id,owner,uuid(),templateId,JSON.stringify(createdDraft(env,emptyInvitation(templateId),time,identity,request,id)),time,time,...scope).run();
 const row=await read();
 await enforce();if(!row||row.template_id!==templateId)fail(409,'create_intent_conflict');
 return asJSON({...invitationDTO(row),createIntentId:input.createIntentId},write.meta.changes===1?201:200);
}
// Fresh actual session receipt, matching existing dashboard creation.
// A browser account assertion is a continuity fence, never authority.
async function designCopyVerifiedSession(request,env,owner){
 const authResponse=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:request.headers.get('cookie')||''}}),env);
 if(authResponse.status>=500)fail(503,'temporary_failure');
 const authValue=authResponse.ok?await authResponse.json():null,session=authValue?.session;
 if(authValue?.user?.id!==owner||authValue.user.emailVerified!==true||typeof session?.id!=='string'||session.userId!==owner||!Number.isFinite(Date.parse(session.expiresAt))||Date.parse(session.expiresAt)<=now())fail(401,'verified_sign_in_required');
 return session.id;
}
// A frozen invitation retains its first pins forever, even after the new
// source-capable renderer is released or disabled. Never upgrade a paid or
// previously previewed invitation merely because a newer renderer exists.
async function invitationPins(env,row){
 const first=await stmt(env,'SELECT snapshot FROM revisions WHERE invitation_id=? ORDER BY draft_version ASC LIMIT 1',row.id).first();
 const saved=retainedDraftPins(row);
 if(!first)return saved??currentTemplatePins(row.template_id);
 const pins=checkedRevisionDraft(first.snapshot,row.template_id)._versions;
 if(saved&&['schema','template','renderer'].some(k=>saved[k]!==pins[k]))fail(409,'revision_requires_compatible_renderer');
 return pins;
}
async function freeze(env,row,{checkVisibleMedia=false,checkout=false,formalContext}={}){
 if(isFormalV8DraftReference(JSON.parse(row.draft))){
  // No external HTTP caller supplies this internal verified local context.
  // Share/checkout/publication remain held for V8 in the current local phase.
  if(checkVisibleMedia||checkout||formalContext?.identity?.id!==row.owner_id||
     formalContext.identity.emailVerified!==true||
     !formalNaaduLocalReleaseEnabled(env,formalContext.request,row.created_at))fail(409,'formal_external_action_unavailable');
  const input={actorId:row.owner_id,invitationId:row.id,expectedDraftVersion:row.draft_version};
  const trusted={localReviewEnabled:true};
  const prepared=await prepareReviewedNaaduFormalSnapshot(env,input,trusted);
  if(!['reviewed','not-required'].includes(prepared.state))fail(409,'formal_review_required');
  const plan=await prepareInvitationRender(prepared.snapshot,{projectId:row.id,draftVersion:row.draft_version,mode:'frozen',
   formalEnabled:true,formalManifest:NAADU_FORMAL_V8_MANIFEST});
  const estimate=await plan.render({mediaUrl:()=> 'https://assets.test.invalid/'+ 'x'.repeat(330)});
  if(new TextEncoder().encode(estimate).byteLength>380000)fail(413,'invitation_too_large_to_publish');
  await assertOwnedMedia(env,row.id,plan.draft);
  // Atomic exact current owner/version/raw bytes and proof fence; never
  // freeze from an independently validated but subsequently stale preflight.
  const frozen=await commitReviewedNaaduFormalRevision(env,{...input,expectedSnapshotJson:JSON.stringify(prepared.snapshot)},trusted);
  if(frozen.state!=='frozen')fail(409,'formal_review_required');
  return frozen.revision;
 }
 const draft=normalized(JSON.parse(row.draft),row.template_id,true);
 const pins=await invitationPins(env,row);
 if(!pins)fail(409,'revision_requires_compatible_renderer');
 const snapshot={...draft,_versions:pins};
 // Refuse an unrenderable revision before opening checkout. Use a conservative
 // per-asset URL placeholder to leave room for the final retained asset URLs.
 const estimate=renderInvitationHtml(snapshot,{mediaUrl:()=> 'https://assets.test.invalid/'+ 'x'.repeat(330)});
 if(new TextEncoder().encode(estimate).byteLength>380000)fail(413,'invitation_too_large_to_publish');
 await assertOwnedMedia(env,row.id,snapshot);
 if(checkout){
  const issues=checkoutMediaIssues(env,snapshot);
  if(issues.length)blockUnconfiguredCheckout(issues);
  await assertCheckoutVisibleMedia(env,row.id,snapshot);
 }
 if(checkVisibleMedia)for(const asset of assetRefs(snapshot,true))await publicationMedia(env,row.id,asset,true);
 // The database write itself rejects a conflicting pin if a concurrent
 // freeze (including a deployment boundary) won selection on another version.
 await stmt(env,`INSERT OR IGNORE INTO revisions (id,invitation_id,draft_version,snapshot,created_at) SELECT ?,?,?,?,?
  WHERE NOT EXISTS(SELECT 1 FROM revisions WHERE invitation_id=? AND (json_extract(snapshot,'$._versions.schema') IS NOT ? OR json_extract(snapshot,'$._versions.template') IS NOT ? OR json_extract(snapshot,'$._versions.renderer') IS NOT ?))`,uuid(),row.id,row.draft_version,JSON.stringify(snapshot),now(),row.id,pins.schema,pins.template,pins.renderer).run();
 const frozen=await stmt(env,'SELECT * FROM revisions WHERE invitation_id=? AND draft_version=?',row.id,row.draft_version).first();
 if(!frozen)fail(409,'revision_requires_compatible_renderer');
 const actual=checkedRevisionDraft(frozen.snapshot,row.template_id)._versions;
 if(['schema','template','renderer'].some(k=>actual[k]!==pins[k]))fail(409,'revision_requires_compatible_renderer');
 return frozen;
}
function token(x){if(!/^[A-Za-z0-9_-]{8,100}$/.test(x??'')||typeof x!=='string')fail(400,'idempotency_key_required');return x;}
function recipientEmails(raw,owner,policy){
 if(!Array.isArray(raw)||raw.length>3)fail(400,'invalid_recipients');
 const normalized=raw.map(s=>typeof s==='string'?s.trim().toLowerCase():'');
 if(normalized.some(s=>s.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(s)||s.split('@').length!==2)||new Set(normalized).size!==normalized.length)fail(400,'invalid_recipients');
 if(normalized.includes(owner))fail(400,'owner_is_already_authorized');
 if(normalized.length+(policy.ownerCounts?1:0)>3)fail(409,'member_limit');
 return normalized.sort();
}
function previewDTO(r){
 const value=classifyPrivateSharedPreviewRecipients(r.request_key,r.recipients);
 if(value.kind==='invalid')fail(503,'preview_temporarily_unavailable');
 return {id:r.id,url:'/share-preview/'+r.id+'/',expiresAt:r.expires_at,issuedAt:r.issued_at,revokedAt:r.revoked_at,recipients:value.emails};
}
async function issue(env,row,identity,input,policy){
 const key=token(input.idempotencyKey), recipients=recipientEmails(input.memberEmails??[],identity.email.toLowerCase(),policy);
 const fingerprint=JSON.stringify([row.id,recipients]);
 // Legacy receipts remain unchanged. A durable pilot marker can never be
 // aliased to a second credit by a later legacy issue using the same raw key.
 const marker=privateSharedPreviewPilotKeys(key).marked;
 if(await stmt(env,'SELECT id FROM preview_grants WHERE owner_id=? AND request_key=?',row.owner_id,marker).first())fail(409,'idempotency_key_reused');
 const existing=await stmt(env,'SELECT * FROM preview_grants WHERE owner_id=? AND request_key=?',row.owner_id,key).first();
 if(existing){if(existing.fingerprint!==fingerprint)fail(409,'idempotency_key_reused');return previewDTO(existing);}
 // Do not downgrade a marked account into global legacy issuance. Existing
 // raw receipt replay/read remains unchanged; production pilot issuance owns
 // the cross-format account union. Global rollback must keep issuance off.
 const production=env.APP_ENV==='production';
 if(production&&await stmt(env,"SELECT id FROM preview_grants WHERE owner_id=? AND instr(request_key,':')>0",row.owner_id).first())fail(503,'preview_policy_pending');
 const revision=await freeze(env,row), snapshot=JSON.parse(revision.snapshot), id=uuid();
 const doc=renderInvitationHtml(snapshot,{mediaUrl:a=>'/share-preview/'+id+'/media/'+a,preview:true});
 if(new TextEncoder().encode(doc).byteLength>400000)fail(413,'preview_too_large');
 // Never reserve a credit until its private HTML is ready. An interrupted prepare can
 // leave an unreachable private object, but never consume a credit or reset a deadline.
 const htmlKey='previews/'+id+'/index.html';
 await env.DRAFTS.put(htmlKey,doc,{httpMetadata:{contentType:'text/html; charset=utf-8',cacheControl:'private, no-store'}});
 const issued=now();
 const result=await stmt(env,`
 INSERT INTO preview_grants (id,owner_id,invitation_id,revision_id,request_key,fingerprint,slot,recipients,issued_at,expires_at,html_key)
 SELECT ?1,?2,?3,?4,?5,?6,slots.slot,?7,?8,?8+3600000,?9
 FROM (SELECT 1 slot UNION ALL SELECT 2 UNION ALL SELECT 3) slots
 WHERE NOT EXISTS (SELECT 1 FROM preview_grants WHERE owner_id=?2 AND (slot=slots.slot OR request_key IN (?5,?12)))
 AND (?13=0 OR NOT EXISTS(SELECT 1 FROM preview_grants WHERE owner_id=?2 AND instr(request_key,':')>0))
 AND (?10=0 OR (SELECT count(*) FROM (
  SELECT value FROM preview_grants pg, json_each(pg.recipients) WHERE pg.owner_id=?2
  UNION SELECT value FROM json_each(?7)
 ))<=?11) ORDER BY slots.slot LIMIT 1
 `,id,row.owner_id,row.id,revision.id,key,fingerprint,JSON.stringify(recipients),issued,htmlKey,Number(policy.scope==='account'),policy.ownerCounts?2:3,marker,Number(production)).run();
 const actual=await stmt(env,'SELECT * FROM preview_grants WHERE owner_id=? AND request_key=?',row.owner_id,key).first();
 if(actual){
  if(actual.id!==id)await env.DRAFTS.delete(htmlKey).catch(()=>{});
  if(actual.fingerprint!==fingerprint)fail(409,'idempotency_key_reused');
  return previewDTO(actual);
 }
 if(result.meta.changes===0){
  await env.DRAFTS.delete(htmlKey).catch(()=>{});
  if(await stmt(env,'SELECT id FROM preview_grants WHERE owner_id=? AND request_key=?',row.owner_id,marker).first())fail(409,'idempotency_key_reused');
  if(production&&await stmt(env,"SELECT id FROM preview_grants WHERE owner_id=? AND instr(request_key,':')>0",row.owner_id).first())fail(503,'preview_policy_pending');
  if(await stmt(env,'SELECT count(*) AS n FROM preview_grants WHERE owner_id=?',row.owner_id).first('n')>=3)fail(409,'preview_allowance_exhausted');
  fail(409,'member_limit');
 }
 fail(503,'preview_retry_same_key');
}
async function readMedia(env,request,invitation,id){
 const row=await stmt(env,'SELECT * FROM media WHERE id=? AND invitation_id=?',id,invitation).first();
 if(!row)return missing();
 // Protected endpoints ignore conditional and Range headers, and never emit 304.
 const object=request.method==='HEAD'?await env.DRAFTS.head(row.storage_key):await env.DRAFTS.get(row.storage_key);
 // As with checkout/publication, the owned row must agree with the stored object.
 if(!object||object.size!==row.bytes||object.customMetadata?.sha256!==row.sha256){
  await object?.body?.cancel().catch(()=>{});
  return missing();
 }
 return new Response(request.method==='HEAD'?null:object.body,{headers:{...headers,'Content-Type':row.mime,'Content-Length':String(row.bytes),'Content-Disposition':'inline','Accept-Ranges':'none'}});
}
// An attempt is scoped to a verified owner and invitation. The media primary
// key doubles as the receipt. Each competing writer uses its own private key.
async function uploadAttempt(request,row){
 const attempt=request.headers.get('X-Upload-Attempt');
 if(attempt===null)return null;
 if(!new RegExp('^'+ID+'$').test(attempt))fail(400,'invalid_upload_attempt');
 const scope=JSON.stringify(['photo-v1',row.owner_id,row.id,attempt]);
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope)));
 hash[6]=(hash[6]&15)|64;
 hash[8]=(hash[8]&63)|128;
 const hex=Array.from(hash.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
async function uploadReceipt(env,row,id,sha){
 const media=await stmt(env,'SELECT * FROM media WHERE invitation_id=? AND id=?',row.id,id).first();
 if(!media)return null;
 if(sha && media.sha256!==sha)fail(409,'upload_attempt_conflict');
 const object=await env.DRAFTS.head(media.storage_key);
 if(!object||object.size!==media.bytes||object.customMetadata?.sha256!==media.sha256)fail(503,'upload_receipt_unavailable');
 return {id,url:'/api/invitations/'+row.id+'/uploads/'+id,width:media.width,height:media.height};
}
async function storeMedia(env,request,row,attempt){
 const max=Number(env.MAX_UPLOAD_BYTES), dim=Number(env.MAX_IMAGE_DIMENSION), cap=Number(env.MAX_IMAGES_PER_INVITATION);
 if(!Number.isSafeInteger(max)||max<1||max>12_000_000||!Number.isSafeInteger(dim)||dim<1||dim>8192||!Number.isSafeInteger(cap)||cap<1||cap>64)fail(503,'upload_policy_not_configured');
 const bytes=await boundedBody(request,max);
 if(!bytes)fail(413,'image_too_large');
 const image=imageInfo(bytes);
 if(!image||request.headers.get('content-type')?.split(';')[0].trim()!==image.mime||image.width<1||image.height<1||image.width>dim||image.height>dim||image.width*image.height>16_000_000)fail(415,'invalid_image');
 if(image.mime==='image/png'&&!(await validPngScanlines(bytes)))fail(415,'invalid_image');
 const id=attempt||uuid(), key='owned/'+row.id+'/'+(attempt?uuid():id)+'.'+image.ext;
 const sha=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).reduce((a,b)=>a+b.toString(16).padStart(2,'0'),'');
 if(attempt){
  const prior=await uploadReceipt(env,row,id,sha);
  if(prior)return prior;
 }
 // Write immutable private bytes before DB attachment. A crash may leave a private orphan, never an exposed asset.
 await env.DRAFTS.put(key,bytes,{httpMetadata:{contentType:image.mime},customMetadata:{sha256:sha}});
 const write=await stmt(env,'INSERT INTO media (id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM media WHERE invitation_id=?)<? ON CONFLICT(id) DO NOTHING',id,row.id,key,image.mime,bytes.byteLength,image.width,image.height,sha,now(),row.id,cap).run();
 if(write.meta.changes!==1){await env.DRAFTS.delete(key);
  if(attempt){
   const winner=await uploadReceipt(env,row,id,sha);
   if(winner)return winner;
  }
  fail(409,'image_limit');
 }
 return {id,url:'/api/invitations/'+row.id+'/uploads/'+id,width:image.width,height:image.height};
}
function publicAssetOrigin(env){
 try{
  const base=new URL(env.PUBLIC_ASSET_ORIGIN);
  if(base.protocol==='https:'&&base.origin.length<=200&&base.pathname==='/'&&
     !base.search&&!base.hash&&!base.username&&!base.password)return base;
 }catch{}
 return null;
}
const checkoutStorageMethods={
 DB:['prepare','batch'],
 DRAFTS:['head','get','put','delete'],
 PUBLISHED_HTML:['head','get','put'],
 PUBLIC_ASSETS:['head','put'],
};
function checkoutStorageIssues(env){
 // Check binding types only. Do not call storage or the provider from preflight.
 return Object.entries(checkoutStorageMethods)
  .filter(([binding,methods])=>!methods.every(method=>typeof env[binding]?.[method]==='function'))
  .map(([binding])=>binding);
}
function checkoutMediaIssues(env,snapshot){
 if(!assetRefs(snapshot,true).length)return [];
 const base=publicAssetOrigin(env);
 return !base||(env.APP_ENV==='staging'&&base.origin==='https://assets.test.invalid')?['PUBLIC_ASSET_ORIGIN']:[];
}
async function assertCheckoutVisibleMedia(env,invitationId,snapshot){
 const ids=assetRefs(snapshot,true);
 if(!ids.length)return;
 const {results}=await stmt(env,`SELECT storage_key,bytes,sha256 FROM media
   WHERE invitation_id=? AND id IN (SELECT value FROM json_each(?))`,invitationId,JSON.stringify(ids)).all();
 if(results.length!==ids.length)fail(409,'CHECKOUT_MEDIA_UNAVAILABLE');
 // The paid preview uses these exact private bytes. Before creating a new
 // order, check only its visible assets; do not copy or publish anything.
 for(let i=0;i<results.length;i+=4){
  const readable=await Promise.all(results.slice(i,i+4).map(async media=>{
   const source=await env.DRAFTS.head(media.storage_key);
   return source?.size===media.bytes&&source.customMetadata?.sha256===media.sha256;
  }));
  if(readable.some(value=>!value))fail(409,'CHECKOUT_MEDIA_UNAVAILABLE');
 }
}
function blockUnconfiguredCheckout(issues){
 // Keep diagnostics to fixed names. Never output credentials, binding IDs or origins.
 console.error('checkout_storage_not_configured',{issues});
 fail(503,'CHECKOUT_STORAGE_NOT_CONFIGURED');
}
function canHandOffPaymentSession(order){
 return !order.entitled&&['creating','active','paid_pending'].includes(order.status);
}
async function recordedCheckoutIssues(env,order){
 const issues=checkoutStorageIssues(env);
 if(issues.length||!canHandOffPaymentSession(order))return issues;
 const revision=await stmt(env,`SELECT r.snapshot,i.template_id FROM revisions r JOIN invitations i ON i.id=r.invitation_id
   WHERE r.id=? AND r.invitation_id=?`,order.revisionId,order.invitationId).first();
 if(!revision)return ['CHECKOUT_REVISION'];
 try{
  const draft=checkedRevisionDraft(revision.snapshot,revision.template_id);
  return checkoutMediaIssues(env,draft);
 }catch{return ['CHECKOUT_REVISION'];}
}
async function orderForStatus(env,order){
 if(!order||!canHandOffPaymentSession(order)||!(await recordedCheckoutIssues(env,order)).length)return order;
 return {...order,...(Object.hasOwn(order,'paymentSessionId')?{paymentSessionId:null}:{}),resumeBlocked:true};
}
async function publicationMedia(env,invitationId,asset,preflight=false){
  const m=await stmt(env,'SELECT * FROM media WHERE invitation_id=? AND id=?',invitationId,asset).first();
  if(!m)throw new PublicationError(PUBLICATION_MEDIA_UNAVAILABLE);
  const base=publicAssetOrigin(env);
  if(!base)fail(503,'public_asset_origin_missing');
  const key='customers/'+invitationId+'/'+m.sha256+'.'+m.storage_key.split('.').at(-1);
  const existing=await env.PUBLIC_ASSETS.head(key);
  if(existing){if(existing.customMetadata?.sha256!==m.sha256||existing.size!==m.bytes)fail(409,'immutable_asset_conflict');}
  else{
   const source=preflight?await env.DRAFTS.head(m.storage_key):await env.DRAFTS.get(m.storage_key);
   if(!source||source.size!==m.bytes||source.customMetadata?.sha256!==m.sha256){
    await source?.body?.cancel().catch(()=>{});
    throw new PublicationError(PUBLICATION_MEDIA_UNAVAILABLE);
   }
   if(preflight)return;
   const result=await env.PUBLIC_ASSETS.put(key,source.body,{onlyIf:new Headers({'If-None-Match':'*'}),httpMetadata:{contentType:m.mime,cacheControl:'public, max-age=31536000, immutable'},customMetadata:{sha256:m.sha256}});
   if(!result){const winner=await env.PUBLIC_ASSETS.head(key);if(winner?.customMetadata?.sha256!==m.sha256||winner?.size!==m.bytes)fail(409,'immutable_asset_conflict');}
  }
  return new URL(key,base).href;
}
async function publishedRender(env,{invitationId,revisionId}){
 const draft=await readPinnedPaidDraft(env,{invitationId,revisionId}), known=new Map();
 for(const asset of assetRefs(draft,true))known.set(asset,await publicationMedia(env,invitationId,asset));
 return renderInvitationHtml(draft,{mediaUrl:a=>known.get(a)});
}
// An external order mutation may only use its immutable, compatible legacy
// revision. Never infer its version from the current mutable invitation.
async function requirePaymentRevision(env,order){
 const revision=await stmt(env,`SELECT r.snapshot,i.template_id FROM revisions r JOIN invitations i ON i.id=r.invitation_id
   WHERE r.id=? AND r.invitation_id=?`,order.revisionId,order.invitationId).first();
 try{if(!revision)throw Error();checkedRevisionDraft(revision.snapshot,revision.template_id);}
 catch{fail(409,'payment_revision_unavailable');}
}
async function reconcileOwnedPayment(env,owner,orderId,paymentOptions={},verified=false){
 // Apply the cooldown after verifying order ownership; a different owner cannot block this order.
 const recorded=await payments.readPaymentOrder(env,{ownerId:owner,orderId});
 if(recorded.paymentProvider==='razorpay'){
  if(!verified)fail(403,'verification_required');
  if(!payments.razorpayTestRecoveryConfigured(env,paymentOptions))fail(503,'RAZORPAY_TEST_UNAVAILABLE');
 }
 await requirePaymentRevision(env,recorded);
 const t=now(), window=payments.PAYMENT_CHECK_INTERVAL_MS;
 // Resume and scheduled maintenance also check the provider. Reserve a public
 // retry slot only when the original unpaid order is due for an actual recheck.
 const op=await stmt(env,`
  INSERT INTO reconciliation_cooldowns (order_id,available_at)
  SELECT o.id,? FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
  WHERE o.id=? AND i.owner_id=? AND (o.state='paid' OR o.last_checked_at<=?)
  ON CONFLICT(order_id) DO UPDATE SET available_at=excluded.available_at
  WHERE reconciliation_cooldowns.available_at<=?
 `,t+window,orderId,owner,t-window,t).run();
 if(!op.meta.changes)fail(429,'payment_check_cooldown');
 return recorded.paymentProvider==='razorpay'
  ? payments.reconcilePaymentOrder(env,{ownerId:owner,orderId},paymentOptions)
  : payments.reconcilePaymentOrder(env,{ownerId:owner,orderId});
}
const genericPreview='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shubhavele private preview</title><h1>Shubhavele private preview</h1><p>Sign in with the email address invited to this preview.</p><a href="/app/">Sign in</a></html>';
function safeMutation(req,env){
 if(!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.get('origin')!==env.APP_ORIGIN)fail(403,'origin_not_allowed');
}
function woodlandStudyAvailable(url,env){
 return env.APP_ENV==='development' && env.AUTH_LOCAL_DEV==='true' &&
  env.WOODLAND_STORYBOOK_STUDY==='true' && url.origin===env.APP_ORIGIN &&
  ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
}
// A selected production customer origin is a host boundary, not CORS.
// Check it before authentication, capability leakage, private files or writes.
function primaryHostFence(request,env){
 const selected=env.APP_PRIMARY_HOST_TARGET;
 if(selected===undefined){
  // Root cannot be enabled by merely changing APP_ORIGIN on an older config.
  if(env.APP_ENV==='production'&&env.APP_ORIGIN==='https://shubhavele.life')return asJSON({error:'primary_origin_not_configured'},503);
  return null; // unchanged legacy/local/live locked rollout until selected.
 }
 const primary=selected==='apex-primary'?'https://shubhavele.life':selected==='live'?'https://live.shubhavele.life':null;
 if(!primary||env.APP_ENV!=='production'||env.APP_ORIGIN!==primary)return asJSON({error:'primary_origin_not_configured'},503);
 const u=new URL(request.url);
 if(u.origin===primary)return null;
 const alias=selected==='apex-primary'?'https://live.shubhavele.life':'https://shubhavele.life';
 if(u.origin===alias&&u.pathname==='/api/auth/capabilities'&&request.method==='GET')return asJSON({google:false,password:false});
 return asJSON({error:'not_available_on_this_host'},404);
}
// The ordinary catalogue owns response composition. Only an explicit local,
// server-composed reader can supply a compact offer pair; the default Worker
// and all production requests remain unchanged until a trusted producer exists.
// A separate, explicitly injected local review marker, not checkout or a
// quote. The capability and public DTO must come from one fresh pair read.
function localCatalogueOfferReviewEnabled(request,env,readOffer,reviewOffer){
 const url=new URL(request.url),origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 return typeof reviewOffer==='function'&&reviewOffer===readOffer&&request.method==='GET'&&
  env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEAM_TEST_ONLY!=='true'&&
  env.TEST_PUBLIC_OFFER_APP_READ==='enabled'&&env.TEST_CUSTOMER_OFFER_REVIEW==='enabled'&&
  env.TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT==='local-v1'&&
  env.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled'&&env.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled'&&
  env.TEST_OPERATOR_PRICING_ATOMIC_DELIVERY==='enabled'&&
  /^https:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(env.APP_ORIGIN||'')&&
  url.origin===env.APP_ORIGIN&&url.pathname==='/api/templates'&&!url.search&&!url.hash&&
  (origin===null||origin===env.APP_ORIGIN)&&(site===null||site==='same-origin'||site==='none');
}
async function localCatalogueOfferField(request,env,readOffer,reviewOffer){
 const url=new URL(request.url);
 if(typeof readOffer!=='function'||request.method!=='GET'||env.TEAM_TEST_ONLY==='true'||
    env.TEST_PUBLIC_OFFER_APP_READ!=='enabled'||!localQR(env)||url.origin!==env.APP_ORIGIN)return {};
 try{
  const pair=await readOffer(env);
  const field=publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON),offer=field.publicInvitationOffer;
  if(offer.state==='available'&&offer.offerId==='standard-invitation'&&localCatalogueOfferReviewEnabled(request,env,readOffer,reviewOffer))
   return {...field,customerOfferReview:Object.freeze({contract:'local-customer-offer-review/v1',available:true,offerId:offer.offerId,version:offer.version})};
  return field;
 }catch{return publicInvitationOfferField(undefined,undefined);}
}
function localCalendarReviewEntry(request,env){
 try{
  const url=new URL(request.url),origin=new URL(env.APP_ORIGIN);
  return env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
   env.TEST_CUSTOMER_FROZEN_CEREMONY_REVIEW==='local-v1'&&env.TEAM_TEST_ONLY!=='true'&&
   origin.origin===env.APP_ORIGIN&&origin.protocol==='https:'&&['localhost','127.0.0.1'].includes(origin.hostname)&&
   url.origin===origin.origin&&request.headers.get('sec-fetch-site')!=='cross-site'&&
   (!request.headers.has('origin')||request.headers.get('origin')===env.APP_ORIGIN);
 }catch{return false;}
}
async function handler(request,env,resolveIdentity=getIdentity,ctx,paymentOptions={},planningOptions={},registrationOptions={},readOffer,reviewOffer){
 const fence=primaryHostFence(request,env);if(fence)return fence;
 const url=new URL(request.url), path=url.pathname, method=request.method, read=method==='GET'||method==='HEAD';
 // Trusted local TEST transport is usable only on the actual configured origin.
 if(url.origin!==env.APP_ORIGIN){paymentOptions={};planningOptions={};registrationOptions={};}
 const woodland=path.match(new RegExp('^/preview/('+ID+')/woodland-storybook(?:/frozen/([1-9][0-9]{0,15})|/(chapters(?:/settings)?))?/?$'));
 if(woodland&&(!woodlandStudyAvailable(url,env)||(!read&&!(method==='POST'&&!woodland[2]&&(!woodland[3]||woodland[3]==='chapters/settings')))))return missing();
 if(path.startsWith('/api/auth/'))return handleAuth(request,env,ctx);
 // The disposable atomic-order composition is create/provision only.
 if(payments.localAtomicCheckoutMode(env)&&method==='POST'&&
    (path===payments.CASHFREE_WEBHOOK_PATH||/^\/api\/orders(?:\/|$)/.test(path)))return missing();
 // Dedicated, independently gated private Save-the-Date lifecycle; no shared renderer or checkout changes.
 const saveDatePrivate=await handleSaveDatePrivate(request,env);if(saveDatePrivate)return saveDatePrivate;
 // Explicit local owner-evaluation lease only; never part of generic checkout/hosting.
 const printablePrivate=await handlePrintableLocalAccount(request,env);if(printablePrivate)return printablePrivate;
 if(path===payments.CASHFREE_WEBHOOK_PATH&&method==='POST'&&env.APP_ENV!=='production')return asJSON(await payments.receivePaymentWebhook(env,request));
 if(path==='/api/templates'&&read){
  // The isolated atomic create fixture is NOT an ordinary browser checkout
  // capability. Never advertise the unrelated legacy configured price,
  // recovery, or hosting quote in this mode, even without a trusted adapter.
  const atomicOnly=payments.localAtomicCheckoutMode(env);
  if(!atomicOnly)env=await commerce.checkoutEnvironment(env);
  const selected=env.PAYMENT_TEST_PROVIDER,cashfreeSelected=selected===undefined||selected==='cashfree_sandbox';
  const cfQuote=atomicOnly?null:payments.sandboxCheckoutQuote(env);
  const quote=atomicOnly?null:cashfreeSelected?cfQuote:selected==='razorpay'?payments.razorpayTestCheckoutQuote(env,paymentOptions):null;
  const legacyResume=!atomicOnly&&!!env.retiredPrice && !!payments.sandboxCheckoutQuote({...env,PAYMENT_PRICE_PAISA:env.retiredPrice});
  // Existing-order readback is separate from selecting a provider for a new order.
  const razorpayRecovery=!atomicOnly&&payments.razorpayTestRecoveryConfigured(env,paymentOptions);
  const recoverable=!!cfQuote||legacyResume||razorpayRecovery;
  const issues=quote||recoverable?checkoutStorageIssues(env):[];
  const sandboxPrice=quote&&!issues.length?{amountPaisa:quote.amountPaisa,currency:quote.currency}:null;
  const resumeOnly=(legacyResume||(!sandboxPrice&&recoverable))&&!issues.length;
  let shareEnabled=!!sharedPolicy(env);
  if(env.APP_ENV==='production'&&env.PRIVATE_SHARED_PREVIEW_PILOT_ENABLED==='true'){
   shareEnabled=false;
   if(resolveIdentity===getIdentity&&url.origin===env.APP_ORIGIN&&request.headers.has('Cookie'))try{
    shareEnabled=await privateSharedPreviewPilotIssuanceReady(env,await getIdentity(request,env));
   }catch{/* no capability from unavailable native identity */}
  }
  const offerField=await localCatalogueOfferField(request,env,readOffer,reviewOffer);
  return asJSON({...offerField,...(!atomicOnly&&commerce.enabled(env)?{testSubscriptionsEnabled:true}:{}),...(!atomicOnly&&validTeamTestPaymentContext(env,paymentOptions.teamTest)?{teamTestCheckoutOnly:true}:{}),templates:templateList(),invitationCreateIntentVersion:1,sectionTypes:SECTION_TYPES,...(woodlandStudyAvailable(url,env)?{privateWoodlandChapterStudy:true}:{}),sharedPreviewsEnabled:shareEnabled,
   ...(!atomicOnly&&commerce.enabled(env)&&env.saleEndsAt?{saleEndsAt:env.saleEndsAt}:{}),
   ...(atomicOnly||env.TEST_HOSTING_OFFER===undefined||(!quote&&(!cashfreeSelected||razorpayRecovery))?{}:{hostingOffer:hostingOffer(env,quote,paymentOptions.teamTest)}),checkoutEnabled:sandboxPrice!==null,sandboxPrice,...(resumeOnly?{resumeOnly:true}:{}),paymentCheckEnabled:recoverable&&!issues.includes('DB')});
 }
 const pricingResponse=await handleOperatorPricing(request,env,resolveIdentity);
 if(pricingResponse)return pricingResponse;
 const adminResponse=await handleSuperAdmin(request,env,resolveIdentity);
 if(adminResponse)return adminResponse;
 safeMutation(request,env);
 const g=path.match(new RegExp('^/share-preview/('+ID+')(?:/media/('+ID+'))?/?$'));
 if(g&&read&&!request.headers.has('Cookie'))return g[2]?missing():html(genericPreview,request);
 const identity=await resolveIdentity(request,env);
 if(g&&read){
  if(!identity)return g[2]?missing():html(genericPreview,request);
  const material=await readSharedPreviewMaterial(env,request,{grantId:g[1],assetId:g[2]??null,identity,refreshIdentity:()=>resolveIdentity(request,env),allowPilot:resolveIdentity===getIdentity&&url.origin===env.APP_ORIGIN});
  if(material.state==='missing')return missing();
  if(material.state==='unavailable')return asJSON({error:'preview_temporarily_unavailable'},503);
  if(material.kind==='media')return new Response(material.body,{headers:{...headers,'Content-Type':material.mime,'Content-Length':String(material.bytes),'Content-Disposition':'inline','Accept-Ranges':'none'}});
  return html(material.body,request);
 }
 if(!identity)return asJSON({error:'sign_in_required'},401);
 const owner=identity.id;
 const support=await handleCustomerSupport(request,env,identity,{readJson:json,asJSON});if(support)return support;
 const trialStatus=await handleStudioTrialStatus(request,env,identity,{asJSON});if(trialStatus)return trialStatus;
 if(commerce.enabled(env)){
  if(path==='/api/account/orders' && read){
   if(identity.emailVerified!==true)fail(403,'verification_required');
   return asJSON(await commerce.accountOrders(env.DB,owner,url.searchParams.get('page')??'0'));
  }
  if(path==='/api/subscription' && read && identity.emailVerified===true)
   return asJSON(await commerce.subscription(env.DB,owner));
  if(path==='/api/admin/commerce' || path==='/api/admin/commerce/dashboard'){
   if(!read && (method!=='POST'||path.endsWith('/dashboard')))return missing();
   const input=read?null:await json(request);
   await commerce.authorize(request,env,identity,read?'read':input.action);
   if(path.endsWith('/dashboard'))return commerce.dashboard();
   if(read && url.searchParams.has('view'))return asJSON(await commerce.records(env.DB,url.searchParams));
   return asJSON(read?await commerce.overview(env.DB):await commerce.apply(env.DB,owner,input));
  }
 }
 if(woodland){
  if(identity.emailVerified!==true)return missing();
  const row=await ownInvitation(env,woodland[1],owner);
  if(row.template_id!=='woodland-birthday')return missing();
  if(woodland[3])return handleWoodlandChapters(request,env.DRAFTS,row,woodland[3]==='chapters/settings');
  if(woodland[2]){
   const version=Number(woodland[2]);
   if(!isStudyVersion(version))return missing();
   const frozen=await renderFrozenWoodlandSnapshot(env.DRAFTS,row,version);
   return frozen===null?missing():html(frozen,request);
  }
  if(method==='POST'){
   const input=await json(request);
   if(Object.keys(input).length!==1||!isStudyVersion(input.version))fail(400,'woodland_study_version_required');
   const {created,receipt}=await savePrivateWoodlandSnapshot(env.DRAFTS,row,input.version);
   return Response.json(receipt,{status:created?201:200,headers});
  }
  return html(renderPrivateWoodlandSnapshot(privateWoodlandSnapshot(row)),request);
 }
 const p=path.match(new RegExp('^/preview/('+ID+')(?:/checkout/(shv_[a-f0-9]{32}))?/?$'));
 if(p&&read){
  const row=await ownInvitation(env,p[1],owner);
  // Local V8 has exactly one ordinary owner preview. Never send a formal
  // draft down legacy comparison, correction or checkout-snapshot paths.
  if(isFormalV8DraftReference(JSON.parse(row.draft))){
   if(p[2]||url.search)return missing();
   if(identity.emailVerified!==true)fail(403,'verification_required');
   const formalEnabled=formalNaaduLocalReleaseEnabled(env,request,row.created_at);
   if(!formalEnabled)fail(409,'formal_renderer_unavailable');
   const draft=checkedCurrentNaaduFormalDraft(row.draft,row.template_id,row.id);
   const plan=await prepareInvitationRender(draft,{projectId:row.id,mode:'private',
    formalEnabled,formalManifest:NAADU_FORMAL_V8_MANIFEST});
   return html(await plan.render({mediaUrl:a=>'/api/invitations/'+row.id+'/uploads/'+a,preview:true}),request);
  }
  let draft;
  if(p[2]){
   if(identity.emailVerified!==true)return missing();
   const order=await payments.readPaymentOrder(env,{orderId:p[2],ownerId:owner});
   if(order.invitationId!==row.id)return missing();
   const revision=await stmt(env,'SELECT snapshot FROM revisions WHERE invitation_id=? AND id=?',row.id,order.revisionId).first();
   if(!revision)return missing();
   draft=checkedRevisionDraft(revision.snapshot,row.template_id);
  }else draft={...normalized(JSON.parse(row.draft),row.template_id,true),_versions:await invitationPins(env,row)};
  const draftPreview={mediaUrl:a=>'/api/invitations/'+row.id+'/uploads/'+a,preview:true};
  // Checkout previews stay pinned to their order snapshot; sharing/publication never use comparison options.
  if(p[2])return html(renderInvitationHtml(draft,draftPreview),request);
  const query=new URL(request.url).searchParams;
  if(query.has('correction')){
   if(identity.emailVerified!==true||query.size!==1||!/^\d+$/.test(query.get('correction')??''))return missing();
   if(query.get('correction')!==String(row.draft_version))return html('<!doctype html><html lang="en"><title>Draft changed</title><p>The saved invitation changed. Return to the editor and review the current version before publishing.</p></html>',request,409);
   return html(renderInvitationHtml(draft,draftPreview),request);
  }
  if(identity.emailVerified!==true){
   if(query.has('compare'))return missing();
   return html(renderInvitationHtml(draft,draftPreview),request);
  }
  const layout=privateLayoutComparison({draft,id:row.id,version:row.draft_version,query});
  if(layout.unsupported)return missing();
  const comparisonDraft=layout.draft.templateId===row.template_id ? layout.draft : {...layout.draft,_versions:undefined};
  return html(renderInvitationHtml(comparisonDraft,{...draftPreview,ownerComparison:layout.notice}),request,layout.status??200);
 }
 if(path==='/api/invitations/claim-local'&&method==='POST')return claimLocalDraft(request,env,identity);
 if(path==='/api/invitations/create-intent'&&method==='POST')return createDashboardInvitation(request,env,identity);
 if(path==='/api/invitations'){
  if(read){
   const context=request.headers.get('x-invitation-context');
   if(context!==null&&context!==encodeURIComponent(owner))fail(409,'invitation_account_changed');
   const cards=request.headers.get('x-invitation-list-view')===INVITATION_CARDS_VIEW;
   if(cards&&context===null)fail(400,'invitation_context_required');
   if(cards&&identity.emailVerified!==true)fail(403,'verification_required');
   // Preserve the original unscoped DTO and recent-list contract for old clients.
   if(context===null){
    const list=await stmt(env,'SELECT * FROM invitations WHERE owner_id=? ORDER BY updated_at DESC LIMIT 100',owner).all();
    if(list?.success!==true||!Array.isArray(list.results))fail(503,'temporary_failure');
    return asJSON({invitations:list.results.map(invitationDTO)});
   }
   // Scoped clients can continue the existing recency order, even when multiple
   // rows share a save timestamp. A cursor never replaces the owner predicate.
   const cursors=url.searchParams.getAll('before'),before=cursors[0]??null;
   if(cursors.length>1)fail(400,'invalid_invitation_cursor');
   let limitClause='',args=[owner];
   if(before!==null){
    const cursor=before.match(new RegExp('^([0-9]{1,16}):('+ID+')$'));
    const timestamp=Number(cursor?.[1]);
    if(!cursor||!Number.isSafeInteger(timestamp)||timestamp<0)fail(400,'invalid_invitation_cursor');
    limitClause=' AND (updated_at<? OR (updated_at=? AND id<?))';
    args.push(timestamp,timestamp,cursor[2]);
   }
   const list=await stmt(env,'SELECT * FROM invitations WHERE owner_id=?'+limitClause+' ORDER BY updated_at DESC,id DESC LIMIT 101',...args).all();
   if(list?.success!==true||!Array.isArray(list.results))fail(503,'temporary_failure');
   const page=list.results.slice(0,100),last=page[page.length-1];
   const nextCursor=list.results.length>100?String(last.updated_at)+':'+last.id:null;
   return asJSON({ownerId:owner,invitations:page.map(cards?invitationListCard:invitationDTO),pageCursor:before,nextCursor,...(cards?{view:INVITATION_CARDS_VIEW}:{})});
  }
  if(method==='POST'){
   const {templateId}=await json(request);if(!Object.hasOwn(INVITATION_TEMPLATES,templateId))fail(400,'invalid_template');
   const id=uuid(), time=now();
   await stmt(env,'INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',id,owner,uuid(),templateId,JSON.stringify(createdDraft(env,emptyInvitation(templateId),time,identity,request,id)),time,time).run();
   return asJSON(invitationDTO(await ownInvitation(env,id,owner)),201);
  }
 }
 // Only the exact local TEST callback is admitted here; the existing same-origin
 // mutation guard and resolved identity already ran. The persisted payer/order
 // and provider signature are independently checked by the common writer.
 const rzVerify=path.match(/^\/api\/orders\/(shv_[a-f0-9]{32})\/verify-razorpay$/);
 if(rzVerify){
  if(method!=='POST'||url.search||!payments.razorpayTestRecoveryConfigured(env,paymentOptions))return missing();
  if(identity.emailVerified!==true)fail(403,'verification_required');
  const callback=await json(request);
  if(!callback||typeof callback!=='object'||Array.isArray(callback)||
   Object.keys(callback).sort().join(',')!=='razorpay_order_id,razorpay_payment_id,razorpay_signature'||
   typeof callback.razorpay_order_id!=='string'||!/^order_[A-Za-z0-9]{1,120}$/.test(callback.razorpay_order_id)||
   typeof callback.razorpay_payment_id!=='string'||!/^pay_[A-Za-z0-9]{1,120}$/.test(callback.razorpay_payment_id)||
   typeof callback.razorpay_signature!=='string'||!(/^[a-f0-9]{64}$/i).test(callback.razorpay_signature))fail(400,'invalid_payment_callback');
  const order=await payments.readPaymentOrder(env,{ownerId:owner,orderId:rzVerify[1]});
  if(order.paymentProvider!=='razorpay')fail(404,'PAYMENT_ORDER_NOT_FOUND');
  await requirePaymentRevision(env,order);
  return asJSON(await orderForStatus(env,await payments.verifyRazorpayCheckout(env,{orderId:rzVerify[1],ownerId:owner,callback},paymentOptions)));
 }
 const ord=path.match(/^\/api\/orders\/([a-zA-Z0-9_-]{8,100})\/?$/);
 if(ord&&read){
  const order=await payments.readPaymentOrder(env,{ownerId:owner,orderId:ord[1]});
  if(order.paymentProvider==='razorpay'&&identity.emailVerified!==true)fail(403,'verification_required');
  return asJSON(await orderForStatus(env,order));
 }
 if(ord&&method==='POST'&&env.APP_ENV!=='production')return asJSON(await orderForStatus(env,await reconcileOwnedPayment(env,owner,ord[1],paymentOptions,identity.emailVerified===true)));
 // A separately reviewed design copy creates one new unpaid private draft.
 // It never changes the original or uses the comparison as permission.
 const designCopyPath=path.match(new RegExp('^/api/invitations/('+ID+')/design-copy(?:/(paid-source))?$'));
 if(designCopyPath){
  const paidSource=designCopyPath[2]==='paid-source';
  if(!templateDraftCopyLocalEnabled(env,request)||!['GET','POST'].includes(method))return missing();
  if(paidSource&&(resolveIdentity!==getIdentity||env.INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL!=='local-v1'||env.TEAM_TEST_ONLY==='true'))return missing();
  if(request.headers.get('sec-fetch-site')==='cross-site'||(paidSource&&request.headers.has('origin')&&request.headers.get('origin')!==env.APP_ORIGIN))fail(403,'origin_not_allowed');
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  let sourceVersion,targetTemplateId,input;
  if(method==='GET'){
   const versions=url.searchParams.getAll('draftVersion'),targets=url.searchParams.getAll('targetTemplateId');
   if(url.searchParams.size!==2||versions.length!==1||targets.length!==1||
      !/^[1-9][0-9]{0,15}$/.test(versions[0]))fail(400,'invalid_design_copy_request');
   sourceVersion=Number(versions[0]);targetTemplateId=targets[0];
   if(paidSource&&request.headers.get('x-invitation-context')!==encodeURIComponent(owner))fail(409,'invitation_account_changed');
  }else{
   if(url.search)fail(400,'invalid_design_copy_request');
   input=await json(request);
   if(Object.keys(input).sort().join(',')!=='copyIntentId,draftVersion,expectedOwnerId,planRef,reviewed,targetTemplateId'||
      typeof input.copyIntentId!=='string'||!createIntentPattern.test(input.copyIntentId)||
      typeof input.expectedOwnerId!=='string'||typeof input.planRef!=='string'||
      !/^[a-f0-9]{64}$/.test(input.planRef)||input.reviewed!==true)fail(400,'invalid_design_copy_request');
   if(input.expectedOwnerId!==owner)fail(409,'create_account_changed');
   sourceVersion=input.draftVersion;targetTemplateId=input.targetTemplateId;
  }
  if(!Number.isSafeInteger(sourceVersion)||sourceVersion<1||targetTemplateId!=='classic-ivory')fail(400,'invalid_design_copy_request');
  const sessionId=await designCopyVerifiedSession(request,env,owner);
  const scope={request,ownerId:owner,sessionId,sourceId:designCopyPath[1],sourceVersion,targetTemplateId};
  if(method==='GET')return asJSON(await (paidSource?readLocalPaidTemplateDraftCopyPlan:readTemplateDraftCopyPlan)(env,scope));
  const receipt=await (paidSource?copyLocalPaidTemplateDraft:copyTemplateDraft)(env,{...scope,planRef:input.planRef,copyIntentId:input.copyIntentId,reviewed:input.reviewed});
  return asJSON(receipt,receipt.replayed?200:201);
 }
 // Local-only unpaid same-draft design review, separate from creating a copy.
 const designSwitchPath=path.match(new RegExp('^/api/invitations/('+ID+')/design-switch(?:/(preview|restore))?$'));
 if(designSwitchPath){
  if(!templateDraftSwitchLocalEnabled(env,request)||resolveIdentity!==getIdentity||!['GET','POST'].includes(method))return missing();
  if(request.headers.get('sec-fetch-site')==='cross-site'||
     (request.headers.has('origin')&&request.headers.get('origin')!==env.APP_ORIGIN))fail(403,'origin_not_allowed');
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  const part=designSwitchPath[2]??'switch',restoring=part==='restore',preview=part==='preview';
  if(preview&&method!=='GET')return missing();
  let draftVersion,input;
  if(method==='GET'){
   const expected=preview?'draftVersion,planRef,side,targetTemplateId':restoring?'draftVersion,switchIntentId':'draftVersion,targetTemplateId';
   if([...url.searchParams.keys()].sort().join(',')!==expected)fail(400,'invalid_design_switch_request');
   const raw=url.searchParams.get('draftVersion');
   if(!/^[1-9][0-9]{0,15}$/.test(raw??''))fail(400,'invalid_design_switch_request');
   draftVersion=Number(raw);
   input=Object.fromEntries(url.searchParams);
   if(!preview&&request.headers.get('x-invitation-context')!==encodeURIComponent(owner))fail(409,'invitation_account_changed');
  }else{
   if(url.search)fail(400,'invalid_design_switch_request');
   input=await json(request);
   const expected=restoring?'draftVersion,expectedOwnerId,intentId,planRef,reviewed,switchIntentId':'draftVersion,expectedOwnerId,intentId,planRef,reviewed,targetTemplateId';
   if(Object.keys(input).sort().join(',')!==expected||typeof input.expectedOwnerId!=='string'||
      typeof input.intentId!=='string'||!createIntentPattern.test(input.intentId)||
      typeof input.planRef!=='string'||!(/^[a-f0-9]{64}$/).test(input.planRef)||input.reviewed!==true)fail(400,'invalid_design_switch_request');
   if(input.expectedOwnerId!==owner)fail(409,'invitation_account_changed');
   draftVersion=input.draftVersion;
  }
  if(!Number.isSafeInteger(draftVersion)||draftVersion<1||draftVersion>=Number.MAX_SAFE_INTEGER||
     (restoring?(typeof input.switchIntentId!=='string'||!createIntentPattern.test(input.switchIntentId)):input.targetTemplateId!=='classic-ivory'))fail(400,'invalid_design_switch_request');
  const sessionId=await designCopyVerifiedSession(request,env,owner);
  const scope={request,ownerId:owner,sessionId,invitationId:designSwitchPath[1],draftVersion};
  if(preview){
   const markup=await readLocalTemplateDraftSwitchPreview(env,{...scope,targetTemplateId:input.targetTemplateId,planRef:input.planRef,side:input.side});
   return new Response(markup,{headers:{...headers,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox"}});
  }
  if(method==='GET')return asJSON(restoring?
    await readLocalTemplateDraftRestorePlan(env,{...scope,switchIntentId:input.switchIntentId}):
    await readLocalTemplateDraftSwitchPlan(env,{...scope,targetTemplateId:input.targetTemplateId}));
  const args={...scope,planRef:input.planRef,intentId:input.intentId,reviewed:input.reviewed};
  const receipt=restoring?await restoreLocalTemplateDraftSwitch(env,{...args,switchIntentId:input.switchIntentId}):
    await applyLocalTemplateDraftSwitch(env,{...args,targetTemplateId:input.targetTemplateId});
  return asJSON(receipt,receipt.replayed?200:201);
 }
 const calendarReviewPath=path.match(new RegExp('^/api/invitations/('+ID+')/ceremony-calendar(?:/(review|confirm))?$'));
 if(calendarReviewPath){
  const part=calendarReviewPath[2]??'plan';
  if(!localCalendarReviewEntry(request,env)||resolveIdentity!==getIdentity||
     (part==='plan'?method!=='GET':method!=='POST'))return missing();
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  if(request.headers.get('x-invitation-context')!==encodeURIComponent(owner))fail(409,'invitation_account_changed');
  const module=await import('./local-customer-calendar-review.mjs');
  if(part==='plan'){
   const versions=url.searchParams.getAll('draftVersion');
   if(url.searchParams.size!==1||versions.length!==1||!(/^[1-9][0-9]{0,15}$/).test(versions[0]))fail(400,'invalid_calendar_review');
   const draftVersion=Number(versions[0]);
   if(!Number.isSafeInteger(draftVersion))fail(400,'invalid_calendar_review');
   return asJSON(await module.readLocalFrozenCeremonyCalendarReviewPlan(request,env,ctx,{invitationId:calendarReviewPath[1],draftVersion}));
  }
  if(url.search)fail(400,'invalid_calendar_review');
  const input=await json(request);
  if(input.expectedOwnerId!==owner||input.command?.invitationId!==calendarReviewPath[1])fail(409,'invitation_account_changed');
  return asJSON(await (part==='review'?module.previewLocalFrozenCeremonyCalendarReview:module.confirmLocalFrozenCeremonyCalendarReview)(request,env,ctx,input));
 }
 // Explicit local read-only synthetic alias receipt, never a guest URL.
 const customerAliasPath=path.match(new RegExp('^/api/invitations/('+ID+')/alias-readback$'));
 if(customerAliasPath){
  if(resolveIdentity!==getIdentity||env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEAM_TEST_ONLY==='true'||
     env.TEST_CUSTOMER_ALIAS_READBACK_LOCAL!=='local-v1'||env.TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1!=='enabled')return missing();
  const module=await import('./customer-alias-readback.mjs');
  if(!module.customerAliasReadbackLocalEnabled(env,request))return missing();
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  if(request.headers.get('x-invitation-context')!==encodeURIComponent(owner))fail(409,'invitation_account_changed');
  return asJSON(await module.readLocalCustomerAliasStatus(request,env,ctx,customerAliasPath[1]));
 }
 // Independent optional private manual planning; no browser-supplied
 // policy, guest data, spending, formal release or invitation mutation.
 const planningPath=path.match(new RegExp('^/api/invitations/('+ID+')/planning/(tasks|seating|accommodation|budgets)$'));
 if(planningPath){
  if(!customerPlanningLocalEnabled(env,request)||typeof planningOptions.readPolicy!=='function'||!['GET','POST'].includes(method)||url.search)return missing();
  if(request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_not_allowed');
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  const planningRow=await ownInvitation(env,planningPath[1],owner);
  if(isFormalV8DraftReference(JSON.parse(planningRow.draft)))return missing();
  let input;
  if(method==='POST'){
   input=await json(request);
   const expected=input.action==='select'?'action,configRef,expectedOwnerId,selected,version':input.action==='save'?'action,configRef,expectedOwnerId,items,version':null;
   if(!expected||Object.keys(input).sort().join(',')!==expected||typeof input.expectedOwnerId!=='string'||
      !Number.isSafeInteger(input.version)||input.version<0||typeof input.configRef!=='string'||! /^[a-f0-9]{64}$/.test(input.configRef))fail(400,'invalid_planning_request');
   if(input.expectedOwnerId!==owner)fail(409,'planning_account_changed');
   if(input.action==='select'?typeof input.selected!=='boolean':!Array.isArray(input.items))fail(400,'invalid_planning_request');
  }
  const sessionId=await designCopyVerifiedSession(request,env,owner);
  const scope={request,ownerId:owner,sessionId,invitationId:planningRow.id,module:planningPath[2],readPolicy:planningOptions.readPolicy};
  if(method==='GET')return asJSON(await readCustomerPlanning(env,scope));
  return asJSON(await writeCustomerPlanning(env,{...scope,action:input.action,version:input.version,configRef:input.configRef,
   ...(input.action==='select'?{selected:input.selected}:{items:input.items})}));
 }
 // Stable private named registration identities; never infer from a title,
 // ceremony, date or guest record. The browser sees a name, not a raw key.
 const namedRegistrationPath=path.match(new RegExp('^/api/invitations/('+ID+')/registration-drafts(?:/(receipt|('+ID+')/name))?$'));
 if(namedRegistrationPath){
  if(!eventRegistrationDraftLocalEnabled(env,request)||typeof registrationOptions.readPolicy!=='function'||!['GET','POST'].includes(method))return missing();
  if(request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_not_allowed');
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  const row=await ownInvitation(env,namedRegistrationPath[1],owner);
  if(isFormalV8DraftReference(JSON.parse(row.draft)))return missing();
  const sessionId=await designCopyVerifiedSession(request,env,owner);
  const scope={request,ownerId:owner,sessionId,invitationId:row.id,readPolicy:registrationOptions.readPolicy};
  if(namedRegistrationPath[2]==='receipt'){
   const intents=url.searchParams.getAll('createIntentId');
   if(method!=='GET'||url.searchParams.size!==1||intents.length!==1||!createIntentPattern.test(intents[0]))return missing();
   return asJSON(await readNamedRegistrationReceipt(env,{...scope,createIntentId:intents[0]}));
  }
  if(url.search)return missing();
  if(method==='GET'&&!namedRegistrationPath[3])return asJSON(await listNamedRegistrations(env,scope));
  if(method!=='POST')return missing();
  const input=await json(request),rename=!!namedRegistrationPath[3];
  if(Object.keys(input).sort().join(',')!==(rename?'configRef,expectedNameVersion,expectedOwnerId,name':'configRef,createIntentId,expectedOwnerId,name')||
     typeof input.name!=='string'||typeof input.expectedOwnerId!=='string'||typeof input.configRef!=='string'||! /^[a-f0-9]{64}$/.test(input.configRef))fail(400,'invalid_registration_name_request');
  if(input.expectedOwnerId!==owner)fail(409,'registration_draft_account_changed');
  if(rename){
   if(!Number.isSafeInteger(input.expectedNameVersion)||input.expectedNameVersion<1)fail(400,'invalid_registration_name_request');
   return asJSON(await renameNamedRegistration(env,{...scope,registrationId:namedRegistrationPath[3],name:input.name,configRef:input.configRef,expectedNameVersion:input.expectedNameVersion}));
  }
  if(typeof input.createIntentId!=='string'||!createIntentPattern.test(input.createIntentId))fail(400,'invalid_registration_name_request');
  try{
   const receipt=await createNamedRegistration(env,{...scope,name:input.name,configRef:input.configRef,createIntentId:input.createIntentId});
   return asJSON(receipt,receipt.replayed?200:201);
  }catch(error){
   // Only a definite non-writing create invocation under current verified
   // scope can supply this narrow receipt; all ambiguous errors stay generic.
   if(error?.noWrite===true&&error.createIntentId===input.createIntentId&&
      (error.status===400&&error.code==='invalid_registration_name'||error.status===409&&['registration_draft_configuration_changed','registration_name_duplicate','registration_name_capacity_unavailable'].includes(error.code)))
    return asJSON({error:error.code,noWrite:true,createIntentId:input.createIntentId},error.status);
   throw error;
  }
 }
 // Private organizer draft authoring only. No available offer, guest
 // registration, checkout, payment, admission or seller authority.
 const registrationPath=path.match(new RegExp('^/api/invitations/('+ID+')/registration-draft/('+ID+')$'));
 if(registrationPath){
  if(!eventRegistrationDraftLocalEnabled(env,request)||typeof registrationOptions.readPolicy!=='function'||!['GET','POST'].includes(method)||url.search)return missing();
  if(request.headers.get('sec-fetch-site')==='cross-site')fail(403,'origin_not_allowed');
  if(identity.emailVerified!==true)fail(403,'verified_email_required');
  const registrationRow=await ownInvitation(env,registrationPath[1],owner);
  if(isFormalV8DraftReference(JSON.parse(registrationRow.draft)))return missing();
  let input;
  if(method==='POST'){
   input=await json(request);
   const expected=Object.hasOwn(input,'deadlineZone')?'capacity,configRef,deadlineZone,expectedOwnerId,expectedVersion,registrationDeadlineMs,ticketMinor':'capacity,configRef,expectedOwnerId,expectedVersion,registrationDeadlineMs,ticketMinor';
   if(Object.keys(input).sort().join(',')!==expected||
      typeof input.expectedOwnerId!=='string'||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||
      typeof input.configRef!=='string'||! /^[a-f0-9]{64}$/.test(input.configRef)||
      !Number.isSafeInteger(input.ticketMinor)||!Number.isSafeInteger(input.capacity)||!Number.isSafeInteger(input.registrationDeadlineMs))fail(400,'invalid_registration_draft_request');
   if(input.expectedOwnerId!==owner)fail(409,'registration_draft_account_changed');
  }
  const sessionId=await designCopyVerifiedSession(request,env,owner);
  const scope={request,ownerId:owner,sessionId,invitationId:registrationRow.id,eventKey:registrationPath[2],readPolicy:registrationOptions.readPolicy,namedRegistration:true};
  if(method==='GET')return asJSON(await readEventRegistrationDraft(env,scope));
  return asJSON(await saveEventRegistrationDraft(env,{...scope,configRef:input.configRef,expectedVersion:input.expectedVersion,ticketMinor:input.ticketMinor,capacity:input.capacity,registrationDeadlineMs:input.registrationDeadlineMs,...(Object.hasOwn(input,'deadlineZone')?{deadlineZone:input.deadlineZone}:{})}));
 }
 // Explicit exact current formal review is a private owner action, not an
 // approval grant, guest preview, purchase, publication or frozen receipt.
 const formalReviewPath=path.match(new RegExp('^/api/invitations/('+ID+')/formal-review$'));
 if(formalReviewPath){
  if(method!=='GET'&&method!=='POST')return missing();
  if(identity.emailVerified!==true)fail(403,'verification_required');
  const reviewRow=await ownInvitation(env,formalReviewPath[1],owner);
  if(!formalNaaduLocalReleaseEnabled(env,request,reviewRow.created_at)||
     !isFormalV8DraftReference(JSON.parse(reviewRow.draft)))return missing();
  try{checkedCurrentNaaduFormalDraft(reviewRow.draft,reviewRow.template_id,reviewRow.id);}
  catch{return missing();}
  let draftVersion;
  if(method==='GET'){
   const values=url.searchParams.getAll('draftVersion');
   if(url.searchParams.size!==1||values.length!==1||!/^([1-9][0-9]{0,15})$/.test(values[0]))fail(400,'draft_version_required');
   draftVersion=Number(values[0]);
  }else{
   if(url.search)fail(400,'invalid_formal_review_request');
   const input=await json(request);
   if(Object.keys(input).sort().join(',')!=='draftVersion')fail(400,'invalid_formal_review_request');
   draftVersion=input.draftVersion;
  }
  if(!Number.isSafeInteger(draftVersion)||draftVersion<1)fail(400,'draft_version_required');
  if(draftVersion!==reviewRow.draft_version)fail(409,'version_conflict');
  const input={actorId:owner,invitationId:reviewRow.id,expectedDraftVersion:draftVersion};
  const trusted={localReviewEnabled:true};
  const result=method==='POST'?await recordNaaduFormalReview(env,input,trusted):await prepareReviewedNaaduFormalSnapshot(env,input,trusted);
  // A concurrent save can stale ANY result, including needs-review,
  // not-required or an otherwise valid historical receipt. Confirm only
  // the exact still-current owned version and original canonical bytes.
  const current=await ownInvitation(env,reviewRow.id,owner);
  if(current.draft_version!==draftVersion||current.draft!==reviewRow.draft)fail(409,'version_conflict');
  if(result.state==='review-unavailable')fail(503,'formal_review_unavailable');
  if(method==='POST'&&result.state==='review-recorded')
   return asJSON({state:result.state,draftVersion,receiptId:result.receiptId,replayed:result.replayed});
  if(['not-required','needs-edit'].includes(result.state)||(method==='GET'&&['reviewed','needs-review'].includes(result.state)))
   return asJSON({state:result.state,draftVersion});
  fail(503,'formal_review_unavailable');
 }
 const m=path.match(new RegExp('^/api/invitations/('+ID+')(?:/(uploads|previews|orders|publish|unpublish|publication|qr)(?:/('+ID+'))?)?/?$'));
 if(!m)return missing();
 const row=await ownInvitation(env,m[1],owner), action=m[2], child=m[3];
 // Local formal editing/review is not a release to share, charge or publish.
 // Preserve visibility-reducing unpublish/revoke and all legacy paths.
 if(method==='POST'&&['previews','orders','publish','publication'].includes(action)&&
    isFormalV8DraftReference(JSON.parse(row.draft)))fail(409,'formal_external_action_unavailable');
 if(!action&&read){
  const dto=invitationDTO(row);
  if(isFormalV8DraftReference(dto.draft)){
   dto.draft=checkedCurrentNaaduFormalDraft(row.draft,row.template_id,row.id);
   if(identity.emailVerified===true&&formalNaaduLocalReleaseEnabled(env,request,row.created_at))
    return asJSON({...dto,formalManifest:NAADU_FORMAL_V8_MANIFEST});
  }
  // Existing owner-context header is only a modern descriptive opt-in here;
  // it grants no access and does not alter the ordinary detail response.
  if(method==='GET'&&row.template_id==='naadu'&&identity.emailVerified===true&&
     request.headers.get('x-invitation-context')===encodeURIComponent(owner)&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&!isFormalV8DraftReference(dto.draft)){
   try{
    const capability=ordinaryNaaduV1Capability(row.template_id,await invitationPins(env,row));
    if(capability)dto.ordinaryCapability=capability;
   }catch{/* Optional descriptor unavailable; preserve the existing detail. */}
  }
  // Optional capability only on the verified owner's ordinary detail GET.
  // The storage helper checks actual current eligibility; missing/held
  // capability never changes the existing detail response.
  if(method==='GET'&&row.template_id==='naadu'&&identity.emailVerified===true&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&templateDraftCopyLocalEnabled(env,request)&&!isFormalV8DraftReference(dto.draft)){
   try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const plan=await readTemplateDraftCopyPlan(env,{request,ownerId:owner,sessionId,sourceId:row.id,sourceVersion:row.draft_version,targetTemplateId:'classic-ivory'});
    if(plan.sourceId===row.id&&plan.sourceVersion===row.draft_version&&plan.targetTemplateId==='classic-ivory')
     dto.designCopy={targetTemplateId:'classic-ivory',sourceVersion:row.draft_version};
   }catch{/* Optional capability is unavailable; ordinary owned detail remains unchanged. */}
  }
  // Explicit local paid-source mode is a separate reviewed unpaid copy.
  // The old two-field unpaid marker and endpoint remain unchanged. A current
  // client must understand sourceKind and choose the paid-source path.
  if(!dto.designCopy&&method==='GET'&&row.template_id==='naadu'&&resolveIdentity===getIdentity&&identity.emailVerified===true&&
     request.headers.get('x-invitation-context')===encodeURIComponent(owner)&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&(!request.headers.has('origin')||request.headers.get('origin')===env.APP_ORIGIN)&&
     templateDraftCopyLocalEnabled(env,request)&&env.INVITATION_DESIGN_COPY_PAID_SOURCE_LOCAL==='local-v1'&&env.TEAM_TEST_ONLY!=='true'&&
     !isFormalV8DraftReference(dto.draft)){
   try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const plan=await readLocalPaidTemplateDraftCopyPlan(env,{request,ownerId:owner,sessionId,sourceId:row.id,sourceVersion:row.draft_version,targetTemplateId:'classic-ivory'});
    if(plan.sourceKind==='paid-current-saved-draft'&&plan.sourceId===row.id&&plan.sourceVersion===row.draft_version&&plan.targetTemplateId==='classic-ivory')
     dto.designCopy={targetTemplateId:'classic-ivory',sourceVersion:row.draft_version,sourceKind:'paid-current-saved-draft'};
   }catch{/* No currently confirmed paid-source capability; owned detail unchanged. */}
  }
  // Local-only current same-site switch or untouched-target recovery marker.
  if(method==='GET'&&resolveIdentity===getIdentity&&identity.emailVerified===true&&
     request.headers.get('x-invitation-context')===encodeURIComponent(owner)&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&
     (!request.headers.has('origin')||request.headers.get('origin')===env.APP_ORIGIN)&&
     templateDraftSwitchLocalEnabled(env,request)&&!isFormalV8DraftReference(dto.draft)){
   try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const scope={request,ownerId:owner,sessionId,invitationId:row.id,draftVersion:row.draft_version};
    const plan=row.template_id==='naadu'?await readLocalTemplateDraftSwitchPlan(env,{...scope,targetTemplateId:'classic-ivory'}):
      row.template_id==='classic-ivory'?await readLocalTemplateDraftRestoreCapability(env,scope):null;
    if(plan&&plan.invitationId===row.id&&plan.sourceVersion===row.draft_version&&plan.sourceTemplateId===row.template_id)
     dto.designSwitch={contract:'local-template-draft-switch/v1',sourceVersion:plan.sourceVersion,
      sourceTemplateId:plan.sourceTemplateId,targetTemplateId:plan.targetTemplateId,
      ...(plan.switchIntentId?{switchIntentId:plan.switchIntentId}:{})};
   }catch{/* no currently confirmed capability; ordinary owned detail unchanged */}
  }
  if(method==='GET'&&resolveIdentity===getIdentity&&identity.emailVerified===true&&row.template_id==='naadu'&&
     request.headers.get('x-invitation-context')===encodeURIComponent(owner)&&localCalendarReviewEntry(request,env)&&!isFormalV8DraftReference(dto.draft)){
   try{
    const module=await import('./local-customer-calendar-review.mjs');
    const result=await module.readLocalFrozenCeremonyCalendarReviewPlan(request,env,ctx,{invitationId:row.id,draftVersion:row.draft_version});
    const p=result?.plan;
    if(['reviewable','recorded'].includes(result?.state)&&p?.contract==='local-frozen-ceremony-calendar-review/v1'&&
       p.invitationId===row.id&&p.draftVersion===row.draft_version&&p.ceremonies.some(f=>f.enabled&&f.title)){
     dto.calendarReview={contract:p.contract,invitationId:p.invitationId,revisionId:p.revisionId,draftVersion:p.draftVersion,snapshotDigest:p.snapshotDigest};
    }
   }catch{/* No currently available exact local calendar review capability. */}
  }
  // Actual configured modules for this verified own invitation only; no
  // items, provider data or implicit opt-in. Old/default-off detail unchanged.
  if(method==='GET'&&identity.emailVerified===true&&!isFormalV8DraftReference(dto.draft)&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&customerPlanningLocalEnabled(env,request)&&typeof planningOptions.readPolicy==='function'){
   try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const capabilities=await readCustomerPlanningCapabilities(env,{request,ownerId:owner,sessionId,invitationId:row.id,readPolicy:planningOptions.readPolicy});
    if(CUSTOMER_PLANNING_MODULES.some(module=>capabilities.modules[module]?.available===true))dto.planning=capabilities;
   }catch{/* Optional capability unavailable; existing owned detail is unchanged. */}
  }
  // No event key or stored draft data in this optional capability.
  if(method==='GET'&&identity.emailVerified===true&&!isFormalV8DraftReference(dto.draft)&&
     request.headers.get('sec-fetch-site')!=='cross-site'&&eventRegistrationDraftLocalEnabled(env,request)&&typeof registrationOptions.readPolicy==='function'){
   try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const capability=await readNamedRegistrationCapabilities(env,{request,ownerId:owner,sessionId,invitationId:row.id,readPolicy:registrationOptions.readPolicy});
    if(capability.available===true&&capability.registrationEnabled===false)dto.registrationDraft=capability;
   }catch{/* The existing owned detail and other capabilities are unchanged. */}
  }
  if(method==='GET'&&identity.emailVerified===true&&!isFormalV8DraftReference(dto.draft)&&
     request.headers.get('sec-fetch-site')!=='cross-site'){
   const policy=boundCustomerSettings(env)?.appOptions.suggestionStatusPolicy;
   if(policy)try{
    const sessionId=await designCopyVerifiedSession(request,env,owner);
    const status=await readSuggestionStatus(env,request,{ownerId:owner,invitationId:row.id,
      draftVersion:row.draft_version,sessionId},policy);
    if(status)dto.suggestionStatus=status;
   }catch{/* Optional status must never break ordinary manual editing. */}
  }
  return asJSON(dto);
 }
 if(!action&&method==='PUT'){
  const input=await json(request);
  if(!Number.isSafeInteger(input.version)||input.version<1)fail(400,'draft_version_required');
  let draft;
  if(isFormalV8DraftReference(JSON.parse(row.draft))){
   if(identity.emailVerified!==true||!formalNaaduLocalReleaseEnabled(env,request,row.created_at))fail(409,'formal_editor_unavailable');
   const previous=checkedCurrentNaaduFormalDraft(row.draft,row.template_id,row.id);
   if(input.version!==row.draft_version)return asJSON({error:'version_conflict',...invitationDTO(row)},409);
   // Only the exact server-stored V8 pin selects this transition. A supplied
   // pin must match the stored one and no supplied review proof is accepted.
   try{draft=validateNaaduFormalV8Transition(previous,input.draft,{projectId:row.id});}
   catch{fail(400,'invalid_invitation_content');}
  }else{
   draft=normalized(input.draft,row.template_id);
   const pins=retainedDraftPins(row);if(pins)draft._versions=pins; // browser-supplied pins never select a renderer
   // Never acknowledge an unsupported top-level Naadu edit as saved.
   // Renderer pins are server-owned and remain ignored on input.
   if(ordinaryNaaduV1Capability(row.template_id,pins??currentTemplatePins(row.template_id))&&
      Object.keys(input.draft).some(key=>key!=='_versions'&&!Object.hasOwn(draft,key)))
    fail(400,'invalid_invitation_content');
   // Match the ordinary Naadu V1 creation/editor timing rule on new saves.
   // Retain an inherited time-only value unchanged so legacy drafts stay
   // editable; a newly introduced/changed time needs a date. Do not alter
   // historical renderer pins, reads, or stale-version conflict behavior.
   if(draft.eventTime&&!draft.eventDate&&
      ordinaryNaaduV1Capability(row.template_id,pins??currentTemplatePins(row.template_id))){
    if(input.version!==row.draft_version)
     return asJSON({error:'version_conflict',...invitationDTO(await ownInvitation(env,row.id,owner))},409);
    const prior=JSON.parse(row.draft);
    if(prior.eventDate||prior.eventTime!==draft.eventTime)fail(400,'invalid_invitation_content');
   }
  }
  await assertOwnedMedia(env,row.id,draft);
  // Acknowledge this write's row atomically, not a later save from another owner session.
  const saved=await stmt(env,`UPDATE invitations SET draft=?,draft_version=draft_version+1,updated_at=?
   WHERE id=? AND owner_id=? AND draft_version=?
   RETURNING id,template_id,draft_version,draft,updated_at`,JSON.stringify(draft),now(),row.id,owner,input.version).first();
  if(saved)return asJSON(invitationDTO(saved));
  const current=invitationDTO(await ownInvitation(env,row.id,owner));
  return asJSON({error:'version_conflict',...current},409);
 }
 if(action==='uploads'&&!child&&(method==='POST'||(method==='GET'&&request.headers.has('X-Upload-Attempt')))){
  // Only the native session reader may establish production upload authority.
  // The existing same-origin and ownInvitation checks already ran. Deny
  // uniformly before reading the image body or touching storage.
  if((env.APP_ENV==='production'&&resolveIdentity!==getIdentity)||!privateDraftUploadAllowed(env,identity))fail(503,'upload_policy_not_configured');
  const attempt=await uploadAttempt(request,row);
  if(attempt&&identity.emailVerified!==true)fail(403,'verification_required');
  if(method==='GET'){
   const receipt=await uploadReceipt(env,row,attempt);
   return receipt?asJSON(receipt):missing();
  }
  return asJSON(await storeMedia(env,request,row,attempt),201);
 }
 if(action==='uploads'&&read&&child)return readMedia(env,request,row.id,child);
 if(action==='previews'&&read&&!child){
  const x=await stmt(env,'SELECT id,request_key,recipients,issued_at,expires_at,revoked_at FROM preview_grants WHERE invitation_id=? AND owner_id=? ORDER BY issued_at DESC',row.id,owner).all();
  if(x?.success!==true||!Array.isArray(x.results))fail(503,'preview_temporarily_unavailable');
  return asJSON({previews:x.results.map(previewDTO)});
 }
 if(action==='previews'&&method==='POST'&&!child){
  if(env.APP_ENV==='production'&&env.PRIVATE_SHARED_PREVIEW_PILOT_ENABLED==='true'){
   if(resolveIdentity!==getIdentity||url.origin!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')return missing();
   if(!await privateSharedPreviewPilotIssuanceReady(env,identity))fail(503,'preview_policy_pending');
   const input=await json(request);
   if(!Object.keys(input).every(k=>['idempotencyKey','memberEmails'].includes(k)))fail(400,'invalid_preview_request');
   token(input.idempotencyKey);
   const sessionId=await designCopyVerifiedSession(request,env,owner);
   const grant=await issuePrivateSharedPreviewPilot(env,row,identity,input,{sessionId,freeze,now,uuid,
    render:(snapshot,id)=>renderInvitationHtml(snapshot,{mediaUrl:a=>'/share-preview/'+id+'/media/'+a,preview:true})});
   return asJSON(previewDTO(grant),201);
  }
  const policy=sharedPolicy(env);if(!policy)fail(503,'preview_policy_pending');
  return asJSON(await issue(env,row,identity,await json(request),policy),201);
 }
 if(action==='previews'&&method==='DELETE'&&child){
  const res=await stmt(env,'UPDATE preview_grants SET revoked_at=coalesce(revoked_at,?) WHERE id=? AND invitation_id=? AND owner_id=?',now(),child,row.id,owner).run();
  return res.meta.changes===1?asJSON({revoked:true}):missing();
 }
 if(action==='orders'&&!child&&read){
  const order=await payments.readInvitationCheckout(env,{ownerId:owner,invitationId:row.id});
  if(order?.paymentProvider==='razorpay'&&identity.emailVerified!==true)fail(403,'verification_required');
  return asJSON({order:await orderForStatus(env,order)});
 }
 if(action==='orders'&&!child&&method==='POST'){
  if(env.APP_ENV==='production')fail(503,'live_checkout_not_approved');
  const input=await json(request);
  if(payments.localAtomicCheckoutMode(env)&&(!input||typeof input!=='object'||Array.isArray(input)))fail(400,'invalid_checkout_request');
  const {customerPhone,resumeOrderId,hostingOfferKey}=input;
  const validTestBody=input&&typeof input==='object'&&!Array.isArray(input)&&
   Object.keys(input).every(k=>['customerPhone','resumeOrderId','hostingOfferKey'].includes(k));
  if(payments.localAtomicCheckoutMode(env)){
   if(resolveIdentity!==getIdentity||identity.emailVerified!==true)fail(403,'verification_required');
   if(commerce.enabled(env)||!payments.localAtomicCheckoutEnabled(env,paymentOptions))
    fail(503,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
   // Explicit deliberate resume of a known already-active synthetic order.
   // No legacy resume/reconciliation or new revision/quote/order allocation.
   if(validTestBody&&Object.keys(input).length===1&&Object.hasOwn(input,'resumeOrderId')){
    if(!payments.localAtomicActiveResumeEnabled(env,paymentOptions))fail(503,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
    const known=await payments.readPaymentOrder(env,{orderId:resumeOrderId,ownerId:owner});
    if(known.invitationId!==row.id)fail(404,'PAYMENT_ORDER_NOT_FOUND');
    return asJSON({...await payments.resumeLocalAtomicCheckout(env,{orderId:resumeOrderId,ownerId:owner,
      invitationId:row.id,revisionId:known.revisionId,draftVersion:row.draft_version},paymentOptions),paymentMode:'sandbox'});
   }
   // Fixture-selected quote/operation comes solely from the trusted server
   // composition, never from request JSON or a client-selected price/version.
   if(!validTestBody||Object.keys(input).length!==1||!Object.hasOwn(input,'customerPhone'))
    fail(400,'invalid_checkout_request');
   payments.assertSandboxCheckoutConfigured(env);
   const issues=checkoutStorageIssues(env);
   if(issues.length)blockUnconfiguredCheckout(issues);
   const revision=await freeze(env,row,{checkout:true});
   return asJSON({...await payments.createPaymentOrder(env,{invitationId:row.id,ownerId:owner,revisionId:revision.id,draftVersion:row.draft_version,customerPhone},paymentOptions),paymentMode:'sandbox'});
  }
  if(resumeOrderId!==undefined){
   const order=await payments.readPaymentOrder(env,{orderId:resumeOrderId,ownerId:owner});
   if(order.invitationId!==row.id)fail(404,'PAYMENT_ORDER_NOT_FOUND');
   if(canHandOffPaymentSession(order))await requirePaymentRevision(env,order);
   if(order.paymentProvider==='razorpay'){
    if(identity.emailVerified!==true)fail(403,'verification_required');
    if(!validTestBody)fail(400,'invalid_checkout_request');
    if(!canHandOffPaymentSession(order))return asJSON(order);
    if(!payments.razorpayTestRecoveryConfigured(env,paymentOptions))fail(503,'RAZORPAY_TEST_UNAVAILABLE');
    const issues=await recordedCheckoutIssues(env,order);
    if(issues.length)blockUnconfiguredCheckout(issues);
    return asJSON(await payments.resumePaymentOrder(env,{ownerId:owner,invitationId:row.id,orderId:resumeOrderId,customerPhone},paymentOptions));
   }
   if(!canHandOffPaymentSession(order)){
    return asJSON({...order,paymentSessionId:null,paymentMode:'sandbox'});
   }
   const issues=await recordedCheckoutIssues(env,order);
   if(issues.length)blockUnconfiguredCheckout(issues);
   if(commerce.enabled(env))env={...env,PAYMENT_PRICE_PAISA:String(order.amountPaisa)};
   return asJSON({...await payments.resumePaymentOrder(env,{ownerId:owner,invitationId:row.id,orderId:resumeOrderId,customerPhone}),paymentMode:'sandbox'});
  }
  env=await commerce.checkoutEnvironment(env);
  if(env.PAYMENT_TEST_PROVIDER==='razorpay'){
   if(identity.emailVerified!==true)fail(403,'verification_required');
   if(!validTestBody)fail(400,'invalid_checkout_request');
   const quote=payments.razorpayTestCheckoutQuote(env,paymentOptions);
   if(!quote)fail(503,'RAZORPAY_TEST_UNAVAILABLE');
   if(quote.hostingOfferKey!==hostingOfferKey)fail(409,'hosting_offer_changed');
   const reviewed=request.headers.get('X-Reviewed-Draft-Version');
   if((env.LOCAL_TEST_MOUNT==='true'||reviewed!==null)&&reviewed!==String(row.draft_version))
    fail(409,'reviewed_draft_changed');
   const issues=checkoutStorageIssues(env);
   if(issues.length)blockUnconfiguredCheckout(issues);
   const revision=await freeze(env,row,{checkout:true});
   return asJSON(await payments.createPaymentOrder(env,{hostingOfferKey,invitationId:row.id,ownerId:owner,revisionId:revision.id,customerPhone,customerEmail:identity.email,customerName:identity.name},paymentOptions));
  }
  if(env.PAYMENT_TEST_PROVIDER!==undefined&&env.PAYMENT_TEST_PROVIDER!=='cashfree_sandbox')fail(503,'payment_provider_unavailable');
  const offer=hostingOffer(env,payments.sandboxCheckoutQuote(env));
  if(offer?.key!==hostingOfferKey)fail(409,'hosting_offer_changed');
  payments.assertSandboxCheckoutConfigured(env);
  const issues=checkoutStorageIssues(env);
  if(issues.length)blockUnconfiguredCheckout(issues);
  const revision=await freeze(env,row,{checkout:true});
  return asJSON({...await payments.createPaymentOrder(env,{hostingOfferKey,invitationId:row.id,ownerId:owner,revisionId:revision.id,customerPhone,customerEmail:identity.email,customerName:identity.name}),paymentMode:'sandbox'});
 }
 if(action==='qr'&&!child&&read&&localQR(env)){
  if(identity.emailVerified!==true)fail(403,'verification_required');
  const p=await getPublicationStatus(env,{ownerId:owner,invitationId:row.id});
  if(p.state!=='live'||p.pending?.kind==='tombstone'||p.publicPath!=='/i/'+row.public_id+'/')return missing();
  const svg=renderSVG(env.APP_ORIGIN+p.publicPath,{border:4,ecc:'M'});
  return new Response(svg,{headers:{
   'Content-Type':'image/svg+xml','Content-Disposition':'attachment; filename="invitation-qr.svg"',
   'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
   'Content-Security-Policy':"default-src 'none'; sandbox"
  }});
 }
 if(action==='publication'&&!child&&(read||method==='POST')){
  if(validTeamTestPaymentContext(env,paymentOptions.teamTest,owner)){
   if(!read)return missing();
   return asJSON({state:'not-published',entitled:false,url:null,publicPath:null,pending:null,hostingExpiresAt:null,liveGeneration:null});
  }
  if(method==='POST'){
   const {generation}=await json(request);
   await retryPublication(env,{ownerId:owner,invitationId:row.id,generation,render:args=>publishedRender(env,args)});
  }
  const p=await getPublicationStatus(env,{ownerId:owner,invitationId:row.id});
  const paid=await stmt(env,'SELECT order_id FROM entitlements WHERE invitation_id=?',row.id).first();
  return asJSON({...p,...(localQR(env)?{qrAvailable:true}:{}),entitled:!!paid,url:p.publicPath??null,...(p.pending?.replaceable&&paid?{checkoutOrderId:paid.order_id}:{})});
 }
 if(['publish','unpublish'].includes(action)&&method==='POST'){
  const {idempotencyKey:key,replacesFailedGeneration,draftVersion}=await json(request);
  const idempotencyKey=token(key);
  const params={env,ownerId:owner,invitationId:row.id,idempotencyKey};
  if(action==='unpublish')return asJSON(await queueUnpublication(params),202);
  const correction=replacesFailedGeneration===undefined&&draftVersion===undefined?undefined:{generation:replacesFailedGeneration,version:draftVersion};
  if(correction&&(!Number.isSafeInteger(correction.generation)||correction.generation<1||
     !Number.isSafeInteger(correction.version)||correction.version<1))fail(400,'invalid-publication-correction');
  if(correction&&correction.version!==row.draft_version)fail(409,'publication-correction-changed');
  return asJSON(await queuePublication({...params,revisionId:(await freeze(env,row,{checkVisibleMedia:!!correction})).id,correction,protectInitialPurchase:true}),202);
 }
 return missing();
}
export const createApp=(adapter={})=>({
 async fetch(req,env,ctx){
  try{
    const bound=boundCustomerSettings(env)?.appOptions;
    let teamTest;
    const teamOnly=env.TEAM_TEST_ONLY==='true';
    if(teamOnly){
      // This branch is reachable only from an explicitly constructed isolated
      // entry. A default Worker or caller flag cannot authorize this mode.
      if(!isTeamTestAuthority(adapter.teamTestAuthority))return missing();
      const proof=await verifyTeamTestAccess(adapter.teamTestAuthority,req,env);
      if(!proof)return missing();
      const path=new URL(req.url).pathname;
      if(teamTestAuthRoute(req)){
        if(path==='/api/auth/sign-in/email'){
          let input;try{input=await req.clone().json()}catch{return missing()}
          if(input?.email?.toLowerCase()!==proof.email)return missing();
        }
        if(path==='/api/auth/get-session'){
          const identity=await getIdentity(req,env);
          if(identity&&(identity.id!==proof.appSubject||identity.email?.toLowerCase()!==proof.email||identity.emailVerified!==true))return missing();
        }
      }else{
        if(!teamTestAppRoute(req))return missing();
        // Never use a caller/provider-selected identity adapter for team checkout.
        const identity=await getIdentity(req,env);
        teamTest=issueTeamTestPaymentContext(adapter.teamTestAuthority,proof,req,env,identity);
        // Access-approved prelogin catalogue may show ordinary templates with
        // checkout disabled; all data/payment routes require both proofs.
        if(!teamTest&&!(path==='/api/templates'&&(req.method==='GET'||req.method==='HEAD')))return missing();
      }
    }
    return await handler(req,env,teamOnly?getIdentity:adapter.getIdentity,ctx,{fetcher:adapter.razorpayTestFetcher,teamTest,localAtomicCheckout:adapter.localAtomicCheckout},
      {readPolicy:adapter.customerPlanningReadPolicy ?? bound?.customerPlanningReadPolicy},
      {readPolicy:adapter.eventRegistrationDraftReadPolicy ?? bound?.eventRegistrationDraftReadPolicy},adapter.readPublicInvitationOffer,adapter.readCustomerOfferReview);
  }
  catch(e){const status=Number(e?.status);if(Number.isInteger(status)&&status>=400&&status<=599)return asJSON({error:e.code||'request_failed'},status);console.error('application_error',{type:e?.name});return asJSON({error:'temporary_failure'},503);}
 },
 async scheduled(_event,env,ctx){
  if(env.TEAM_TEST_ONLY==='true'||payments.localAtomicCheckoutMode(env))return;
  const tasks=[env.APP_ENV==='production'?undefined:payments.reconcilePendingPayments?.(env,{limit:3}),runPublicationJobs(env,{limit:3,render:args=>publishedRender(env,args)}),auth.runAuthMaintenance?.(env)];
  ctx.waitUntil(Promise.allSettled(tasks).then(results=>{
   const payment=results[0];
   // A fulfilled cron can still contain individual payment failures. Never log order/provider details.
   if(payment.status==='fulfilled'&&payment.value?.errors>0){
    console.error('payment_reconciliation_incomplete',{checked:payment.value.checked,failed:payment.value.errors});
   }
   for(const [i,r] of results.entries())if(r.status==='rejected')console.error('maintenance_error',{task:i,type:r.reason?.name});
  }));
 }
});
export default createApp();
