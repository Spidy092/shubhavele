// Owner-only RSVP aggregate rehearsal, deliberately unmounted. The default resolver uses
// the current D1/R2 publication. The disclosure policy must be a real server-owned current D07/D10 decision.
// A verified session/DB row alone is not consent or permission to disclose data.
import {resolveRsvpOwnerSession,currentRsvpAggregateScope} from './rsvp.mjs';

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const KEY=/^[A-Za-z0-9_-]{1,100}$/;
const ref=x=>typeof x==='string'&&x.length>0&&x.length<=128&&/^[A-Za-z0-9_.:-]+$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const positive=x=>integer(x)&&x>0;
const exact=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(','));
const unavailable=()=>({state:'unavailable',visits:'off'});
const scopeKeys=['siteId','publicId','ownerId','generation','revisionId'];
const policyKeys=['state','scope','eventId','eventVersion','consentRevision','retentionRevision','suppressionRevision'];
const sameScope=(a,b)=>exact(a,scopeKeys)&&exact(b,scopeKeys)&&scopeKeys.every(k=>a[k]===b[k]);
const validScope=(v,siteId,ownerId)=>exact(v,scopeKeys)&&v.siteId===siteId&&v.ownerId===ownerId&&UUID.test(v.siteId)&&UUID.test(v.publicId)&&UUID.test(v.revisionId)&&positive(v.generation);
const samePolicy=(a,b)=>exact(a,policyKeys)&&exact(b,policyKeys)&&sameScope(a.scope,b.scope)&&policyKeys.filter(k=>k!=='scope').every(k=>a[k]===b[k]);
function allowed(v,scope,eventId,eventVersion){
 return exact(v,policyKeys)&&v.state==='allowed'&&sameScope(v.scope,scope)&&v.eventId===eventId&&v.eventVersion===eventVersion&&
  ref(v.consentRevision)&&ref(v.retentionRevision)&&ref(v.suppressionRevision);
}
function localEnabled(request,env){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.RSVP_PILOT!=='enabled'||env.RSVP_OWNER_AGGREGATE_LOCAL!=='enabled'||!env.DB)return false;
 try{const u=new URL(request.url),configured=new URL(env.APP_ORIGIN);
  return configured.origin===env.APP_ORIGIN&&configured.protocol==='https:'&&['localhost','127.0.0.1','[::1]'].includes(configured.hostname)&&
    u.origin===configured.origin&&request.method==='GET'&&!u.search&&!u.hash&&request.headers.get('sec-fetch-site')!=='cross-site';
 }catch{return false;}
}
const live="(CASE typeof(ss.expiresAt) WHEN 'integer' THEN ss.expiresAt WHEN 'text' THEN CAST(unixepoch(ss.expiresAt,'subsec')*1000 AS INTEGER) ELSE 0 END)>CAST(unixepoch('subsec')*1000 AS INTEGER)";
const scopedEvent=`SELECT p.site_id,p.generation,p.revision_id,e.event_key,e.version
 FROM rsvp_available_publications p
 JOIN rsvp_site_scopes sc ON sc.site_id=p.site_id AND sc.generation=p.generation AND sc.revision_id=p.revision_id AND sc.owner_id=p.owner_id
 JOIN rsvp_event_heads e ON e.site_id=p.site_id AND e.generation=p.generation AND e.revision_id=p.revision_id
 JOIN "user" u ON u.id=p.owner_id AND u.emailVerified=1
 JOIN "session" ss ON ss.userId=u.id
 WHERE p.site_id=? AND p.public_id=? AND p.owner_id=? AND p.generation=? AND p.revision_id=? AND ss.id=? AND ${live}
 AND e.event_key=? AND e.enabled=1`;
const params=(p,actor,eventId)=>[p.siteId,p.publicId,p.ownerId,p.generation,p.revisionId,actor.sessionId,eventId];
const eventVersion=async(env,p,actor,eventId)=>(await env.DB.prepare(scopedEvent).bind(...params(p,actor,eventId)).first())?.version;
// SQL reads only status/headcount in the aggregate. Latest response must match
// current config AND grant; revoked households/grants excluded. Bearer token
// expiry is not consent withdrawal and does not cancel a previously accepted
// RSVP; the separate disclosure policy must enforce privacy/retention.
// Current responses are not rsvp_capacity_usage, which deliberately reserves earlier places.
// The separate reservedHeadcount is the exact canonical capacity view sum,
// not inferred current attendance or a unique guest count.
const aggregateSQL=`WITH selected AS (${scopedEvent}), valid AS (
 SELECT r.status,r.headcount FROM selected s
 JOIN rsvp_response_heads r ON r.site_id=s.site_id AND r.generation=s.generation AND r.event_key=s.event_key AND r.config_version=s.version
 JOIN rsvp_households h ON h.site_id=s.site_id AND h.generation=s.generation AND h.revision_id=s.revision_id AND h.household_id=r.household_id AND h.active=1
 JOIN rsvp_grant_heads g ON g.site_id=s.site_id AND g.generation=s.generation AND g.event_key=s.event_key AND g.household_id=r.household_id AND g.version=r.grant_version AND g.active=1
 )
 SELECT s.version AS eventVersion,COUNT(v.status) AS submittedHouseholds,
 COALESCE(SUM(CASE WHEN v.status='attending' THEN 1 ELSE 0 END),0) AS attendingHouseholds,
 COALESCE(SUM(CASE WHEN v.status='declined' THEN 1 ELSE 0 END),0) AS declinedHouseholds,
 COALESCE(SUM(CASE WHEN v.status='cancelled' THEN 1 ELSE 0 END),0) AS cancelledHouseholds,
 COALESCE(SUM(CASE WHEN v.status='attending' THEN v.headcount ELSE 0 END),0) AS attendingHeadcount,
 (SELECT COALESCE(SUM(c.headcount),0) FROM rsvp_capacity_usage c
   JOIN selected x ON x.site_id=c.site_id AND x.generation=c.generation AND x.event_key=c.event_key) AS reservedHeadcount
 FROM selected s LEFT JOIN valid v ON 1=1 GROUP BY s.version`;
const countKeys=['submittedHouseholds','attendingHouseholds','declinedHouseholds','cancelledHouseholds','attendingHeadcount','reservedHeadcount'];
const validCounts=(v,version)=>exact(v,['eventVersion',...countKeys])&&v.eventVersion===version&&countKeys.every(k=>integer(v[k]))&&
 v.submittedHouseholds===v.attendingHouseholds+v.declinedHouseholds+v.cancelledHouseholds&&v.attendingHeadcount>=v.attendingHouseholds&&v.reservedHeadcount>=v.attendingHeadcount;
const countsEqual=(a,b)=>a.eventVersion===b.eventVersion&&countKeys.every(k=>a[k]===b[k]);
const readCounts=(env,p,actor,eventId)=>env.DB.prepare(aggregateSQL).bind(...params(p,actor,eventId)).first();

/**
 * Internal local-only reader; no public handler, no stored counters, no grants.
 * resolveCurrentPublication({request,env,siteId,actor}) returns the exact scope
 * only upon existing current-publication authority. readDisclosurePolicy receives
 * scope, event id/version, candidate (null before counting, aggregate-only later).
 * It must check current consent, retention, withdrawal and suppression for the
 * whole disclosed response set; no per-guest metadata is supplied here.
 * The second decision must allow the exact candidate under the same policy revisions.
 * Future live use additionally needs an integrated atomic privacy revocation fence;
 * this rehearsal cannot establish production policy/authority or concurrent R2 atomicity.
 */
export async function readOwnerRsvpAggregate(request,env,{siteId,eventId,resolveCurrentPublication=currentRsvpAggregateScope,readDisclosurePolicy}={}){
 if(!localEnabled(request,env)||typeof siteId!=='string'||!UUID.test(siteId)||typeof eventId!=='string'||!KEY.test(eventId)||
    typeof resolveCurrentPublication!=='function'||typeof readDisclosurePolicy!=='function')return unavailable();
 try{
  const actor=await resolveRsvpOwnerSession(request,env);if(!actor)return unavailable();
  const scope=await resolveCurrentPublication({request,env,siteId,actor});
  if(!validScope(scope,siteId,actor.id))return unavailable();
  // Clone and freeze trusted data, so callback mutation cannot change our fence.
  const current=Object.freeze({...scope});
  const version=await eventVersion(env,current,actor,eventId);if(!positive(version))return unavailable();
  const policyInput=Object.freeze({scope:current,eventId,eventVersion:version});
  const initial=await readDisclosurePolicy({...policyInput,candidate:null});
  if(!allowed(initial,current,eventId,version))return unavailable();
  const initialPolicy=Object.freeze({...initial,scope:current});
  const first=await readCounts(env,current,actor,eventId);if(!validCounts(first,version))return unavailable();
  const candidate=Object.freeze(Object.fromEntries(countKeys.map(k=>[k,first[k]])));
  const nextScope=await resolveCurrentPublication({request,env,siteId,actor});
  if(!sameScope(nextScope,current))return unavailable();
  const decision=await readDisclosurePolicy({...policyInput,candidate});
  if(!allowed(decision,current,eventId,version)||!samePolicy(decision,initialPolicy))return unavailable();
  // Recheck the same current publication after the final disclosure decision.
  // The following D1 read remains the final session/count fence; these stores are not atomic.
  if(!sameScope(await resolveCurrentPublication({request,env,siteId,actor}),current))return unavailable();
  const final=await readCounts(env,current,actor,eventId);
  if(!validCounts(final,version)||!countsEqual(first,final))return unavailable();
  return {state:'available',eventId,eventVersion:version,counts:candidate,visits:'off'};
 }catch{return unavailable();}
}
