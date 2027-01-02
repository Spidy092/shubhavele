import { INVITATION_TEMPLATES, normalizeInvitation, getInvitationAssetIds } from '../shared/invitations.mjs';
import { currentTemplatePins, resolveTemplateVersion } from './template-version.mjs';

// Engineering-local proof of a new draft copy only. This is not a release
// manifest, design rights, sale, template migration, or guest access.
const SOURCE='naadu',TARGET='classic-ivory';
const V1=Object.freeze({schema:1,template:1,renderer:1});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const INTENT=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TEXT_FIELDS=['title','description','celebrants','eventDate','eventTime','venue','address'];
const ORIGINAL_FIELDS=['mapUrl','coverImageAssetId','coverImageAlt'];
const TEXT_SECTIONS=new Set(['text','schedule','story','dress-code','travel','note']);
const receiptColumns='owner_id,copy_intent_id,source_invitation_id,source_version,source_template_id,target_template_id,plan_ref,created_invitation_id,created_version,created_at';
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const stmt=(env,sql,...a)=>env.DB.prepare(sql).bind(...a);
const isVersion=n=>Number.isSafeInteger(n)&&n>0;
const isId=x=>typeof x==='string'&&UUID.test(x);
const isOpaque=x=>typeof x==='string'&&x.length>0&&x.length<=256;
const exactV1=p=>Boolean(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).sort().join(',')==='renderer,schema,template'&&Object.keys(V1).every(k=>p[k]===V1[k]));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const stableJSON=v=>JSON.stringify(canonical(v));
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');

export function templateDraftCopyLocalEnabled(env,request){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.INVITATION_DESIGN_COPY_LOCAL!=='true'||!env.DB)return false;
 try{const u=new URL(env.APP_ORIGIN);return u.origin===env.APP_ORIGIN&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)&&new URL(request.url).origin===u.origin;}catch{return false;}
}
// Exact existing createDashboardInvitation session fence, evaluated at the
// database statement. Calling code supplies the freshly verified native
// owner/session, never a claimed account from browser input.
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const eligible=`NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM payment_orders o WHERE o.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM preview_grants g WHERE g.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)`;
function requireInput(env,o){
 if(!templateDraftCopyLocalEnabled(env,o?.request))fail(404,'not_found');
 if(!isOpaque(o.ownerId)||!isOpaque(o.sessionId))fail(401,'verified_sign_in_required');
 if(!isId(o.sourceId)||!isVersion(o.sourceVersion)||o.targetTemplateId!==TARGET)fail(400,'invalid_design_copy_request');
}
async function enforce(env,o){if(!(await stmt(env,'SELECT 1 AS ok WHERE '+sessionFence,o.sessionId,o.ownerId).first())?.ok)fail(401,'verified_sign_in_required');}
async function receipt(env,o){
 const r=await stmt(env,`SELECT ${receiptColumns} FROM invitation_design_copy_receipts WHERE owner_id=? AND copy_intent_id=? AND ${sessionFence}`,o.ownerId,o.copyIntentId,o.sessionId,o.ownerId).first();
 if(!r)return null;
 if(r.source_invitation_id!==o.sourceId||r.source_version!==o.sourceVersion||r.source_template_id!==SOURCE||r.target_template_id!==o.targetTemplateId||r.plan_ref!==o.planRef)fail(409,'design_copy_intent_conflict');
 if(!isId(r.created_invitation_id)||r.created_invitation_id===o.sourceId||r.created_version!==1)fail(503,'design_copy_receipt_unavailable');
 await enforce(env,o);
 return {invitationId:r.created_invitation_id,version:1,replayed:true};
}
async function currentSource(env,o){
 const row=await stmt(env,`SELECT i.*, CASE WHEN ${eligible} THEN 1 ELSE 0 END AS copy_eligible FROM invitations i WHERE i.id=? AND i.owner_id=? AND ${sessionFence}`,o.sourceId,o.ownerId,o.sessionId,o.ownerId).first();
 if(!row){await enforce(env,o);fail(404,'not_found');}
 if(row.draft_version!==o.sourceVersion)fail(409,'design_copy_source_changed');
 if(row.template_id!==SOURCE||row.copy_eligible!==1)fail(409,'design_copy_source_unavailable');
 return row;
}
function exactSource(row){
 try{
  const raw=JSON.parse(row.draft);
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||raw.templateId!==SOURCE||row.template_id!==SOURCE||JSON.stringify(raw)!==row.draft)throw Error();
  // The actual ordinary writer intentionally leaves current V1 unpinned
  // (createdDraft); invitationPins resolves no-revision rows to saved pin
  // or currentTemplatePins. The atomic eligibility query excludes revisions.
  if(!exactV1(currentTemplatePins(SOURCE))||!exactV1(currentTemplatePins(TARGET))||!exactV1(resolveTemplateVersion(SOURCE,1))||!exactV1(resolveTemplateVersion(TARGET,1)))throw Error();
  if(Object.hasOwn(raw,'_versions')&&!exactV1(raw._versions))throw Error();
  if(INVITATION_TEMPLATES[SOURCE]?.category!=='wedding'||INVITATION_TEMPLATES[TARGET]?.category!=='wedding')throw Error();
  const {_versions,...content}=raw, normalized=normalizeInvitation(content,{templateId:SOURCE});
  // Never silently normalize away unknown, malformed, or unsupported raw data.
  // Only a canonical ordinary draft is admitted; new version-specific facts
  // (including formal proof/bindings) cannot be copied by the V1 adapter.
  if(stableJSON(content)!==stableJSON(normalized))throw Error();
  return normalized;
 }catch{fail(409,'design_copy_source_unavailable');}
}
async function compile(row){
 const source=exactSource(row),copyFields=TEXT_FIELDS.filter(k=>source[k]!==''),remainFields=ORIGINAL_FIELDS.filter(k=>source[k]!=='');
 const will=[],remain=[],sections=[];
 const describe=s=>({id:s.id,type:s.type,enabled:s.enabled});
 for(const s of source.sections){
  // Keep the entire original row when it has any image-related content or
  // is not a purely text-type row. No alt, asset ID, gallery or art copied.
  if(TEXT_SECTIONS.has(s.type)&&!s.imageAssetId&&!s.imageAlt&&!s.images.length){
   will.push(describe(s));sections.push({id:s.id,type:s.type,enabled:s.enabled,title:s.title,text:s.text});
  }else remain.push(describe(s));
 }
 const candidate=normalizeInvitation({templateId:TARGET,...Object.fromEntries(copyFields.map(k=>[k,source[k]])),sections},{templateId:TARGET});
 if(getInvitationAssetIds(candidate).length||candidate.coverImageAlt||candidate.mapUrl||candidate.sections.some(s=>s.imageAlt))fail(409,'design_copy_source_unavailable');
 const targetDraft={...candidate,_versions:{...V1}};
 const willCopy={fields:copyFields,sections:will},staysInOriginal={fields:remainFields,sections:remain,ceremonies:source.ceremonies.map(s=>({id:s.id,enabled:s.enabled}))};
 const planRef=await hash(JSON.stringify(['shubhavele:template-draft-copy:v1',row.owner_id,row.id,row.draft_version,row.draft,TARGET,V1,targetDraft,willCopy,staysInOriginal]));
 return {draft:JSON.stringify(targetDraft),publicPlan:{sourceId:row.id,sourceVersion:row.draft_version,sourceTemplateId:SOURCE,targetTemplateId:TARGET,targetPins:{...V1},planRef,willCopy,staysInOriginal}};
}
export async function readTemplateDraftCopyPlan(env,o){
 requireInput(env,o);await enforce(env,o);
 // Missing review-only optional schema must not advertise an actionable plan.
 try{
  const probe=await stmt(env,'SELECT owner_id,copy_intent_id FROM invitation_design_copy_receipts LIMIT 0').all();
  if(probe?.success!==true||!Array.isArray(probe.results)||probe.results.length!==0)fail(503,'design_copy_receipt_unavailable');
 }catch{fail(503,'design_copy_receipt_unavailable');}
 const row=await currentSource(env,o),plan=await compile(row);
 await enforce(env,o);
 // Recheck current exact raw state after the asynchronous plan digest.
 const latest=await currentSource(env,o);
 if(latest.draft!==row.draft)fail(409,'design_copy_source_changed');
 return plan.publicPlan;
}
export async function copyTemplateDraft(env,o){
 requireInput(env,o);
 if(o.reviewed!==true||typeof o.copyIntentId!=='string'||!INTENT.test(o.copyIntentId)||typeof o.planRef!=='string'||! /^[a-f0-9]{64}$/.test(o.planRef))fail(400,'invalid_design_copy_request');
 await enforce(env,o);
 // Historical exact replay is separate from current source and target state.
 // It returns only the original creation receipt, never current access/data.
 const prior=await receipt(env,o);if(prior)return prior;
 const row=await currentSource(env,o),plan=await compile(row);
 if(plan.publicPlan.planRef!==o.planRef)fail(409,'design_copy_plan_changed');
 const newId=crypto.randomUUID(),newPublicId=crypto.randomUUID(),at=Date.now();
 // One batch: receipt intent is claimed only on exact same current owned
 // source/version/bytes and eligible history with a valid current session.
 // Second insert selects that freshly generated receipt ID; any collision or
 // failure aborts the WHOLE batch. It cannot attach to a different prior intent.
 // Historical receipt does not store the public ID or content bytes.
 const result=await env.DB.batch([
  stmt(env,`INSERT INTO invitation_design_copy_receipts (${receiptColumns})
   SELECT ?,?,?,?,?,?,?,?,?,? FROM invitations i WHERE i.id=? AND i.owner_id=? AND i.template_id=? AND i.draft_version=? AND i.draft=?
   AND ${eligible} AND ${sessionFence}
   AND NOT EXISTS(SELECT 1 FROM invitation_design_copy_receipts c WHERE c.owner_id=? AND c.copy_intent_id=?)`,
   o.ownerId,o.copyIntentId,o.sourceId,o.sourceVersion,SOURCE,TARGET,o.planRef,newId,1,at,
   o.sourceId,o.ownerId,SOURCE,o.sourceVersion,row.draft,o.sessionId,o.ownerId,o.ownerId,o.copyIntentId),
  stmt(env,`INSERT INTO invitations (id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at)
   SELECT created_invitation_id,owner_id,?,target_template_id,?,created_version,created_at,created_at
   FROM invitation_design_copy_receipts WHERE owner_id=? AND copy_intent_id=? AND created_invitation_id=?`,
   newPublicId,plan.draft,o.ownerId,o.copyIntentId,newId),
 ]);
 // An unconfirmed native batch may have committed. Do not return a
 // fabricated success or retry the write; only the exact original intent
 // receipt can resolve it on a later caller retry.
 if(!Array.isArray(result)||result.length!==2||result.some(r=>r?.success!==true))fail(503,'design_copy_receipt_unavailable');
 if(result[0]?.meta?.changes===1&&result[1]?.meta?.changes===1){
  await enforce(env,o);return {invitationId:newId,version:1,replayed:false};
 }
 // A concurrent winner or a failed source CAS cannot create another draft.
 // Read original exact tuple after the batch; never retry the write here.
 if(result[0]?.meta?.changes!==0||result[1]?.meta?.changes!==0)fail(503,'design_copy_receipt_unavailable');
 await enforce(env,o);
 const won=await receipt(env,o);if(won)return won;
 await currentSource(env,o);
 fail(409,'design_copy_source_changed');
}

// Reuse the exact existing projection in the isolated unpaid switch fixture.
export { compile as compileLocalNaaduClassicIvoryProjection };
