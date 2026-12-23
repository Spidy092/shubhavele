// Private fixture receipt adapter: reads existence/transition fields, never scans or
// selects names, email, phone, URLs, sessions or images. No event writes to app DB.
import {DatabaseSync} from 'node:sqlite';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const stamp=x=>Number.isSafeInteger(x)&&x>0;
const states={signup_confirmed:'account_created',publish_confirmed:'invitation_published',purchase_confirmed:'captured'};
// Immutable binding is generated at an approved server transition: tenant,
// consent generation, surrogate eventKey and receipt are never taken from the browser.
// Caller enforces one canonical binding per actual signup/payment/publication generation.
export function openSyntheticMilestoneSource({applicationDb,allowedTenants,resolveBinding,readVerifiedSandboxPurchase}) {
 if(!Array.isArray(allowedTenants)||!allowedTenants.length||!allowedTenants.every(uuid)||typeof resolveBinding!=='function')
  throw TypeError('synthetic authorities required');
 const tenants=new Set(allowedTenants),db=new DatabaseSync(applicationDb,{readOnly:true});
 const signup=db.prepare('SELECT 1 FROM "user" WHERE id=? AND createdAt=? AND emailVerified=1');
 const live=db.prepare(`SELECT 1 FROM publication_live l
   JOIN invitations i ON i.id=l.invitation_id AND i.public_id=l.public_id
   JOIN publication_jobs j ON j.invitation_id=l.invitation_id AND j.generation=l.generation AND j.revision_id=l.revision_id
   JOIN revisions r ON r.id=l.revision_id AND r.invitation_id=l.invitation_id
   WHERE l.invitation_id=? AND i.owner_id=? AND l.generation=? AND l.revision_id=? AND l.observed_at=?
     AND l.kind='live' AND (l.expires_at IS NULL OR l.expires_at>l.observed_at)
     AND j.kind='live' AND j.work_state='done' AND j.finished_at IS NOT NULL`);
 return {close:()=>db.close(),read(tenant,conversionRef,name) {
  if(!tenants.has(tenant)||!uuid(conversionRef)||!Object.hasOwn(states,name))return null;
  const b=resolveBinding(tenant,conversionRef,name);
  if(!b||b.tenant!==tenant||b.conversionRef!==conversionRef||b.name!==name||b.environment!=='synthetic'||b.channel!=='direct'||
    !uuid(b.eventKey)||!uuid(b.consentRef)||!stamp(b.consentRevision)||!stamp(b.eventTime)||
    typeof b.noticeVersion!=='string'||!/^fixture-notice-[a-z0-9-]{1,40}$/.test(b.noticeVersion))return null;
  if(name==='signup_confirmed'){
    if(typeof b.accountId!=='string'||!signup.get(b.accountId,b.eventTime))return null;
  }else if(name==='publish_confirmed'){
    if(typeof b.invitationId!=='string'||typeof b.accountId!=='string'||typeof b.revisionId!=='string'||!stamp(b.generation)||
      !live.get(b.invitationId,b.accountId,b.generation,b.revisionId,b.eventTime))return null;
  }else{
    // Delegate to separate QA-verified sandbox capture + entitlement reader.
    if(typeof readVerifiedSandboxPurchase!=='function')return null;
    const p=readVerifiedSandboxPurchase(tenant,conversionRef);
    if(!p||p.name!==name||p.surface!=='server_billing'||p.tenant!==tenant||p.eventKey!==b.eventKey||
     p.consentRef!==b.consentRef||p.consentRevision!==b.consentRevision||p.noticeVersion!==b.noticeVersion||p.eventTime!==b.eventTime)return null;
  }
  return {tenant,eventKey:b.eventKey,conversionRef,consentRef:b.consentRef,consentRevision:b.consentRevision,
    noticeVersion:b.noticeVersion,name,state:states[name],independentlyVerified:true,channel:'direct',environment:'synthetic'};
 }};
}
