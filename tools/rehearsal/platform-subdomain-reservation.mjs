// Isolated platform-subdomain reservation adapter. Reuses the existing
// rehearsal_alias_policy/event ledger and an actual disposable invitations
// table. No product import, HTTP route, real grant, DNS, R2 write or publisher.
// The trusted synthetic owner argument is NOT request data.
import {types} from 'node:util';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,96}$/.exec(v)?.[0]===v;
const publicId=v=>token(v)&&v.length>=16;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const label=v=>typeof v==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.exec(v)?.[0]===v&&!v.startsWith('xn--');
const unavailable=()=>({status:'unavailable'});
const notApplied=()=>({status:'not-applied'});
function exact(v,keys){
 if(!v||typeof v!=='object'||types.isProxy(v)||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v))||Reflect.ownKeys(v).length!==keys.length)return null;
 const out=Object.create(null);
 for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;out[k]=d.value}
 return out;
}
// Namespace is deterministic from a strictly synthetic two-label base;
// no caller-selected namespace or alternate base for one namespace.
export function platformSubdomainRehearsalNamespace(base){
 if(typeof base!=='string'||!base.endsWith('.test')||!label(base.slice(0,-5)))return null;
 return 'platform-host-'+base.slice(0,-5)+'-test';
}
function context(env,owner){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1!=='enabled'||
 !token(owner)||!env.DB?.withSession||!token(env.TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION))return null;
 const base=env.TEST_PLATFORM_SUBDOMAIN_BASE_HOST,namespace=platformSubdomainRehearsalNamespace(base);
 if(!namespace)return null;
 return {base,namespace,version:env.TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION,owner};
}
function slugForHost(host,base){
 if(typeof host!=='string'||!host.endsWith('.'+base))return null;
 const slug=host.slice(0,-base.length-1);return label(slug)?slug:null;
}
// The configured existing ledger policy is authoritative for reserved names.
// No inferred production reserved inventory or new rename/retention policy.
const policy=`p.namespace=? AND json_extract(p.policy_json,'$.version')=?
 AND json_extract(p.policy_json,'$.syntax')='lowercase-ascii-label'
 AND json_extract(p.policy_json,'$.retirement')='hold-no-reuse'
 AND json_extract(p.policy_json,'$.rename')='disabled'
 AND json_type(p.policy_json,'$.reserved')='array' AND json_array_length(p.policy_json,'$.reserved')>0`;
const owned=`i.id=? AND i.owner_id=? AND length(i.public_id) BETWEEN 16 AND 96
 AND i.public_id NOT GLOB '*[^A-Za-z0-9_-]*'`;
const policyBind=c=>[c.namespace,c.version];
const ownerBind=(id,c)=>[id,c.owner];
function receipt(c,row,expectedVerb){
 if(!row||!publicId(row.site_id)||!label(row.claim_slug)||!uuid(row.binding_id)||
 row.verb!==expectedVerb||(expectedVerb==='claim'?row.revision!==1:row.revision!==2))return null;
 return Object.freeze({schema:1,hostname:row.claim_slug+'.'+c.base,bindingId:row.binding_id,publicId:row.site_id,
  mappingVersion:row.revision,state:expectedVerb==='claim'?'reserved':'retired'});
}
// Advisory availability for the isolated current owner/eligible invitation.
// Not a claim, entitlement or approval: a concurrent reservation may win after
// this primary read. A blocked name never identifies another owner/public ID.
// Strict lowercase syntax is unchanged: no implicit case/Unicode normalization.
export async function checkLocalPlatformSubdomainAvailability(env,owner,input){
 const c=context(env,owner),q=exact(input,['invitationId','hostname']);
 if(!c||!q||!token(q.invitationId))return unavailable();
 const slug=slugForHost(q.hostname,c.base);
 if(!slug)return {status:'choose-another',reason:'invalid-name'};
 try{
  const row=await env.DB.withSession('first-primary').prepare(`SELECT CASE WHEN
   length(?) BETWEEN json_extract(p.policy_json,'$.minLength') AND json_extract(p.policy_json,'$.maxLength')
   AND NOT EXISTS (SELECT 1 FROM json_each(p.policy_json,'$.reserved') WHERE value=?)
   AND NOT EXISTS (SELECT 1 FROM rehearsal_alias_event WHERE namespace=p.namespace AND slug=?)
   THEN 1 ELSE 0 END AS available
   FROM rehearsal_alias_policy p JOIN invitations i ON ${owned}
   WHERE ${policy}
   AND NOT EXISTS(SELECT 1 FROM rehearsal_alias_event WHERE namespace=p.namespace AND site_id=i.public_id)`)
   .bind(slug,slug,slug,...ownerBind(q.invitationId,c),...policyBind(c)).first();
  // Missing current ownership/eligible invitation or exact policy is not a
  // name result. Reserved, already held (including retired), and out-of-policy
  // length are indistinguishable to avoid revealing claim/owner information.
  return row?.available===1?{status:'available'}:row?.available===0?{status:'choose-another',reason:'name-unavailable'}:unavailable();
 }catch{return unavailable()}
}

// This wrapper intentionally uses the existing ledger's unique namespace/slug,
// site/revision and request keys, adding the missing same-statement owner
// predicate and trusted public-ID selection. Never pass a client public ID.
export async function reserveLocalPlatformSubdomain(env,owner,input){
 const c=context(env,owner);if(!c)return unavailable();
 const q=exact(input,['invitationId','hostname','operationId']);
 const slug=q&&slugForHost(q.hostname,c.base);
 if(!q||!token(q.invitationId)||!uuid(q.operationId)||!slug)return notApplied();
 try{
  const s=env.DB.withSession('first-primary');
  const insert=s.prepare(`INSERT INTO rehearsal_alias_event(namespace,site_id,revision,request_id,verb,slug)
   SELECT p.namespace,i.public_id,1,?,'claim',?
   FROM rehearsal_alias_policy p JOIN invitations i ON ${owned}
   WHERE ${policy}
   AND length(?) BETWEEN json_extract(p.policy_json,'$.minLength') AND json_extract(p.policy_json,'$.maxLength')
   AND NOT EXISTS (SELECT 1 FROM json_each(p.policy_json,'$.reserved') WHERE value=?)
   AND NOT EXISTS(SELECT 1 FROM rehearsal_alias_event WHERE namespace=p.namespace AND site_id=i.public_id)
   ON CONFLICT DO NOTHING RETURNING request_id`).bind(q.operationId,slug,...ownerBind(q.invitationId,c),...policyBind(c),slug,slug);
  const read=s.prepare(`SELECT e.site_id,e.revision,e.verb,e.slug AS claim_slug,e.request_id AS binding_id
   FROM rehearsal_alias_event e JOIN rehearsal_alias_policy p ON p.namespace=e.namespace
   JOIN invitations i ON i.public_id=e.site_id
   WHERE ${owned} AND ${policy} AND e.request_id=? AND e.verb='claim'`)
   .bind(...ownerBind(q.invitationId,c),...policyBind(c),q.operationId);
  const [w,r]=await s.batch([insert,read]);
  if(!w.success||!r.success||w.results.length>1||r.results.length>1)return unavailable();
  const result=receipt(c,r.results[0],'claim');
  if(!result||result.hostname!==q.hostname||result.bindingId!==q.operationId)return notApplied();
  if(w.results.length===1&&w.results[0].request_id!==q.operationId)return unavailable();
  // Historical receipt, NOT proof of present availability. Read current below.
  return {status:'recorded',replayed:w.results.length===0,receipt:result};
 }catch{return unavailable()}
}
// Terminal local retirement. Does not delete a name, free it for another
// owner or emit a guest tombstone/withdrawal. No rename/transfer is implemented.
export async function retireLocalPlatformSubdomain(env,owner,input){
 const c=context(env,owner);if(!c)return unavailable();
 const q=exact(input,['invitationId','bindingId','expectedMappingVersion','operationId']);
 if(!q||!token(q.invitationId)||!uuid(q.bindingId)||q.expectedMappingVersion!==1||!uuid(q.operationId))return notApplied();
 try{
  const s=env.DB.withSession('first-primary');
  const insert=s.prepare(`INSERT INTO rehearsal_alias_event(namespace,site_id,revision,request_id,verb,slug)
   SELECT p.namespace,i.public_id,2,?,'retire',NULL
   FROM rehearsal_alias_policy p JOIN invitations i ON ${owned}
   JOIN rehearsal_alias_event claim ON claim.namespace=p.namespace AND claim.site_id=i.public_id AND claim.revision=1
   WHERE ${policy} AND claim.verb='claim' AND claim.request_id=?
   AND NOT EXISTS(SELECT 1 FROM rehearsal_alias_event WHERE namespace=p.namespace AND site_id=i.public_id AND revision>1)
   ON CONFLICT DO NOTHING RETURNING request_id`).bind(q.operationId,...ownerBind(q.invitationId,c),...policyBind(c),q.bindingId);
  const read=s.prepare(`SELECT e.site_id,e.revision,e.verb,claim.slug AS claim_slug,claim.request_id AS binding_id
   FROM rehearsal_alias_event e JOIN rehearsal_alias_policy p ON p.namespace=e.namespace
   JOIN invitations i ON i.public_id=e.site_id
   JOIN rehearsal_alias_event claim ON claim.namespace=e.namespace AND claim.site_id=e.site_id AND claim.revision=1
   WHERE ${owned} AND ${policy} AND e.request_id=? AND e.verb='retire' AND claim.verb='claim'`)
   .bind(...ownerBind(q.invitationId,c),...policyBind(c),q.operationId);
  const [w,r]=await s.batch([insert,read]);
  if(!w.success||!r.success||w.results.length>1||r.results.length>1)return unavailable();
  const result=receipt(c,r.results[0],'retire');
  if(!result||result.bindingId!==q.bindingId)return notApplied();
  if(w.results.length===1&&w.results[0].request_id!==q.operationId)return unavailable();
  return {status:'recorded',replayed:w.results.length===0,receipt:result};
 }catch{return unavailable()}
}
// Exact owner-only current private state, not public availability. No active
// state, publicationGeneration, access revision or expiry is manufactured.
export async function readLocalPlatformSubdomain(env,owner,input){
 const c=context(env,owner),q=exact(input,['invitationId']);
 if(!c||!q||!token(q.invitationId))return unavailable();
 try{
  const row=await env.DB.withSession('first-primary').prepare(`SELECT e.site_id,e.revision,e.verb,claim.slug AS claim_slug,claim.request_id AS binding_id
   FROM rehearsal_alias_event e JOIN rehearsal_alias_policy p ON p.namespace=e.namespace
   JOIN invitations i ON i.public_id=e.site_id
   JOIN rehearsal_alias_event claim ON claim.namespace=e.namespace AND claim.site_id=e.site_id AND claim.revision=1
   WHERE ${owned} AND ${policy} AND claim.verb='claim' ORDER BY e.revision DESC LIMIT 1`)
   .bind(...ownerBind(q.invitationId,c),...policyBind(c)).first();
  const result=receipt(c,row,row?.verb==='claim'?'claim':'retire');
  return result?{status:'current',reservation:result}:unavailable();
 }catch{return unavailable()}
}
