// Local-only Customer owner reservation readback. No mounted route,
// no DNS, claim/retire/rename command, publication, payment or guest authority.
// Existing rehearsal namespace is explicitly synthetic; no actual host.
import {getIdentity,handleAuth} from './auth.mjs';
import {readLocalPlatformSubdomain,platformSubdomainRehearsalNamespace} from '../../tools/rehearsal/platform-subdomain-reservation.mjs';
const unavailable=()=>({state:'unavailable'});
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
export function customerAliasReadbackLocalEnabled(env,req){
 try{return env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEAM_TEST_ONLY!=='true'&&
 env.TEST_CUSTOMER_ALIAS_READBACK_LOCAL==='local-v1'&&env.TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1==='enabled'&&
 typeof env.DB?.withSession==='function'&&/^https:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(env.APP_ORIGIN)&&
 req.method==='GET'&&new URL(req.url).origin===env.APP_ORIGIN&&!new URL(req.url).search&&
 req.headers.get('sec-fetch-site')!=='cross-site'&&(!req.headers.has('origin')||req.headers.get('origin')===env.APP_ORIGIN);}
 catch{return false;}
}
async function nativeOwner(req,env,ctx){
 const identity=await getIdentity(req,env);
 if(!identity?.emailVerified||req.headers.get('x-invitation-context')!==encodeURIComponent(identity.id))return null;
 const response=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:req.headers.get('cookie')||''}}),env,ctx);
 if(response.status!==200)return null;
 const value=await response.json();
 if(value?.user?.emailVerified!==true||value.user.id!==identity.id||value.session?.userId!==identity.id||
  typeof value.session.id!=='string'||!Number.isFinite(Date.parse(value.session.expiresAt))||Date.parse(value.session.expiresAt)<=Date.now())return null;
 return {ownerId:identity.id,sessionId:value.session.id};
}
export async function readLocalCustomerAliasStatus(req,env,ctx,invitationId){
 try{
  if(!customerAliasReadbackLocalEnabled(env,req)||typeof invitationId!=='string'||!UUID.test(invitationId))return unavailable();
  const base=env.TEST_PLATFORM_SUBDOMAIN_BASE_HOST,namespace=platformSubdomainRehearsalNamespace(base);
  if(!namespace)return unavailable();
  const owner=await nativeOwner(req,env,ctx);if(!owner)return unavailable();
  const found=await readLocalPlatformSubdomain(env,owner.ownerId,{invitationId});
  if(!exact(found,['status','reservation'])||found.status!=='current')return unavailable();
  const r=found.reservation;
  if(!exact(r,['schema','hostname','bindingId','publicId','mappingVersion','state'])||r.schema!==1||
   !['reserved','retired'].includes(r.state)||r.mappingVersion!==(r.state==='reserved'?1:2)||
   typeof r.hostname!=='string'||!r.hostname.endsWith('.'+base)||!UUID.test(r.bindingId??''))return unavailable();
  const label=r.hostname.slice(0,-base.length-1);
  if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)||label.startsWith('xn--'))return unavailable();
  // The existing helper has already applied its exact synthetic policy.
  // This final same primary D1 statement reasserts that receipt is STILL the
  // exact current local owner/session and latest reservation under that policy.
  // No requested name, holder identity or stable public path is disclosed.
  const matched=await env.DB.withSession('first-primary').prepare(`SELECT 1 AS ok
   FROM invitations i JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
   JOIN rehearsal_alias_policy p ON p.namespace=?
   JOIN rehearsal_alias_event claim ON claim.namespace=p.namespace AND claim.site_id=i.public_id AND claim.revision=1
   JOIN rehearsal_alias_event latest ON latest.namespace=p.namespace AND latest.site_id=i.public_id
   WHERE i.id=? AND i.owner_id=? AND s.id=? AND u.emailVerified=1
    AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt
      ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock}
    AND i.public_id=? AND json_extract(p.policy_json,'$.version')=?
    AND json_extract(p.policy_json,'$.syntax')='lowercase-ascii-label'
    AND json_extract(p.policy_json,'$.retirement')='hold-no-reuse'
    AND json_extract(p.policy_json,'$.rename')='disabled'
    AND json_type(p.policy_json,'$.reserved')='array' AND json_array_length(p.policy_json,'$.reserved')>0
    AND claim.verb='claim' AND claim.slug=? AND claim.request_id=? AND latest.revision=? AND latest.verb=?
    AND NOT EXISTS(SELECT 1 FROM rehearsal_alias_event newer WHERE newer.namespace=p.namespace AND newer.site_id=i.public_id AND newer.revision>latest.revision)`)
   .bind(namespace,invitationId,owner.ownerId,owner.sessionId,r.publicId,env.TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION,label,r.bindingId,r.mappingVersion,r.state==='reserved'?'claim':'retire').first();
  if(matched?.ok!==1||!customerAliasReadbackLocalEnabled(env,req))return unavailable();
  // Hostname is a text-only reservation status. It is never a clickable URL
  // or a replacement for the stable opaque published invitation link.
  return {contract:'local-customer-alias-readback/v1',state:r.state,hostname:r.hostname,mappingVersion:r.mappingVersion};
 }catch{return unavailable();}
}
