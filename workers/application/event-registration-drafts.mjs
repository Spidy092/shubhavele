import { resolveRegistrationDeadlineZone, inspectStoredRegistrationDeadlineZone } from '../shared/registration-deadline-zone.mjs';
// Explicit fictional organizer-local draft only; no enabled offer publication,
// checkout, admission, seller verification, payments, roles or policy writer.
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const stmt=(env,sql,...v)=>env.DB.prepare(sql).bind(...v);
const keys=(v,list)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===list.length&&list.every(k=>Object.hasOwn(v,k));
const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const event=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const zero=v=>Number.isSafeInteger(v)&&v>=0;
const time=v=>zero(v)&&v<=8640000000000000;
const ref=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const ownerFence='EXISTS(SELECT 1 FROM invitations i WHERE i.id=? AND i.owner_id=?)';
const scopeArgs=o=>[o.invitationId,o.ownerId,o.sessionId,o.ownerId];
const namedFence='EXISTS(SELECT 1 FROM event_registration_named_ids n WHERE n.registration_id=? AND n.invitation_id=? AND n.owner_id=?)';
const namedArgs=o=>o.namedRegistration===true?[o.eventKey,o.invitationId,o.ownerId]:[];
const namedSQL=o=>o.namedRegistration===true?' AND '+namedFence:'';
const policyKeys=['enabled','revision','recordedAt','observedAt','currency','precision','minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit','feeMinor','feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents','allowDuplicateNames'];
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
export function eventRegistrationDraftLocalEnabled(env,request){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.EVENT_REGISTRATION_DRAFT_LOCAL!=='true'||!env.DB)return false;
 try{const u=new URL(env.APP_ORIGIN);return u.origin===env.APP_ORIGIN&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)&&new URL(request.url).origin===u.origin;}catch{return false;}
}
function requireScope(env,o,{needsEvent=true}={}){
 if(!eventRegistrationDraftLocalEnabled(env,o?.request)||typeof o.readPolicy!=='function')fail(404,'not_found');
 if(!opaque(o.ownerId)||!opaque(o.sessionId))fail(401,'verified_sign_in_required');
 if(!id(o.invitationId)||(needsEvent&&!event(o.eventKey)))fail(400,'invalid_registration_draft_request');
}
async function enforce(env,o){
 if(!(await stmt(env,'SELECT 1 AS ok WHERE '+sessionFence,o.sessionId,o.ownerId).first())?.ok)fail(401,'verified_sign_in_required');
 if(!(await stmt(env,'SELECT 1 AS ok WHERE '+ownerFence,o.invitationId,o.ownerId).first())?.ok)fail(404,'not_found');
 if(o.namedRegistration===true&&!(await stmt(env,'SELECT 1 AS ok WHERE '+namedFence,...namedArgs(o)).first())?.ok)fail(404,'not_found');
}
async function policy(o){
 const requestReceivedAt=Date.now();let p;
 try{p=await o.readPolicy({requestReceivedAt});}catch{fail(503,'registration_draft_configuration_unavailable');}
 const now=Date.now();
 if(!keys(p,policyKeys)||p.enabled!==true||!positive(p.revision)||!time(p.recordedAt)||!time(p.observedAt)||p.recordedAt>p.observedAt||p.observedAt<requestReceivedAt||p.observedAt>now||
    p.currency!=='INR'||p.precision!==2||!positive(p.minTicketMinor)||!positive(p.maxTicketMinor)||p.minTicketMinor>p.maxTicketMinor||
    !positive(p.maxCapacity)||!positive(p.quantityLimit)||p.quantityLimit>p.maxCapacity||!zero(p.feeMinor)||
    !['attendee','organizer'].includes(p.feePayer)||!['per_ticket','per_registration'].includes(p.feeBasis)||
    !positive(p.reservationTtlMs)||p.reservationTtlMs>8640000000000000||!positive(p.maxDeadlineHorizonMs)||p.maxDeadlineHorizonMs>8640000000000000||!positive(p.nameLimit)||!positive(p.maxEvents)||typeof p.allowDuplicateNames!=='boolean')
  fail(503,'registration_draft_configuration_unavailable');
 // Duplicate exact data not authority: future producer must establish actual
 // coherent approved values. Request clock is not part of stable configRef.
 const values=Object.fromEntries(policyKeys.map(k=>[k,p[k]]));
 const configRef=await hash(['registration-organizer-draft-policy-v1',policyKeys.filter(k=>k!=='observedAt').map(k=>values[k])]);
 return {...values,configRef};
}
async function head(env,o){
 return stmt(env,`SELECT * FROM event_registration_offer_draft_versions WHERE invitation_id=? AND owner_id=? AND event_key=?
  AND ${ownerFence} AND ${sessionFence}${namedSQL(o)} ORDER BY version DESC LIMIT 1`,o.invitationId,o.ownerId,o.eventKey,...scopeArgs(o),...namedArgs(o)).first();
}
function terms(p){
 return {currency:p.currency,precision:p.precision,minTicketMinor:p.minTicketMinor,maxTicketMinor:p.maxTicketMinor,maxCapacity:p.maxCapacity,quantityLimit:p.quantityLimit,
  feeMinor:p.feeMinor,feePayer:p.feePayer,feeBasis:p.feeBasis,reservationTtlMs:p.reservationTtlMs,maxDeadlineHorizonMs:p.maxDeadlineHorizonMs,nameLimit:p.nameLimit,maxEvents:p.maxEvents,allowDuplicateNames:p.allowDuplicateNames};
}
// A missing optional migration is not a zoned capability. When explicitly
// enabled, fail unavailable rather than silently falling back to UTC writes.
async function verifyEmptySchemaProbe(env,sql){
 try{
  const r=await stmt(env,sql).all();
  if(r?.success!==true||!Array.isArray(r.results)||r.results.length!==0)fail(503,'registration_draft_storage_unavailable');
 }catch{fail(503,'registration_draft_storage_unavailable');}
}
async function deadlineZoneAvailable(env){
 if(env.EVENT_REGISTRATION_DEADLINE_ZONE_LOCAL!=='true')return false;
 await verifyEmptySchemaProbe(env,'SELECT deadline_zone_contract,deadline_local_datetime,deadline_time_zone,deadline_offset_minutes FROM event_registration_offer_draft_versions LIMIT 0');
 return true;
}
const zoneKeys=['contract','localDateTime','timeZone','offsetMinutes','registrationDeadlineMs'];
function suppliedDeadlineZone(o){
 if(!keys(o.deadlineZone,zoneKeys)||!Number.isInteger(o.deadlineZone.offsetMinutes)||o.deadlineZone.registrationDeadlineMs!==o.registrationDeadlineMs)
  fail(400,'invalid_registration_deadline_zone');
 const resolved=resolveRegistrationDeadlineZone({localDateTime:o.deadlineZone.localDateTime,timeZone:o.deadlineZone.timeZone,offsetMinutes:o.deadlineZone.offsetMinutes});
 if(resolved.status!=='resolved'||!zoneKeys.every(k=>resolved.deadline[k]===o.deadlineZone[k]))fail(400,'invalid_registration_deadline_zone');
 return resolved.deadline;
}
function storedDeadlineZone(row){
 if(!row)return null;
 const fields=['deadline_zone_contract','deadline_local_datetime','deadline_time_zone','deadline_offset_minutes'];
 if(fields.every(k=>row[k]===undefined||row[k]===null))return null;
 if(fields.some(k=>row[k]===undefined||row[k]===null))fail(503,'registration_draft_storage_unavailable');
 const receipt={contract:row.deadline_zone_contract,localDateTime:row.deadline_local_datetime,timeZone:row.deadline_time_zone,
  offsetMinutes:row.deadline_offset_minutes,registrationDeadlineMs:row.registration_deadline_ms};
 const checked=inspectStoredRegistrationDeadlineZone({registrationDeadlineMs:row.registration_deadline_ms,deadlineZone:receipt});
 if(!['stored','rules-changed'].includes(checked.status))fail(503,'registration_draft_storage_unavailable');
 return {deadlineZone:checked.deadlineZone,deadlineZoneStatus:checked.status};
}
function draftDTO(row){
 if(!row)return null;
 return {version:row.version,state:row.state,configRef:row.config_ref,currency:row.currency,precision:row.precision,ticketMinor:row.ticket_minor,feeMinor:row.fee_minor,feePayer:row.fee_payer,feeBasis:row.fee_basis,capacity:row.capacity,quantityLimit:row.quantity_limit,reservationTtlMs:row.reservation_ttl_ms,registrationDeadlineMs:row.registration_deadline_ms,createdAt:row.created_at,...(storedDeadlineZone(row)??{})};
}
function result(o,p,row,zoned=false){
 return {eventKey:o.eventKey,state:'draft-disabled',available:true,registrationEnabled:false,configRef:p.configRef,limits:terms(p),version:row?.version??0,draft:draftDTO(row),...(zoned?{deadlineZoneAvailable:true}:{})};
}
function validateDraft(p,o,now){
 if(!positive(o.ticketMinor)||o.ticketMinor<p.minTicketMinor||o.ticketMinor>p.maxTicketMinor||
    !positive(o.capacity)||o.capacity>p.maxCapacity||o.capacity<p.quantityLimit||
    !time(o.registrationDeadlineMs)||o.registrationDeadlineMs<=now||o.registrationDeadlineMs-now>p.maxDeadlineHorizonMs)fail(400,'invalid_registration_draft_terms');
}
// Capability-only current verified own scope; no invented event key or
// stored draft/guest data. Missing optional schema is not an available tool.
export async function readEventRegistrationDraftCapabilities(env,o){
 requireScope(env,o,{needsEvent:false});await enforce(env,o);
 const p=await policy(o);
 await verifyEmptySchemaProbe(env,'SELECT invitation_id,owner_id,event_key,version,config_ref FROM event_registration_offer_draft_versions LIMIT 0');
 const zoned=await deadlineZoneAvailable(env);await enforce(env,o);
 return {available:true,state:'draft-disabled',registrationEnabled:false,configRef:p.configRef,limits:terms(p),...(zoned?{deadlineZoneAvailable:true}:{})};
}
export async function readEventRegistrationDraft(env,o){
 requireScope(env,o);await enforce(env,o);const p=await policy(o),zoned=await deadlineZoneAvailable(env),row=await head(env,o);await enforce(env,o);
 return result(o,p,row,zoned);
}
export async function saveEventRegistrationDraft(env,o){
 requireScope(env,o);await enforce(env,o);
 if(!keys(o,['request','ownerId','sessionId','invitationId','eventKey','readPolicy','configRef','expectedVersion','ticketMinor','capacity','registrationDeadlineMs',...(o.namedRegistration===true?['namedRegistration']:[]),...(Object.hasOwn(o,'deadlineZone')?['deadlineZone']:[])])||
    !ref(o.configRef)||!zero(o.expectedVersion)||o.expectedVersion===Number.MAX_SAFE_INTEGER)fail(400,'invalid_registration_draft_request');
 const p=await policy(o),zoned=await deadlineZoneAvailable(env);
 if(p.configRef!==o.configRef)fail(409,'registration_draft_configuration_changed');
 validateDraft(p,o,Date.now());
 const prev=await head(env,o);if((prev?.version??0)!==o.expectedVersion)fail(409,'registration_draft_version_changed');
 const existingZone=storedDeadlineZone(prev);
 if(!zoned&&(Object.hasOwn(o,'deadlineZone')||existingZone))fail(409,'registration_deadline_zone_unavailable');
 const zone=zoned?suppliedDeadlineZone(o):null;
 const latest=await policy(o);if(latest.configRef!==p.configRef)fail(409,'registration_draft_configuration_changed');
 validateDraft(latest,o,Date.now());
 const row=await stmt(env,`INSERT INTO event_registration_offer_draft_versions
  (invitation_id,owner_id,event_key,version,state,config_ref,policy_revision,policy_recorded_at,policy_observed_at,currency,precision,ticket_minor,fee_minor,fee_payer,fee_basis,capacity,quantity_limit,reservation_ttl_ms,registration_deadline_ms,created_at${zone?',deadline_zone_contract,deadline_local_datetime,deadline_time_zone,deadline_offset_minutes':''})
  SELECT ?,?,?,?,'draft-disabled',?,?,?,?,?,?,?,?,?,?,?,?,?,?,${clock}${zone?',?,?,?,?':''}
  WHERE ${ownerFence} AND ${sessionFence}${namedSQL(o)} AND ? > ${clock} AND ?-${clock}<=?
  AND COALESCE((SELECT max(v.version) FROM event_registration_offer_draft_versions v WHERE v.invitation_id=? AND v.owner_id=? AND v.event_key=?),0)=?
  RETURNING *`,o.invitationId,o.ownerId,o.eventKey,o.expectedVersion+1,latest.configRef,latest.revision,latest.recordedAt,latest.observedAt,latest.currency,latest.precision,o.ticketMinor,latest.feeMinor,latest.feePayer,latest.feeBasis,o.capacity,latest.quantityLimit,latest.reservationTtlMs,o.registrationDeadlineMs,...(zone?[zone.contract,zone.localDateTime,zone.timeZone,zone.offsetMinutes]:[]),
  ...scopeArgs(o),...namedArgs(o),o.registrationDeadlineMs,o.registrationDeadlineMs,latest.maxDeadlineHorizonMs,o.invitationId,o.ownerId,o.eventKey,o.expectedVersion).first();
 await enforce(env,o);
 if(!row)fail(409,'registration_draft_version_changed');
 return result(o,latest,row,zoned);
}
