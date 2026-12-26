// Read-only owner engineering observation. Configured access metadata is NOT
// proof that the public delivery, aliases, media or caches enforce protection.
// No credentials, guest session, access writer or route exists in this module.
import {getPublicationStatus,liveKey} from './publication.mjs';

export const PASSWORD_UNLOCK_TTL_SETTING='privacy.password_unlock_ttl_ms';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const PUBLIC=/^[A-Za-z0-9_-]{16,96}$/;
const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const ttl=v=>positive(v)&&v<=86400000;
const exact=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&
 Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value')));
const unavailable=()=>Object.freeze({state:'unavailable',deliveryProven:false});
const same=(a,b)=>Boolean(a&&b&&JSON.stringify(a)===JSON.stringify(b));
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();

export function normalizePrivacyUnlockPolicy(snapshot,{requestReceivedAt,now}={}){
 if(!time(requestReceivedAt)||!time(now)||requestReceivedAt>now||!exact(snapshot,['observedAt','rows'])||
  !time(snapshot.observedAt)||snapshot.observedAt<requestReceivedAt||snapshot.observedAt>now||!Array.isArray(snapshot.rows)||snapshot.rows.length!==1)return null;
 const row=snapshot.rows[0];
 if(!exact(row,['key','value','revision','recordedAt'])||row.key!==PASSWORD_UNLOCK_TTL_SETTING||!ttl(row.value)||
  !positive(row.revision)||!time(row.recordedAt)||row.recordedAt>snapshot.observedAt)return null;
 // Shape does not prove a trusted publisher. The caller supplies the exact
 // current public-value observation. No fallback 1h/default is inferred.
 return Object.freeze({configuredUnlockTtlMs:row.value,revision:row.revision,recordedAt:row.recordedAt});
}
function localEnabled(env,o){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.CUSTOMER_PRIVACY_READINESS_LOCAL!=='true'||
  !env.DB?.prepare||!env.INVITATION_ACCESS_DB?.prepare||env.DB===env.INVITATION_ACCESS_DB||!env.PUBLISHED_HTML?.head||
  !opaque(o?.ownerId)||!opaque(o?.sessionId)||typeof o?.invitationId!=='string'||!UUID.test(o.invitationId)||typeof o?.readPolicy!=='function')return false;
 try{const u=new URL(env.APP_ORIGIN);return u.origin===env.APP_ORIGIN&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)&&
  new URL(o.request.url).origin===u.origin&&o.request.method==='GET'&&!new URL(o.request.url).search&&o.request.headers.get('sec-fetch-site')!=='cross-site';}catch{return false;}
}
async function source(env,o){
 const row=await first(env.DB,`SELECT i.id,i.public_id,i.owner_id,l.generation,l.revision_id,l.kind,l.expires_at
 FROM invitations i JOIN publication_live l ON l.invitation_id=i.id AND l.public_id=i.public_id
 WHERE i.id=? AND i.owner_id=? AND ${sessionFence}`,o.invitationId,o.ownerId,o.sessionId,o.ownerId);
 if(!row||row.id!==o.invitationId||row.owner_id!==o.ownerId||!PUBLIC.test(row.public_id)||!positive(row.generation)||
  !opaque(row.revision_id)||row.kind!=='live'||!(row.expires_at===null||(time(row.expires_at)&&row.expires_at>Date.now())))return null;
 return Object.freeze({id:row.id,publicId:row.public_id,ownerId:row.owner_id,generation:row.generation,revisionId:row.revision_id,expiresAt:row.expires_at});
}
async function observed(env,o){
 const own=await source(env,o);if(!own)return null;
 // Existing owner publication read validates R2 metadata and known recovery
 // uncertainty. A pending generation is not a stable readiness observation.
 const status=await getPublicationStatus(env,{ownerId:o.ownerId,invitationId:o.invitationId});
 if(status.state!=='live'||status.publicId!==own.publicId||status.liveGeneration!==own.generation||
  (status.hostingExpiresAt??null)!==own.expiresAt||status.pending!==null)return null;
 // getPublicationStatus exposes no revision/digest. Match a second HEAD to
 // the exact observed D1 revision and expiry; never read body or public media.
 const object=await env.PUBLISHED_HTML.head(liveKey(own.publicId)),meta=object?.customMetadata;
 const expiry=meta?.expiresAt==null?null:Number(meta.expiresAt);
 const etag=object?.httpEtag||object?.etag;
 if(!meta||meta.publicId!==own.publicId||meta.kind!=='live'||String(own.generation)!==meta.generation||
  meta.revisionId!==own.revisionId||expiry!==own.expiresAt||!/^[a-f0-9]{64}$/.test(meta.sha256??'')||typeof etag!=='string'||!etag)return null;
 // Explicit narrow projection: never select salts/hashes or guest sessions.
 const access=await first(env.INVITATION_ACCESS_DB,`SELECT public_id,access_revision,publication_generation,mode,expires_ms,session_ttl_ms
 FROM controlled_invitation_access WHERE public_id=?`,own.publicId);
 if(!access||access.public_id!==own.publicId||!positive(access.access_revision)||access.publication_generation!==own.generation||
  access.expires_ms!==own.expiresAt||!['link','password'].includes(access.mode)||
  (access.mode==='password'?!ttl(access.session_ttl_ms):access.session_ttl_ms!==null))return null;
 if(!same(own,await source(env,o)))return null;
 return Object.freeze({own,access:Object.freeze({revision:access.access_revision,mode:access.mode,recordedUnlockTtlMs:access.session_ttl_ms}),digest:meta.sha256,etag});
}
async function policy(o){
 const requestReceivedAt=Date.now(),snapshot=await o.readPolicy({requestReceivedAt});
 return normalizePrivacyUnlockPolicy(snapshot,{requestReceivedAt,now:Date.now()});
}
export async function readInvitationPrivacyReadiness(env,o){
 if(!localEnabled(env,o))return unavailable();
 try{
  const before=await observed(env,o);if(!before)return unavailable();
  const p=await policy(o);if(!p)return unavailable();
  const after=await observed(env,o);if(!same(before,after))return unavailable();
  const p2=await policy(o);if(!same(p,p2))return unavailable();
  // End with the exact current owner/publication/access observation. These
  // cross-store observations are NOT an atomic authorization/future toggle.
  const final=await observed(env,o);if(!same(after,final))return unavailable();
  if(final.own.expiresAt!==null&&final.own.expiresAt<=Date.now())return unavailable();
  return Object.freeze({state:'configured-record-only',deliveryProven:false,mode:final.access.mode,
   accessRevision:final.access.revision,publicationGeneration:final.own.generation,expiresAt:final.own.expiresAt,
   recordedUnlockTtlMs:final.access.recordedUnlockTtlMs,configuredUnlockTtlMs:p2.configuredUnlockTtlMs,
   ttlPolicyMatches:final.access.mode==='password'?final.access.recordedUnlockTtlMs===p2.configuredUnlockTtlMs:null});
 }catch{return unavailable();}
}
