// Native TOTP receipts are NOT operator grants. No new public administrator route here.
import { twoFactor } from 'better-auth/plugins';
import { consumeAuthLimit } from './auth-security.mjs';
const FIVE_MINUTES=5*60_000;
const OWNER=/^[A-Za-z0-9_-]{1,128}$/;
export function nativeEnabled(env,cfg){
  return cfg?.password===true && env.OPERATOR_TOTP_ENABLED==='true' && OWNER.test(env.OPERATOR_TOTP_OWNER_ID||'') &&
    env.APP_ENV==='production' && cfg.origin==='https://shubhavele.life' && cfg.secure && !env.AUTH_LOCAL_DEV && !env.TEST_COMMERCE && !env.AUTH_EMAIL_MODE;
}
export const nativePlugin=()=>twoFactor({issuer:'Shubhavele',allowPasswordless:false,skipVerificationOnEnable:false,twoFactorCookieMaxAge:300});
const cookieName=kind=>'__Secure-better-auth.'+kind;
function incoming(req,kind){
 const l=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName(kind)+'='));
 return l.length===1 ? l[0].slice(cookieName(kind).length+1):null;
}
function issued(response,kind){
 const x=response.headers.getSetCookie?.()||[];const vals=x.map(l=>l.split(';')[0]).filter(l=>l.startsWith(cookieName(kind)+'=')&&l!==cookieName(kind)+'=');
 return vals.length===1?vals[0].slice(cookieName(kind).length+1):null;
}
const digest=async(str)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str))),b=>b.toString(16).padStart(2,'0')).join('');
const tagFor=async(key,id,code)=>{
 const utf=new TextEncoder(),h=await crypto.subtle.importKey('raw',utf.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',h,utf.encode(JSON.stringify(['operator-totp-used-v1',id,code])))),b=>b.toString(16).padStart(2,'0')).join('');
};
const reserveCode=(db,tag,challenge,now)=>db.prepare(`INSERT INTO operator_native_code_use(tag,challenge,expires_ms) VALUES(?,?,?)
 ON CONFLICT(tag) DO UPDATE SET challenge=excluded.challenge,expires_ms=excluded.expires_ms WHERE operator_native_code_use.expires_ms<=?`)
 .bind(tag,challenge,now+90_000,now);
const ownerRow=(db,id)=>db.prepare('SELECT o.epoch FROM operator_native_subject o JOIN user u ON u.id=o.user_id WHERE o.user_id=? AND o.active=1 AND u.emailVerified=1').bind(id).first();
const failure=(status=403)=>Response.json({error:status===503?'operator_verification_unavailable':'operator_verification_unavailable_or_not_approved'},{status,headers:{'Cache-Control':'no-store'}});
async function limitOwner(env,id,scope,max) {
 const v=await consumeAuthLimit(env.DB,env.BETTER_AUTH_SECRET,'operator-native:'+scope+':subject',id,max);
 return v.allowed ? null : Response.json({error:'too_many_operator_verification_requests'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':String(v.retryAfter)}});
}
export async function nativeBefore({route,input,request,auth,env,cfg}){
 const enrollment=route==='two-factor/enable',verify=route==='two-factor/verify-totp';
 if(!enrollment&&!verify){
   const enabled=nativeEnabled(env,cfg);
   if(!enabled||route!=='sign-in/email')return {enabled};
   const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
   const subject=await env.DB.prepare(`SELECT o.epoch FROM operator_native_subject o JOIN user u ON u.id=o.user_id
    WHERE o.user_id=? AND o.active=1 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND u.email=? COLLATE NOCASE`)
    .bind(env.OPERATOR_TOTP_OWNER_ID,email).first();
   return {enabled,credentialEpoch:subject?.epoch};
 }
 if(!nativeEnabled(env,cfg))return {response:failure(404)};
 const current=await auth.api.getSession({headers:request.headers,query:{disableCookieCache:true}});
 const id=env.OPERATOR_TOTP_OWNER_ID;
 if(!await ownerRow(env.DB,id))return {response:failure()};
 if(enrollment){
   const ticket=input.enrollmentKey;
   if(Object.keys(input).some(k=>!['enrollmentKey','password'].includes(k))||!current?.user?.emailVerified||current.user.id!==id||typeof ticket!=='string'||!/^[a-zA-Z0-9_-]{32,128}$/.test(ticket)||typeof input.password!=='string'||!input.password)return {response:failure()};
   const cap=await limitOwner(env,id,'enroll',5);if(cap)return {response:cap};
   const used=await env.DB.prepare(`UPDATE operator_native_subject SET enrollment_digest=NULL,enrollment_expires_ms=NULL
      WHERE user_id=? AND active=1 AND enrollment_digest=? AND enrollment_expires_ms>? AND NOT EXISTS (SELECT 1 FROM twoFactor WHERE userId=? AND verified=1) RETURNING epoch`)
      .bind(id,await digest(ticket),Date.now(),id).first();
   if(!used)return {response:failure()};
   return {enabled:true,input:{password:input.password}};
 }
 if(Object.keys(input).some(k=>!['code','trustDevice'].includes(k))||(Object.hasOwn(input,'trustDevice')&&input.trustDevice!==false)||typeof input.code!=='string'||!/^\d{6}$/.test(input.code))return {response:failure(400)};
 if(current?.user){
   // Active sessions can only finish initial enrollment (never produce an administrative receipt).
   if(current.user.id!==id||current.user.emailVerified!==true||!await env.DB.prepare('SELECT id FROM twoFactor WHERE userId=? AND verified=0').bind(id).first())return {response:failure()};
   const cap=await limitOwner(env,id,'confirm-enrollment',5);if(cap)return {response:cap};
   return {enabled:true,enrollmentConfirmation:true,input:{code:input.code,trustDevice:false}};
 }
 if(incoming(request,'session_token'))return {response:failure()};
 const challenge=incoming(request,'two_factor');
 if(!challenge)return {response:failure()};
 const key=await digest(challenge);
 const row=await env.DB.prepare(`SELECT c.epoch FROM operator_native_challenge c JOIN operator_native_subject o ON c.user_id=o.user_id AND c.epoch=o.epoch
  WHERE c.digest=? AND c.user_id=? AND o.active=1 AND c.expires_ms>?`).bind(key,id,Date.now()).first();
 if(!row)return {response:failure()};
 const cap=await limitOwner(env,id,'confirm-challenge',8);if(cap)return {response:cap};
 return {enabled:true,challenge:key,epoch:row.epoch,input:{code:input.code,trustDevice:false}};
}
export async function nativeAfter({route,response,auth,env,input,ctx}){
 if(!ctx.enabled||!response.ok)return response;
 const id=env.OPERATOR_TOTP_OWNER_ID,now=Date.now();
 if(route==='sign-in/email'){
   if(!Number.isSafeInteger(ctx.credentialEpoch))return response;
   const challenge=issued(response,'two_factor');if(!challenge)return response;
   const data=await response.clone().json();if(data.twoFactorRedirect!==true)return response;
   const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
   await env.DB.prepare(`INSERT INTO operator_native_challenge(digest,user_id,epoch,expires_ms)
    SELECT ?,o.user_id,o.epoch,? FROM operator_native_subject o JOIN user u ON u.id=o.user_id JOIN twoFactor t ON t.userId=u.id
    WHERE o.user_id=? AND o.epoch=? AND o.active=1 AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND u.email=? COLLATE NOCASE AND t.verified=1`)
    .bind(await digest(challenge),now+FIVE_MINUTES,id,ctx.credentialEpoch,email).run();
 }else if(route==='two-factor/verify-totp'&&ctx.enrollmentConfirmation){
   const used=await reserveCode(env.DB,await tagFor(env.BETTER_AUTH_SECRET,id,input.code),'enrollment',now).run();
   if(used.meta.changes!==1)return failure();
 }else if(route==='two-factor/verify-totp'&&ctx.challenge){
   // Trust only the NEW HttpOnly cookie issued after the library consumed the password challenge.
   const token=issued(response,'session_token');if(!token)return failure();
   const session=await auth.api.getSession({headers:new Headers({cookie:cookieName('session_token')+'='+token}),query:{disableCookieCache:true}});
   if(session?.user?.id!==id||session.user.emailVerified!==true||!session.session?.id)return failure();
   const expires=Math.min(now+FIVE_MINUTES,new Date(session.session.expiresAt).getTime());
   if(!Number.isSafeInteger(expires)||expires<=now)return failure();
   const tag=await tagFor(env.BETTER_AUTH_SECRET,id,input.code);
   const [,proof]=await env.DB.batch([
    reserveCode(env.DB,tag,ctx.challenge,now),
    env.DB.prepare(`INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms)
    SELECT s.id,o.user_id,o.epoch,c.digest,?,? FROM operator_native_subject o JOIN operator_native_challenge c ON c.user_id=o.user_id AND c.epoch=o.epoch
     JOIN session s ON s.userId=o.user_id JOIN user u ON u.id=s.userId JOIN twoFactor t ON t.userId=u.id
     JOIN operator_native_code_use k ON k.challenge=c.digest AND k.tag=? AND k.expires_ms>?
     WHERE o.user_id=? AND o.active=1 AND o.epoch=? AND c.digest=? AND c.expires_ms>? AND s.id=? AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1`)
     .bind(now,expires,tag,now,id,ctx.epoch,ctx.challenge,now,session.session.id),
    env.DB.prepare('DELETE FROM operator_native_challenge WHERE digest=?').bind(ctx.challenge)
   ]);
   if(proof.meta.changes!==1)return failure();
 }
 return response;
}
// Caller supplies ONLY a freshly server-resolved Better Auth session. No browser-supplied ID/token is authoritative.
export async function readNativeOperatorProof(env,cfg,session,now=Date.now()){
 if(!nativeEnabled(env,cfg)||session?.user?.emailVerified!==true||session.user.id!==env.OPERATOR_TOTP_OWNER_ID||!session.session?.id||!(new Date(session.session.expiresAt).getTime()>now))return null;
 return await env.DB.prepare(`SELECT p.issued_ms,p.expires_ms FROM operator_native_proof p JOIN operator_native_subject o ON o.user_id=p.user_id AND o.epoch=p.epoch
  JOIN session s ON s.id=p.session_id AND s.userId=o.user_id JOIN user u ON u.id=o.user_id JOIN twoFactor t ON t.userId=u.id
  WHERE p.session_id=? AND o.user_id=? AND o.active=1 AND p.issued_ms<=? AND p.expires_ms>? AND u.emailVerified=1 AND u.twoFactorEnabled=1 AND t.verified=1`)
  .bind(session.session.id,session.user.id,now,now).first();
}

export async function hasNativeOperatorProof(env,cfg,session,now=Date.now()){
 return Boolean(await readNativeOperatorProof(env,cfg,session,now));
}
