// NONSHIPPING local evidence only. No route, send, recipient, renewal or grant.
// Reuses the actual publication status verifier, existing intent table/planner.
// Same current owner is audit scope, never payer/custody/recipient authority.
import {getPublicationStatus,liveKey} from '../../workers/application/publication.mjs';
import {planHostingReminders} from '../../workers/application/hosting-lifecycle.mjs';
const unavailable=()=>({status:'unavailable',planned:null,inserted:null});
const disabled=()=>({status:'disabled',planned:0,inserted:0});
const gated=e=>e?.APP_ENV==='development'&&e.AUTH_LOCAL_DEV==='true'&&e.TEAM_TEST_ONLY!=='true'&&
 e.TEST_HOSTING_SOLD_ORDER_CARRIER==='enabled'&&e.TEST_HOSTING_CALENDAR_WITHDRAWAL==='local-v1'&&
 e.TEST_HOSTING_CALENDAR_FIXED_BRIDGE==='local-v1'&&e.TEST_HOSTING_CALENDAR_FIRST_EMITTER==='local-v1'&&
 e.TEST_HOSTING_CALENDAR_GUEST_GRACE==='local-v1'&&e.TEST_HOSTING_CALENDAR_REMINDER_INTENTS==='local-v1'&&
 /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(e.APP_ORIGIN||'');
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[^A-Za-z0-9_.:-]/.test(v);
const clock=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const fields=['invitation_id','public_id','owner_id','generation','revision_id','expires_at','observed_at','order_id',
 'paid_at','granted_at','order_created_at','amount_paisa','currency','offer_id','offer_version','paid_revision_id',
 'sold_json','target_json','activation_json','receipt_json','capture_verified_at'];
const where=fields.map(k=>'t.'+k+'=?').join(' AND ');
const eligible='t.observed_at<=? AND t.granted_at<=? AND t.paid_at<=? AND t.capture_verified_at<=?';
const args=(t,c)=>[...fields.map(k=>t[k]),c.nowMs,c.nowMs,c.nowMs,c.nowMs];
function config(input){
 if(!id(input.invitationId)||!id(input.ownerId)||!clock(input.nowMs)||
  !Array.isArray(input.reminderOffsetsDays)||input.reminderOffsetsDays.length>366||
  input.reminderOffsetsDays.some(v=>!Number.isSafeInteger(v)||v<0||v>365)||
  !Array.isArray(input.boundaryNotices)||input.boundaryNotices.length>2||
  input.boundaryNotices.some(v=>!['grace-entered','grace-expired'].includes(v)))throw new RangeError('explicit local reminder configuration required');
 return {...input,reminderOffsetsDays:[...new Set(input.reminderOffsetsDays)],boundaryNotices:new Set(input.boundaryNotices)};
}
function sameObject(a,b,t){
 const m=a?.customMetadata,n=b?.customMetadata;
 return a&&b&&typeof a.version==='string'&&a.version.length>0&&a.version===b.version&&a.httpEtag===b.httpEtag&&
  m?.kind==='calendar-grace-live-v1'&&n?.kind===m.kind&&m.publicId===t.public_id&&m.generation===String(t.generation)&&
  m.revisionId===t.revision_id&&m.expiresAt===String(t.expires_at)&&
  m.guestAccessEndsAt===String(t.expires_at+15*86400000)&&m.graceDays==='15'&&m.policyRevision==='owner-8299948189';
}
async function scope(env,c){
 const db=env.DB;
 const t=await db.prepare('SELECT * FROM local_calendar_reminder_current_terms t WHERE t.invitation_id=? AND t.owner_id=? AND '+eligible)
  .bind(c.invitationId,c.ownerId,c.nowMs,c.nowMs,c.nowMs,c.nowMs).first();
 if(!t||fields.some(k=>t[k]===null||t[k]===undefined))return null;
 const key=liveKey(t.public_id),before=await env.PUBLISHED_HTML.head(key);
 // This is the existing implementation's original paid/capture/pin/activation/raw
 // receipt verification plus canonical current R2 body and corresponding job.
 const status=await getPublicationStatus(env,{invitationId:c.invitationId,ownerId:c.ownerId});
 const after=await env.PUBLISHED_HTML.head(key),v=status.hostingGuestAccess;
 if(!sameObject(before,after,t)||status.pending||status.liveGeneration!==t.generation||
  status.hostingExpiresAt!==t.expires_at||v?.contract!=='hosting-guest-access/v1'||
  v.paidTermEndsAtMs!==t.expires_at||v.guestAccessEndsAtMs!==t.expires_at+15*86400000||v.graceDays!==15||
  !clock(v.observedAtMs)||c.nowMs<v.observedAtMs||!['active','grace','expired'].includes(v.phase))return null;
 const kinds=planHostingReminders({invitationId:t.invitation_id,expiresAtMs:t.expires_at,graceDays:v.graceDays,
  nowMs:c.nowMs,reminderOffsetsDays:c.reminderOffsetsDays}).map(x=>x.kind)
  .filter(k=>k.startsWith('pre-expiry-')||c.boundaryNotices.has(k));
 return {t,kinds,key,after};
}
async function still(env,s,c){
  const head=await env.PUBLISHED_HTML.head(s.key);
  if(!sameObject(s.after,head,s.t))return false;
  return (await env.DB.prepare('SELECT 1 AS valid FROM local_calendar_reminder_current_terms t WHERE '+where+' AND '+eligible)
   .bind(...args(s.t,c)).first())?.valid===1;
}
export async function queueLocalCalendarReminderIntents(env,input={}){
 if(!gated(env)||input.enabled!==true)return disabled();
 const c=config(input);
 try{
  const s=await scope(env,c);if(!s)return unavailable();
  if(!s.kinds.length)return await still(env,s,c)?{status:'ready',planned:0,inserted:0}:unavailable();
  // Native statement rechecks every original receipt byte, current owner,
  // exact observed job and no newer job through the fixture view. R2 itself
  // is not transactional with D1. No delivery is inferred from this insert.
  const r=await env.DB.prepare(`INSERT INTO hosting_reminder_intents
   (invitation_id,order_id,expires_at,kind,owner_id_at_plan,generation_at_plan,planned_at)
   SELECT t.invitation_id,t.order_id,t.expires_at,k.value,t.owner_id,t.generation,?
   FROM local_calendar_reminder_current_terms t CROSS JOIN json_each(?) k
   WHERE ${where} AND ${eligible}
   ON CONFLICT(invitation_id,order_id,expires_at,kind) DO NOTHING`)
   .bind(c.nowMs,JSON.stringify(s.kinds),...args(s.t,c)).run();
  return await still(env,s,c)?{status:'ready',planned:s.kinds.length,inserted:r.meta.changes}:unavailable();
 }catch{return unavailable();} // uncertain write is never called undelivered; readback can recover exact keys
}
export async function readLocalCalendarReminderIntents(env,input={}){
 if(!gated(env)||input.enabled!==true)return {status:'disabled',intents:[]};
 const c=config(input);
 try{
  const s=await scope(env,c);if(!s)return {status:'unavailable',intents:[]};
  if(!s.kinds.length)return await still(env,s,c)?{status:'ready',intents:[]}:{status:'unavailable',intents:[]};
  const {results}=await env.DB.prepare(`SELECT q.invitation_id AS invitationId,q.order_id AS orderId,
   q.expires_at AS expiresAtMs,q.kind,q.owner_id_at_plan AS ownerIdAtPlan,
   q.generation_at_plan AS generationAtPlan,q.planned_at AS plannedAtMs
   FROM local_calendar_reminder_current_terms t JOIN hosting_reminder_intents q
   ON q.invitation_id=t.invitation_id AND q.order_id=t.order_id AND q.expires_at=t.expires_at
   AND q.owner_id_at_plan=t.owner_id
   WHERE ${where} AND ${eligible}
   AND q.planned_at<=? AND q.kind IN (SELECT value FROM json_each(?)) ORDER BY q.kind`)
   .bind(...args(s.t,c),c.nowMs,JSON.stringify(s.kinds)).all();
  return await still(env,s,c)?{status:'ready',intents:results}:{status:'unavailable',intents:[]};
 }catch{return {status:'unavailable',intents:[]};}
}
