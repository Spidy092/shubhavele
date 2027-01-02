// Production Google access is an explicit owner pilot, never a side-effect of adding credentials.
const primary = 'https://shubhavele.life';
const alias = 'https://live.shubhavele.life';
const denied = Object.freeze({error:'google_identity_unavailable'});
const mailbox = value => typeof value==='string' ? value.toLowerCase() : '';

export function googlePolicy(env, origin) {
  const hasKeys = [env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET].every(k=>typeof k==='string' && k.trim().length>0);
  if(!hasKeys)return {enabled:false,pilot:false};
  if(env.APP_ENV!=='production' && origin!==primary && origin!==alias)return {enabled:true,pilot:false};
  const id=env.GOOGLE_OWNER_USER_ID, email=env.GOOGLE_OWNER_EMAIL;
  const pilot=env.APP_ENV==='production' && origin===primary && env.APP_PRIMARY_HOST_TARGET==='apex-primary'
    && env.AUTH_PRODUCTION_APPROVED==='true' && env.GOOGLE_OWNER_PILOT==='true'
    && typeof id==='string' && id.length<=128 && id.trim()===id && !!id && !/\s/.test(id)
    && typeof email==='string' && email.length<=254 && email===mailbox(email) && /^[^@\s]+@[^@\s]+$/.test(email);
  return {enabled:pilot,pilot};
}

export function isOwnerSession(session,env){
  const u=session?.user;
  return !!u && u.id===env.GOOGLE_OWNER_USER_ID && u.emailVerified===true && mailbox(u.email)===env.GOOGLE_OWNER_EMAIL;
}

// Better Auth calls this hook before linking or updating a provider account and before issuing a session.
export function googleOwnerValidator(env) {
  return async ({user,source}) => {
    if(source?.method!=='oauth')return;
    const {profile,providerId}=source.oauth||{};
    if(providerId!=='google' || !['link-account','sign-in'].includes(source.action) ||
      !isOwnerSession({user},env) || mailbox(profile?.email)!==env.GOOGLE_OWNER_EMAIL ||
      profile?.email_verified!==true || typeof profile?.sub!=='string' || !profile.sub)return denied;
    // Both OAuth paths supply the local user ID, not Google's sub. Check the current stored user,
    // not just the fresh profile claims. Re-read the registered provider binding on every callback.
    const subject=await env.DB.prepare(`SELECT u.email,u.emailVerified,
      EXISTS(SELECT 1 FROM account a WHERE a.userId=u.id AND a.providerId='google' AND a.accountId=?) AS linked,
      EXISTS(SELECT 1 FROM account a WHERE a.userId=u.id AND a.providerId='google' AND a.accountId<>?) AS different
      FROM user u WHERE u.id=?`).bind(profile.sub,profile.sub,env.GOOGLE_OWNER_USER_ID).first();
    if(!subject || subject.emailVerified!==1 || mailbox(subject.email)!==env.GOOGLE_OWNER_EMAIL ||
      subject.different===1 || (source.action==='sign-in' && subject.linked!==1))return denied;
  };
}

// The pinned Better Auth create hook invokes the adapter with forceAllowId=true.
// Reserve one account primary key per local owner, independent of Google's sub.
// The D1 primary key rejects concurrent attempts to attach distinct Google subjects.
// Existing verified single links are left untouched. This applies only to new pilot
// links; credential accounts and all non-pilot environments keep their normal IDs.
export async function googleOwnerAccountId(data,env) {
  if(data.providerId!=='google')return data;
  if(data.userId!==env.GOOGLE_OWNER_USER_ID)return null;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.userId));
  return {...data,id:'shv-google-owner-v1:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
}
