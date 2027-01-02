// NONSHIPPING local native same-draft switch fixture. Owner-approved narrow
// unpaid V1 Naadu -> Classic Ivory only; no published migration, provider,
// new price, payment entitlement or actual release. Existing copy is separate.
import {compileLocalNaaduClassicIvoryProjection as compileProjection} from './template-draft-copy.mjs';
import {renderInvitationHtml} from '../shared/invitations.mjs';
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const stmt=(env,sql,...a)=>env.DB.prepare(sql).bind(...a);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const INTENT=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const REF=/^[a-f0-9]{64}$/;
const SOURCE='naadu',TARGET='classic-ivory';
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1
 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const eligible=`NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM payment_orders o WHERE o.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM preview_grants g WHERE g.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)`;
const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const id=v=>typeof v==='string'&&UUID.test(v);
const intent=v=>typeof v==='string'&&INTENT.test(v);
const ref=v=>typeof v==='string'&&REF.test(v);
const version=v=>Number.isSafeInteger(v)&&v>0&&v<Number.MAX_SAFE_INTEGER;
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
export function templateDraftSwitchLocalEnabled(env,request){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.INVITATION_DESIGN_SWITCH_LOCAL!=='true'||
   env.TEAM_TEST_ONLY==='true'||!env.DB)return false;
 try{const u=new URL(env.APP_ORIGIN);return u.origin===env.APP_ORIGIN&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)&&new URL(request.url).origin===u.origin;}catch{return false;}
}
function requireScope(env,o){
 if(!templateDraftSwitchLocalEnabled(env,o?.request))fail(404,'not_found');
 if(!opaque(o.ownerId)||!opaque(o.sessionId))fail(401,'verified_sign_in_required');
 if(!id(o.invitationId)||!version(o.draftVersion))fail(400,'invalid_design_switch_request');
}
async function enforce(env,o){
 if(!(await stmt(env,'SELECT 1 AS ok WHERE '+sessionFence,o.sessionId,o.ownerId).first())?.ok)fail(401,'verified_sign_in_required');
}
// Exact reviewed native fixture (tests/fixtures/template-draft-switch.local.sql,
// blob bfa65c573cc2df67ea7a35a50091ca427827851c). Hash JSON-stringified
// stored CREATE TRIGGER text, allowing only terminal delimiter/outer whitespace.
const fixtureTriggerPins=Object.freeze({
 "local_template_switch_exact_source": "0d145fb2659624fc89aa4ffd384c154fb4dccd478179bf7fdb11fd7a15d5489a",
 "local_template_switch_no_replace": "283c3c23f7532cef09106720341be9347c15aa20a86f4e0cbd4a47cf5adf84b6",
 "local_template_switch_apply": "e538e83aed232ea5f17f899d721aeb30bcc6c3f60d65ef333f09db6ad92d3722",
 "local_template_switch_no_update": "4f2a92094a64561aa96b5bfea3ae5c53d236554098abefee40e3725366d4eea9",
 "local_template_restore_exact_source": "9dca54e75c030b02c295268bc2c0f4417ce3c67272d500b1631ab0795fa84c13",
 "local_template_restore_no_replace": "0c6d29df268391adccd90de26219f8cc610107f6decfb4405f1eb8d733e82047",
 "local_template_restore_apply": "f5e80deffa5ad040f99035d7454872cb3c448dba4a11289b947e8ed8b680c632",
 "local_template_restore_no_update": "2f766c7231a3b201937066aa860bc34e179a9e7ef32d902c7b7c6fee04a94e7d",
 "local_template_switch_no_delete": "528b447fc23702da0f8f726f4906a1943625e0e82f0d0b277fe9cf6dcb73c4c5",
 "local_template_restore_no_delete": "c513a980fb1b65dc677e2b523682b0d2237bda329e8045430891f946cd1337f4"
});
async function schemaAvailable(env){
 try{for(const table of ['local_template_switch_receipts','local_template_switch_restores']){
  const r=await stmt(env,'SELECT intent_id FROM '+table+' LIMIT 0').all();
  if(r?.success!==true||!Array.isArray(r.results)||r.results.length!==0)throw Error();
 }
  const names=Object.keys(fixtureTriggerPins);
  const triggers=await stmt(env,'SELECT name,sql FROM sqlite_master WHERE type=\'trigger\' AND name IN ('+names.map(()=>'?').join(',')+')',...names).all();
  if(triggers?.success!==true||!Array.isArray(triggers.results)||triggers.results.length!==names.length)throw Error();
  for(const trigger of triggers.results){
   if(!Object.hasOwn(fixtureTriggerPins,trigger.name)||typeof trigger.sql!=='string'||
      await hash(trigger.sql.trim().replace(/;$/,''))!==fixtureTriggerPins[trigger.name])throw Error();
  }
 }catch{fail(503,'design_switch_history_unavailable');}
}
async function current(env,o,template){
 const row=await stmt(env,`SELECT i.*,CASE WHEN ${eligible} THEN 1 ELSE 0 END AS switch_eligible
  FROM invitations i WHERE i.id=? AND i.owner_id=? AND ${sessionFence}`,o.invitationId,o.ownerId,o.sessionId,o.ownerId).first();
 if(!row){await enforce(env,o);fail(404,'not_found');}
 if(row.draft_version!==o.draftVersion)fail(409,'design_switch_source_changed');
 if(row.template_id!==template||row.switch_eligible!==1||!id(row.public_id))fail(409,'design_switch_unavailable');
 return row;
}
const sameRow=(a,b)=>a.id===b.id&&a.owner_id===b.owner_id&&a.public_id===b.public_id&&
 a.template_id===b.template_id&&a.draft_version===b.draft_version&&a.draft===b.draft;
async function switchPlan(env,o){
 requireScope(env,o);await enforce(env,o);await schemaAvailable(env);
 if(o.targetTemplateId!==TARGET)fail(400,'invalid_design_switch_request');
 const row=await current(env,o,SOURCE),projection=await compileProjection(row);
 const planRef=await hash(['shubhavele:local-same-draft-switch:v1',row.owner_id,row.id,row.public_id,row.draft_version,row.draft,projection.draft,projection.publicPlan.planRef]);
 const latest=await current(env,o,SOURCE);
 if(!sameRow(row,latest))fail(409,'design_switch_source_changed');
 const plan={invitationId:row.id,sourceVersion:row.draft_version,sourceTemplateId:SOURCE,targetTemplateId:TARGET,
  targetPins:projection.publicPlan.targetPins,planRef,willCarry:projection.publicPlan.willCopy,
  retainedInHistory:projection.publicPlan.staysInOriginal};
 return {row,draft:projection.draft,plan};
}
export async function readLocalTemplateDraftSwitchPlan(env,o){return (await switchPlan(env,o)).plan;}
function renderTextOnly(raw,side){
 const snapshot=JSON.parse(raw);
 // This is a private text/layout comparison, not public delivery, media
 // preview, or loss of original links/images. No media resolver or map URL.
 const html=renderInvitationHtml({...snapshot,mapUrl:''},{preview:true,requireTitle:false});
 const note=side==='before'
  ? 'Saved original. Images and map links are omitted only from this private comparison; the saved original is unchanged.'
  : 'Proposed same-draft design. No changes have been applied. Unsupported content remains recoverable in the private switch history.';
 return html.replace('<body>','<body><p class="notice">'+note+'</p>');
}
export async function readLocalTemplateDraftSwitchPreview(env,o){
 requireScope(env,o);
 if(!ref(o?.planRef)||!['before','after'].includes(o?.side))fail(400,'invalid_design_switch_request');
 const {row,draft,plan}=await switchPlan(env,o);
 if(plan.planRef!==o.planRef)fail(409,'design_switch_source_changed');
 const html=renderTextOnly(o.side==='before'?row.draft:draft,o.side);
 const latest=await current(env,o,SOURCE);
 if(!sameRow(row,latest))fail(409,'design_switch_source_changed');
 return html;
}
async function historical(env,o,kind){
 const table=kind==='switch'?'local_template_switch_receipts':'local_template_switch_restores';
 // Historical receipt alone is not current ownership or access. Verify
 // exact current same-owner site and native session on every read.
 return stmt(env,`SELECT h.* FROM ${table} h JOIN invitations i ON i.id=h.invitation_id AND i.owner_id=h.owner_id AND i.public_id=h.public_id
  WHERE h.owner_id=? AND h.intent_id=? AND ${sessionFence}`,o.ownerId,o.intentId,o.sessionId,o.ownerId).first();
}
function receiptFor(row,o,kind,replayed){
 if(!row)return null;
 if(row.invitation_id!==o.invitationId||row.source_version!==o.draftVersion||row.plan_ref!==o.planRef||
  (kind==='restore'&&row.switch_intent_id!==o.switchIntentId))fail(409,'design_switch_intent_conflict');
 return {invitationId:row.invitation_id,version:row.target_version,templateId:kind==='switch'?TARGET:SOURCE,replayed};
}
function requireApply(env,o,kind){
 requireScope(env,o);
 if(o.reviewed!==true||!intent(o.intentId)||!ref(o.planRef)||
  (kind==='switch'?o.targetTemplateId!==TARGET:!intent(o.switchIntentId)))fail(400,'invalid_design_switch_request');
}
export async function applyLocalTemplateDraftSwitch(env,o){
 requireApply(env,o,'switch');await enforce(env,o);await schemaAvailable(env);
 const prior=receiptFor(await historical(env,o,'switch'),o,'switch',true);if(prior)return prior;
 let prepared;
 try{prepared=await switchPlan(env,o);}catch(error){
  // A concurrent exact same-intent winner may have advanced the version
  // between the prior read and plan. Resolve only its historical receipt.
  if(error?.status!==409)throw error;
  await enforce(env,o);
  const winner=receiptFor(await historical(env,o,'switch'),o,'switch',true);
  if(winner)return winner;throw error;
 }
 const {row,draft,plan}=prepared;
 if(plan.planRef!==o.planRef)fail(409,'design_switch_source_changed');
 // The conditional native insert binds the exact owner/session/version/raw
 // bytes and no paid/frozen/share/publication history. The fixture trigger
 // atomically creates the history and updates this SAME invitation only.
 const write=stmt(env,`INSERT INTO local_template_switch_receipts
  (owner_id,intent_id,invitation_id,public_id,source_version,target_version,source_draft,target_draft,plan_ref,recorded_at)
  SELECT i.owner_id,?,i.id,i.public_id,i.draft_version,i.draft_version+1,i.draft,?,?,?
  FROM invitations i WHERE i.id=? AND i.owner_id=? AND i.public_id=? AND i.template_id='naadu'
    AND i.draft_version=? AND i.draft=? AND ${eligible} AND ${sessionFence}
    AND NOT EXISTS(SELECT 1 FROM local_template_switch_receipts h WHERE h.owner_id=i.owner_id AND h.intent_id=?)`,
    o.intentId,draft,o.planRef,Date.now(),o.invitationId,o.ownerId,row.public_id,o.draftVersion,row.draft,o.sessionId,o.ownerId,o.intentId);
 let committed=false;
 try{const result=await write.run();committed=result?.success===true&&result.meta?.changes===2;}catch{/* uncertain native ACK; read exact receipt once */}
 await enforce(env,o);
 const observed=receiptFor(await historical(env,o,'switch'),o,'switch',!committed);if(observed)return observed;
 fail(409,'design_switch_source_changed');
}
async function restorePlan(env,o){
 requireScope(env,o);await enforce(env,o);await schemaAvailable(env);
 if(!intent(o.switchIntentId))fail(400,'invalid_design_switch_request');
 const row=await current(env,o,TARGET);
 const parent=await stmt(env,`SELECT h.* FROM local_template_switch_receipts h WHERE h.owner_id=? AND h.invitation_id=?
  AND h.intent_id=? AND h.public_id=? AND ${sessionFence}
  AND NOT EXISTS(SELECT 1 FROM local_template_switch_restores r WHERE r.owner_id=h.owner_id AND r.switch_intent_id=h.intent_id)`,
  o.ownerId,o.invitationId,o.switchIntentId,row.public_id,o.sessionId,o.ownerId).first();
 if(!parent)fail(409,'design_switch_history_unavailable');
 // First stage only: never overwrite any newer target edit. The original
 // unsupported data remains stored; a later reviewed recovery of edited
 // target content needs its own explicit dual-snapshot flow.
 if(row.draft_version!==parent.target_version||row.draft!==parent.target_draft)fail(409,'design_switch_target_changed');
 const planRef=await hash(['shubhavele:local-same-draft-restore:v1',parent.owner_id,parent.invitation_id,parent.public_id,
    parent.intent_id,parent.plan_ref,parent.source_draft,row.draft_version,row.draft]);
 const latest=await current(env,o,TARGET);if(!sameRow(row,latest))fail(409,'design_switch_target_changed');
 return {row,parent,plan:{invitationId:row.id,sourceVersion:row.draft_version,sourceTemplateId:TARGET,targetTemplateId:SOURCE,
  switchIntentId:parent.intent_id,planRef,restoresOriginal:true}};
}
export async function readLocalTemplateDraftRestorePlan(env,o){return (await restorePlan(env,o)).plan;}
export async function restoreLocalTemplateDraftSwitch(env,o){
 requireApply(env,o,'restore');await enforce(env,o);await schemaAvailable(env);
 const prior=receiptFor(await historical(env,o,'restore'),o,'restore',true);if(prior)return prior;
 let prepared;
 try{prepared=await restorePlan(env,o);}catch(error){
  if(error?.status!==409)throw error;
  await enforce(env,o);
  const winner=receiptFor(await historical(env,o,'restore'),o,'restore',true);
  if(winner)return winner;throw error;
 }
 const {row,parent,plan}=prepared;
 if(plan.planRef!==o.planRef)fail(409,'design_switch_target_changed');
 const write=stmt(env,`INSERT INTO local_template_switch_restores
   (owner_id,intent_id,switch_intent_id,invitation_id,public_id,source_version,target_version,source_draft,target_draft,plan_ref,recorded_at)
   SELECT i.owner_id,?,h.intent_id,i.id,i.public_id,i.draft_version,i.draft_version+1,i.draft,h.source_draft,?,?
   FROM invitations i JOIN local_template_switch_receipts h ON h.owner_id=i.owner_id AND h.invitation_id=i.id AND h.public_id=i.public_id
   WHERE i.id=? AND i.owner_id=? AND i.public_id=? AND i.template_id='classic-ivory' AND i.draft_version=? AND i.draft=?
    AND h.intent_id=? AND h.plan_ref=? AND h.source_draft=? AND h.target_draft=i.draft AND h.target_version=i.draft_version
    AND ${eligible} AND ${sessionFence}
    AND NOT EXISTS(SELECT 1 FROM local_template_switch_restores r WHERE r.owner_id=i.owner_id AND (r.intent_id=? OR r.switch_intent_id=h.intent_id))`,
    o.intentId,o.planRef,Date.now(),o.invitationId,o.ownerId,row.public_id,o.draftVersion,row.draft,parent.intent_id,parent.plan_ref,parent.source_draft,o.sessionId,o.ownerId,o.intentId);
 let committed=false;
 try{const result=await write.run();committed=result?.success===true&&result.meta?.changes===2;}catch{/* uncertain native ACK; read exact receipt once */}
 await enforce(env,o);
 const observed=receiptFor(await historical(env,o,'restore'),o,'restore',!committed);if(observed)return observed;
 fail(409,'design_switch_target_changed');
}

// Discover only an exact still-restorable current target, not arbitrary history.
// Raw drafts remain internal; historical receipt never grants access.
export async function readLocalTemplateDraftRestoreCapability(env,o){
 requireScope(env,o);await enforce(env,o);await schemaAvailable(env);
 const row=await current(env,o,TARGET);
 const parent=await stmt(env,`SELECT h.intent_id FROM local_template_switch_receipts h
  WHERE h.owner_id=? AND h.invitation_id=? AND h.public_id=?
    AND h.target_version=? AND h.target_draft=? AND ${sessionFence}
    AND NOT EXISTS(SELECT 1 FROM local_template_switch_restores r
      WHERE r.owner_id=h.owner_id AND r.switch_intent_id=h.intent_id)`,
  o.ownerId,o.invitationId,row.public_id,row.draft_version,row.draft,o.sessionId,o.ownerId).first();
 if(!parent||!intent(parent.intent_id))fail(409,'design_switch_history_unavailable');
 return readLocalTemplateDraftRestorePlan(env,{...o,switchIntentId:parent.intent_id});
}
