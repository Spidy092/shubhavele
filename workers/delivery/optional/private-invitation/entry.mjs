// Optional source-only delivery boundary. Never mount while an anonymous
// legacy fallback or an uncontrolled publication/media/cache route exists.
const ID=/^[A-Za-z0-9_-]{16,96}$/;
const ASSET=/^[A-Za-z0-9_-]{1,96}$/;
const HEX=/^[0-9a-f]+$/;
const TOKEN=/^[0-9a-f]{64}$/;
const KDF=600000, encoder=new TextEncoder();
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const headers={'Cache-Control':'private, no-store, max-age=0','Cloudflare-CDN-Cache-Control':'no-store','CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'"};
const response=(req,status,body,extra={})=>new Response(req.method==='HEAD'?null:body,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8',...extra}});
const denied=req=>response(req,404,'Invitation unavailable.');
const unavailable=req=>response(req,503,'Invitation temporarily unavailable.');
const protectedTypes=new Set(['image/png','image/jpeg','image/webp','image/avif','text/calendar']);
const hex=x=>Array.from(new Uint8Array(x),n=>n.toString(16).padStart(2,'0')).join('');
const bytes=x=>Uint8Array.from(x.match(/../g),v=>parseInt(v,16));
const sha=async x=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(x)));
const rand=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const int=x=>Number.isSafeInteger(x)&&x>0;
const boundedPassword=p=>typeof p==='string'&&encoder.encode(p).length>=15&&encoder.encode(p).length<=512;
async function derive(password,salt){
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 return await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:KDF},key,256);
}
// Trusted provisioning helper only, not a public owner-setting endpoint.
// Proposed minimum 15 UTF-8 bytes and OWASP PBKDF2-HMAC-SHA256 work factor;
// D10 and runtime cost review required before any use with actual people.
export async function makeInvitationPasswordVerifier(password){
 if(!boundedPassword(password))throw Error('Password outside proposed bounds');
 const salt=rand(16);
 return {passwordSalt:salt,passwordHash:hex(await derive(password,salt))};
}
const cookieName=id=>'__Secure-shv-invitation-'+id;
const root=id=>'/i/'+id+'/';
function readCookie(req,id){
 const cookie=req.headers.get('cookie')||'';if(cookie.length>8192)return null;
 const matches=cookie.split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName(id)+'='));
 if(matches.length!==1)return null;
 const token=matches[0].slice(cookieName(id).length+1);
 return TOKEN.test(token)?token:null;
}
const setCookie=(id,token)=>cookieName(id)+'='+token+'; Path='+root(id)+'; Secure; HttpOnly; SameSite=Lax';
async function cookieDigest(req,id){const token=readCookie(req,id);return token?sha(token):null}
function validEnv(env){
 try{return env.PRIVATE_INVITATION_ACCESS==='enabled'&&env.PRIVATE_INVITATION_POLICY_APPROVED==='true'&&
 new URL(env.PRIVATE_INVITATION_ORIGIN).protocol==='https:'&&new URL(env.PRIVATE_INVITATION_ORIGIN).origin===env.PRIVATE_INVITATION_ORIGIN&&
 !!env.INVITATION_ACCESS_DB?.prepare&&!!env.PUBLISHED_HTML?.get;}catch{return false}
}
function ratePolicy(env){
 const window=Number(env.PRIVATE_INVITATION_RATE_WINDOW_MS),per=Number(env.PRIVATE_INVITATION_RATE_PER_CLIENT),total=Number(env.PRIVATE_INVITATION_RATE_PER_SITE);
 if(!int(window)||window<1000||window>86400000||!int(per)||per>1000||!int(total)||total<per||total>10000||typeof env.PRIVATE_INVITATION_RATE_KEY!=='string'||env.PRIVATE_INVITATION_RATE_KEY.length<32)return null;
 return {window,per,total};
}
const activeQuery="SELECT public_id,access_revision,publication_generation,mode,expires_ms,password_salt,password_hash,session_ttl_ms FROM controlled_invitation_access WHERE public_id=? AND mode<>'unpublished' AND (expires_ms IS NULL OR expires_ms>"+NOW+")";
const active=(db,id)=>first(db,activeQuery,id);
async function authority(db,id,digest){
 // All authorization is checked against current access+publication generation
 // and current database clock. No session details leave this boundary.
 return first(db,`SELECT a.public_id,a.access_revision,a.publication_generation,a.mode FROM controlled_invitation_access a
 WHERE a.public_id=? AND a.mode<>'unpublished' AND (a.expires_ms IS NULL OR a.expires_ms>${NOW})
 AND(a.mode='link' OR(a.mode='password' AND EXISTS(SELECT 1 FROM controlled_invitation_sessions s
 WHERE s.token_digest=? AND s.public_id=a.public_id AND s.access_revision=a.access_revision AND s.publication_generation=a.publication_generation
 AND s.issued_ms<=${NOW} AND s.expires_ms>${NOW} AND s.revoked_ms IS NULL)))`,id,digest);
}
const same=(a,b)=>a&&b&&a.public_id===b.public_id&&a.access_revision===b.access_revision&&a.publication_generation===b.publication_generation&&a.mode===b.mode;
async function rateGate(req,env,id,row){
 const policy=ratePolicy(env),ip=req.headers.get('cf-connecting-ip')||'';
 // Cloudflare trusted edge IP is HMAC'd with a dedicated deployment key; never
 // persist an IP or password. Site-wide cap also limits spoof/distributed abuse.
 if(!policy||!/^[-:.A-Fa-f0-9]{1,64}$/.test(ip))return null;
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.PRIVATE_INVITATION_RATE_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const principal=hex(await crypto.subtle.sign('HMAC',key,encoder.encode(id+'\0'+ip)));
 const db=env.INVITATION_ACCESS_DB, bucket=`CAST(${NOW}/? AS INTEGER)`;
 const result=await run(db,`INSERT INTO controlled_invitation_login_attempts(public_id,bucket,principal_digest,attempts)
 SELECT a.public_id,${bucket},?,1 FROM controlled_invitation_access a WHERE a.public_id=? AND a.mode='password' AND a.access_revision=? AND (a.expires_ms IS NULL OR a.expires_ms>${NOW})
 AND (SELECT coalesce(sum(x.attempts),0) FROM controlled_invitation_login_attempts x WHERE x.public_id=a.public_id AND x.bucket=${bucket})<?
 ON CONFLICT(public_id,bucket,principal_digest) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`,policy.window,principal,id,row.access_revision,policy.window,policy.total,policy.per);
 return result.meta?.changes===1;
}
async function boundedForm(req){
 if((req.headers.get('content-type')||'').split(';')[0]!=='application/x-www-form-urlencoded'||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>2048){await reader.cancel();return null}s+=decoder.decode(value,{stream:true})}s+=decoder.decode()}catch{return null}finally{reader.releaseLock()}
 const q=new URLSearchParams(s), values=q.getAll('password');
 return [...q.keys()].length===1&&values.length===1&&boundedPassword(values[0])?values[0]:null;
}
function unlock(req,id,status=200){
 const body='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Private invitation</title><main><h1>Private invitation</h1><p>Enter the invitation password.</p><form method="post" action="'+root(id)+'access"><label>Invitation password <input type="password" name="password" required autocomplete="current-password" maxlength="512"></label><button>Open invitation</button></form></main></html>';
 return response(req,status,body,{'Content-Type':'text/html; charset=utf-8'});
}
async function login(req,env,id){
 if(req.headers.get('origin')!==env.PRIVATE_INVITATION_ORIGIN||req.headers.get('sec-fetch-site')==='cross-site')return denied(req);
 const db=env.INVITATION_ACCESS_DB,row=await active(db,id);
 if(row?.mode!=='password')return denied(req);
 const entered=await boundedForm(req);if(entered===null)return denied(req);
 const allowed=await rateGate(req,env,id,row);
 if(allowed===null)return unavailable(req);if(!allowed)return response(req,429,'Try again later.');
 if(!HEX.test(row.password_salt)||row.password_salt.length!==32||!TOKEN.test(row.password_hash)||!int(row.session_ttl_ms)||row.session_ttl_ms>86400000)return unavailable(req);
 const computed=await derive(entered,row.password_salt);
 // Workerd's constant-time primitive; absence is fail-closed, not a weak fallback.
 if(typeof crypto.subtle.timingSafeEqual!=='function'||!crypto.subtle.timingSafeEqual(computed,bytes(row.password_hash)))return denied(req);
 const token=rand(32),digest=await sha(token);
 const result=await run(db,`INSERT INTO controlled_invitation_sessions(token_digest,public_id,access_revision,publication_generation,issued_ms,expires_ms)
 SELECT ?,public_id,access_revision,publication_generation,${NOW},min(${NOW}+session_ttl_ms,coalesce(expires_ms,${NOW}+session_ttl_ms))
 FROM controlled_invitation_access WHERE public_id=? AND mode='password' AND access_revision=? AND publication_generation=?
 AND password_salt=? AND password_hash=? AND (expires_ms IS NULL OR expires_ms>${NOW})`,digest,id,row.access_revision,row.publication_generation,row.password_salt,row.password_hash);
 if(result.meta?.changes!==1)return denied(req);
 return response(req,303,null,{Location:root(id),'Set-Cookie':setCookie(id,token)});
}
async function discard(object){await object?.body?.cancel().catch(()=>{})}
async function serve(req,env,id,asset){
 const db=env.INVITATION_ACCESS_DB,digest=await cookieDigest(req,id),auth=await authority(db,id,digest);
 if(!auth){if(asset)return denied(req);const row=await active(db,id);return row?.mode==='password'?unlock(req,id):denied(req)}
 let object;
 try{
   if(asset){if(!env.CONTROLLED_INVITATION_MEDIA?.get)return denied(req);object=await env.CONTROLLED_INVITATION_MEDIA.get('live/'+id+'/'+auth.publication_generation+'/assets/'+asset)}
   else object=await env.PUBLISHED_HTML.get('live/'+id+'/index.html');
 }catch{return unavailable(req)}
 const meta=object?.customMetadata, type=asset?object?.httpMetadata?.contentType:'text/html; charset=utf-8',generation=Number(meta?.generation),expiry=meta?.expiresAt==null?null:Number(meta.expiresAt);
 if(!object?.body||meta?.publicId!==id||!int(generation)||!int(auth.publication_generation)||generation!==auth.publication_generation||
 (expiry!==null&&(!int(expiry)||expiry<=Date.now()))||
 (asset?meta?.kind!=='guest-media'||meta.assetId!==asset||!protectedTypes.has(type):meta?.kind!=='live')){
  await discard(object);return denied(req)
 }
 // Recheck current database access after R2 read; do not send headers/bytes or
 // unconditional old 304/Range if revoked, superseded or expired while reading.
 let current;try{current=await authority(db,id,digest)}catch{await discard(object);return unavailable(req)}
 if(!same(auth,current)||(expiry!==null&&expiry<=Date.now())){await discard(object);return denied(req)}
 const extra={'Content-Type':type};
 if(asset&&type==='text/calendar')extra['Content-Disposition']='attachment; filename="invitation.ics"';
 if(req.method==='HEAD'){await discard(object);return response(req,200,null,extra)}
 return response(req,200,object.body,extra);
}
// Server-only hook for a future separately authorized same-site guest feature.
// It conveys invitation access only, not household, RSVP, photo, edit or payment
// authority. Caller must independently verify the feature-specific grant. Do
// not widen the site-path cookie for unrelated /api/ routes.
export async function resolveControlledInvitationAuthority(req,env,id,expectedGeneration){
 try{
   const url=new URL(req.url);
   if(!validEnv(env)||url.origin!==env.PRIVATE_INVITATION_ORIGIN||!ID.test(id)||!int(expectedGeneration)||!url.pathname.startsWith(root(id)))return null;
   const proof=await authority(env.INVITATION_ACCESS_DB,id,await cookieDigest(req,id));
   return proof?.publication_generation===expectedGeneration?{publicId:proof.public_id,accessRevision:proof.access_revision,publicationGeneration:proof.publication_generation,mode:proof.mode}:null;
 }catch{return null}
}
export async function handleControlledInvitation(req,env){
 const url=new URL(req.url),match=/^\/i\/([a-zA-Z0-9_-]{16,96})(\/?)$/.exec(url.pathname),
 action=/^\/i\/([a-zA-Z0-9_-]{16,96})\/access$/.exec(url.pathname),media=/^\/i\/([a-zA-Z0-9_-]{16,96})\/assets\/([A-Za-z0-9_-]{1,96})$/.exec(url.pathname);
 // No unrelated API/Studio media or raw snapshot paths can enter this gate.
 if(!match&&!action&&!media)return denied(req);
 const id=(match||action||media)[1];if(!ID.test(id)||!validEnv(env)||url.origin!==env.PRIVATE_INVITATION_ORIGIN||url.search)return denied(req);
 try{
   if(action)return req.method==='POST'?await login(req,env,id):denied(req);
   if(!['GET','HEAD'].includes(req.method))return denied(req);
   if(match&&!match[2])return response(req,303,null,{Location:root(id)});
   if(media&&!ASSET.test(media[2]))return denied(req);
   return await serve(req,env,id,media?media[2]:null);
 }catch{return unavailable(req)}
}
export default {fetch:handleControlledInvitation};
