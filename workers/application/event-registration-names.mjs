import {readEventRegistrationDraftCapabilities} from './event-registration-drafts.mjs';

// Private manual named registration draft registry only. No ceremony/RSVP
// association, seller rights, active ticket, payment or admission.
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const stmt=(env,sql,...a)=>env.DB.prepare(sql).bind(...a);
const keys=(v,list)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===list.length&&list.every(k=>Object.hasOwn(v,k));
const positive=x=>Number.isSafeInteger(x)&&x>0;
const uid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const ref=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const ownerFence='EXISTS(SELECT 1 FROM invitations i WHERE i.id=? AND i.owner_id=?)';
const scopeArgs=o=>[o.invitationId,o.ownerId,o.sessionId,o.ownerId];
const currentName='v.version=(SELECT max(w.version) FROM event_registration_name_versions w WHERE w.registration_id=v.registration_id)';
const availableKeys=['request','ownerId','sessionId','invitationId','readPolicy'];
function nameValue(name,limits){
 if(typeof name!=='string'||!name.trim()||name!==name.trim()||!name.isWellFormed()||name.length>limits.nameLimit||/[\u0000-\u001f\u007f]/.test(name))fail(400,'invalid_registration_name');
 return name;
}
async function enforce(env,o){
 if(!(await stmt(env,'SELECT 1 ok WHERE '+sessionFence,o.sessionId,o.ownerId).first())?.ok)fail(401,'verified_sign_in_required');
 if(!(await stmt(env,'SELECT 1 ok WHERE '+ownerFence,o.invitationId,o.ownerId).first())?.ok)fail(404,'not_found');
}
async function readRows(env,sql,args=[],emptyProbe=false){
 try{
  const r=await stmt(env,sql,...args).all();
  if(r?.success!==true||!Array.isArray(r.results)||(emptyProbe&&r.results.length!==0))fail(503,'registration_draft_storage_unavailable');
  return r.results;
 }catch{fail(503,'registration_draft_storage_unavailable');}
}
export async function readNamedRegistrationCapabilities(env,o){
 const cap=await readEventRegistrationDraftCapabilities(env,o);
 await readRows(env,'SELECT registration_id,invitation_id,owner_id,create_intent_id FROM event_registration_named_ids LIMIT 0',[],true);
 await readRows(env,'SELECT registration_id,version,name FROM event_registration_name_versions LIMIT 0',[],true);
 await enforce(env,o);return cap;
}
function descriptor(row){
 return {registrationId:row.registration_id,name:row.name,nameVersion:row.version,draftVersion:row.draft_version};
}
async function listRows(env,o){
 return readRows(env,`SELECT n.registration_id,v.name,v.version,
  COALESCE((SELECT max(d.version) FROM event_registration_offer_draft_versions d WHERE d.invitation_id=n.invitation_id AND d.owner_id=n.owner_id AND d.event_key=n.registration_id),0) AS draft_version
  FROM event_registration_named_ids n JOIN event_registration_name_versions v ON v.registration_id=n.registration_id
  WHERE n.invitation_id=? AND n.owner_id=? AND ${currentName} AND ${ownerFence} AND ${sessionFence}
  ORDER BY n.created_at,n.registration_id`,[o.invitationId,o.ownerId,...scopeArgs(o)]);
}
export async function listNamedRegistrations(env,o){
 const cap=await readNamedRegistrationCapabilities(env,o),rows=await listRows(env,o);await enforce(env,o);
 return {...cap,registrations:rows.map(descriptor)};
}
async function prior(env,o){
 const row=await stmt(env,`SELECT n.* FROM event_registration_named_ids n WHERE n.invitation_id=? AND n.owner_id=? AND n.create_intent_id=? AND ${ownerFence} AND ${sessionFence}`,
  o.invitationId,o.ownerId,o.createIntentId,...scopeArgs(o)).first();
 if(!row)return null;
 if(row.initial_name!==o.name||row.config_ref!==o.configRef)fail(409,'registration_name_intent_conflict');
 return {registrationId:row.registration_id,name:row.initial_name,nameVersion:1,draftVersion:0,replayed:true};
}
export async function readNamedRegistrationReceipt(env,o){
 if(!keys(o,[...availableKeys,'createIntentId'])||!uid(o.createIntentId))fail(400,'invalid_registration_name_request');
 await readNamedRegistrationCapabilities(env,o);
 const row=await stmt(env,`SELECT registration_id FROM event_registration_named_ids
  WHERE invitation_id=? AND owner_id=? AND create_intent_id=? AND ${ownerFence} AND ${sessionFence}`,
  o.invitationId,o.ownerId,o.createIntentId,...scopeArgs(o)).first();
 await enforce(env,o);if(!row)fail(404,'not_found');
 return {registrationId:row.registration_id,nameVersion:1,draftVersion:0};
}
const duplicateSQL=`NOT EXISTS(SELECT 1 FROM event_registration_named_ids n JOIN event_registration_name_versions v ON v.registration_id=n.registration_id
 WHERE n.invitation_id=? AND n.owner_id=? AND v.name=? AND ${currentName} AND n.registration_id<>?)`;
async function duplicate(env,o,name,excluded=''){
 return !(await stmt(env,'SELECT 1 AS ok WHERE '+duplicateSQL,o.invitationId,o.ownerId,name,excluded).first())?.ok;
}
async function latestPolicy(env,o,first){
 const cap=await readNamedRegistrationCapabilities(env,o);
 if(cap.configRef!==first.configRef)fail(409,'registration_draft_configuration_changed');
 return cap;
}
// An acknowledgement is only for a definitively non-writing invocation,
// never cancellation or proof that another in-flight attempt cannot commit.
// Recheck actual own/session and the exact same intent after the zero/failed
// prewrite path; an observed historical winner is recovered, not discarded.
async function rejectCurrentCreate(env,o,status,code){
 const current=await readNamedRegistrationCapabilities(env,o);
 const won=await prior(env,o);
 await enforce(env,o);
 if(won)return won;
 if(current.configRef!==o.configRef){status=409;code='registration_draft_configuration_changed';}
 throw Object.assign(new Error(code),{status,code,noWrite:true,createIntentId:o.createIntentId});
}
export async function createNamedRegistration(env,o){
 if(!keys(o,[...availableKeys,'name','configRef','createIntentId'])||!uid(o.createIntentId)||!ref(o.configRef))fail(400,'invalid_registration_name_request');
 const first=await readNamedRegistrationCapabilities(env,o),existing=await prior(env,o);
 if(existing){await enforce(env,o);return existing;}
 if(first.configRef!==o.configRef)return rejectCurrentCreate(env,o,409,'registration_draft_configuration_changed');
 let name,cap;
 try{name=nameValue(o.name,first.limits);}
 catch(error){if(error?.status===400&&error.code==='invalid_registration_name')return rejectCurrentCreate(env,o,400,error.code);throw error;}
 try{cap=await latestPolicy(env,o,first);}
 catch(error){if(error?.status===409&&error.code==='registration_draft_configuration_changed')return rejectCurrentCreate(env,o,409,error.code);throw error;}
 const registrationId=crypto.randomUUID();
 // Both identity and initial name insert in one actual native D1 batch. The
 // cap and duplicate policy use current rows at write, across all versions.
 const result=await env.DB.batch([
  stmt(env,`INSERT INTO event_registration_named_ids(registration_id,invitation_id,owner_id,create_intent_id,initial_name,config_ref,created_at)
   SELECT ?,?,?,?,?,?,${clock} WHERE ${ownerFence} AND ${sessionFence}
   AND (SELECT count(*) FROM event_registration_named_ids n WHERE n.invitation_id=? AND n.owner_id=?)<?
   AND NOT EXISTS(SELECT 1 FROM event_registration_named_ids n WHERE n.invitation_id=? AND n.owner_id=? AND n.create_intent_id=?)
   AND (?=1 OR ${duplicateSQL})`,registrationId,o.invitationId,o.ownerId,o.createIntentId,name,o.configRef,...scopeArgs(o),
   o.invitationId,o.ownerId,cap.limits.maxEvents,o.invitationId,o.ownerId,o.createIntentId,cap.limits.allowDuplicateNames?1:0,o.invitationId,o.ownerId,name,''),
  stmt(env,`INSERT INTO event_registration_name_versions(registration_id,version,name,config_ref,recorded_at)
   SELECT registration_id,1,initial_name,config_ref,created_at FROM event_registration_named_ids WHERE registration_id=? AND invitation_id=? AND owner_id=? AND create_intent_id=?`,
   registrationId,o.invitationId,o.ownerId,o.createIntentId)
 ]);
 await enforce(env,o);
 if(result[0]?.meta?.changes===1&&result[1]?.meta?.changes===1)return {registrationId,name,nameVersion:1,draftVersion:0,replayed:false};
 if(result[0]?.meta?.changes!==0||result[1]?.meta?.changes!==0)fail(503,'registration_draft_storage_unavailable');
 const won=await prior(env,o);if(won){await enforce(env,o);return won;}
 if(!cap.limits.allowDuplicateNames&&await duplicate(env,o,name))return rejectCurrentCreate(env,o,409,'registration_name_duplicate');
 return rejectCurrentCreate(env,o,409,'registration_name_capacity_unavailable');
}
export async function renameNamedRegistration(env,o){
 if(!keys(o,[...availableKeys,'registrationId','name','configRef','expectedNameVersion'])||!uid(o.registrationId)||!ref(o.configRef)||!positive(o.expectedNameVersion)||o.expectedNameVersion===Number.MAX_SAFE_INTEGER)fail(400,'invalid_registration_name_request');
 const first=await readNamedRegistrationCapabilities(env,o);
 if(first.configRef!==o.configRef)fail(409,'registration_draft_configuration_changed');
 const name=nameValue(o.name,first.limits);
 const before=await listRows(env,o),current=before.find(v=>v.registration_id===o.registrationId);
 if(!current)fail(404,'not_found');
 if(current.version!==o.expectedNameVersion)fail(409,'registration_name_version_changed');
 const cap=await latestPolicy(env,o,first);
 const row=await stmt(env,`INSERT INTO event_registration_name_versions(registration_id,version,name,config_ref,recorded_at)
  SELECT n.registration_id,?,?,?,${clock} FROM event_registration_named_ids n
  WHERE n.registration_id=? AND n.invitation_id=? AND n.owner_id=? AND ${ownerFence} AND ${sessionFence}
  AND (SELECT max(v.version) FROM event_registration_name_versions v WHERE v.registration_id=n.registration_id)=?
  AND (?=1 OR ${duplicateSQL})
  RETURNING *`,o.expectedNameVersion+1,name,o.configRef,o.registrationId,o.invitationId,o.ownerId,...scopeArgs(o),o.expectedNameVersion,
  cap.limits.allowDuplicateNames?1:0,o.invitationId,o.ownerId,name,o.registrationId).first();
 await enforce(env,o);
 if(!row){
  if(!cap.limits.allowDuplicateNames&&await duplicate(env,o,name,o.registrationId))fail(409,'registration_name_duplicate');
  fail(409,'registration_name_version_changed');
 }
 const latest=await listRows(env,o),saved=latest.find(v=>v.registration_id===o.registrationId);
 if(!saved||saved.version!==row.version)fail(409,'registration_name_version_changed');
 return descriptor(saved);
}
