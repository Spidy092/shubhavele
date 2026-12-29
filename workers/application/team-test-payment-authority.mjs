// Server-only team TEST authority. Never inferred from a request payload or flags.
// No actual host, roster, merchant, key, deployment or Access application is named here.
const authorities=new WeakMap(),contexts=new WeakMap(),accessProofs=new WeakMap();
const opaque=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const email=x=>typeof x==='string'&&x.length<=254&&x===x.trim().toLowerCase()&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function target(value){
 try{const u=new URL(value);return u.origin===value&&u.protocol==='https:'&&!u.port&&
  u.hostname.includes('.')&&!['shubhavele.life','www.shubhavele.life'].includes(u.hostname)&&
  !u.hostname.endsWith('.workers.dev')&&!u.hostname.endsWith('.pages.dev')&&
  !/^[\d.]+$/.test(u.hostname)&&u.hostname!=='localhost'}catch{return false}
}
// Explicit reviewed code-side configuration only. A separate pilot entry may
// instantiate this with an approved host/roster; default app never does.
export function createTeamTestPaymentAuthority(config,keySource){
 if(!exact(config,['origin','namespace','issuer','audience','merchantRef','pricePaisa','offerVersion','days','members'])||
    !target(config.origin)||!/^team-test-[a-z0-9-]{1,48}$/.test(config.namespace)||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(config.issuer)||
    !opaque(config.audience)||!opaque(config.merchantRef)||
    !Number.isSafeInteger(config.pricePaisa)||config.pricePaisa<100||config.pricePaisa>100000000||
    !/^test-[a-z0-9-]{1,48}$/.test(config.offerVersion)||!Number.isInteger(config.days)||config.days<1||config.days>36500||
    !Array.isArray(config.members)||!config.members.length||config.members.length>50)return null;
 const members=config.members.map(m=>exact(m,['accessSubject','appSubject','email'])&&opaque(m.accessSubject)&&opaque(m.appSubject)&&email(m.email)?Object.freeze({...m}):null);
 if(members.some(m=>!m)||['accessSubject','appSubject','email'].some(k=>new Set(members.map(m=>m[k])).size!==members.length))return null;
 const authority=Object.freeze({});
 authorities.set(authority,{...config,members:Object.freeze(members),
  jwks:keySource??null});
 return authority;
}
export function isTeamTestAuthority(authority){return authorities.has(authority)}
function configured(cfg,env){
 return Boolean(cfg&&env?.TEAM_TEST_ONLY==='true'&&env.TEAM_TEST_NAMESPACE===cfg.namespace&&
  env.APP_ENV==='staging'&&env.APP_ORIGIN===cfg.origin&&!env.AUTH_LOCAL_DEV&&!env.AUTH_PRODUCTION_APPROVED&&
  !env.AUTH_EMAIL_MODE&&!env.TEST_COMMERCE&&!env.CASHFREE_CLIENT_ID&&!env.CASHFREE_CLIENT_SECRET&&
  !env.SUPER_ADMIN_ENABLED&&!env.OPERATOR_ACCESS&&env.DB&&env.DRAFTS&&env.PUBLISHED_HTML&&env.PUBLIC_ASSETS&&
  env.PAYMENT_TEST_PROVIDER==='razorpay'&&env.RAZORPAY_TEST_ENABLED==='true'&&
  env.RAZORPAY_TEST_MERCHANT_REF===cfg.merchantRef&&/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_TEST_KEY_ID||'')&&
  String(env.PAYMENT_PRICE_PAISA)===String(cfg.pricePaisa)&&
  env.TEST_HOSTING_OFFER===JSON.stringify({version:cfg.offerVersion,days:cfg.days})&&
  env.RAZORPAY_TEST_OFFER_KEY===[cfg.offerVersion,cfg.days,'INR',cfg.pricePaisa].join('.'));
}
export function teamTestTargetConfigured(authority,env){return configured(authorities.get(authority),env)}
export async function verifyTeamTestAccess(authority,request,env){
 const cfg=authorities.get(authority);
 if(!configured(cfg,env)||new URL(request.url).origin!==cfg.origin)return null;
 const token=request.headers.get('cf-access-jwt-assertion');
 if(!token||token.length>16384)return null;
 try{
  const {jwtVerify,createRemoteJWKSet}=await import('jose');
  if(!cfg.jwks)cfg.jwks=createRemoteJWKSet(new URL(cfg.issuer+'/cdn-cgi/access/certs'));
  const {payload}=await jwtVerify(token,cfg.jwks,{issuer:cfg.issuer,audience:cfg.audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email']});
  if(payload.type!=='app'||!email(payload.email)||!opaque(payload.sub)||!Number.isSafeInteger(payload.exp)||payload.exp*1000<=Date.now())return null;
  const member=cfg.members.find(m=>m.accessSubject===payload.sub&&m.email===payload.email);
  if(!member)return null;
  const proof=Object.freeze({email:member.email,appSubject:member.appSubject});
  accessProofs.set(proof,{authority,member,expiresAt:payload.exp*1000,db:env.DB});
  return proof;
 }catch{return null}
}
export function issueTeamTestPaymentContext(authority,proof,request,env,identity){
 const cfg=authorities.get(authority),a=accessProofs.get(proof);
 if(!configured(cfg,env)||!a||a.authority!==authority||a.db!==env.DB||a.expiresAt<=Date.now()||
    new URL(request.url).origin!==cfg.origin||identity?.emailVerified!==true||
    identity.id!==a.member.appSubject||identity.email?.toLowerCase()!==a.member.email)return null;
 const context=Object.freeze({});
 contexts.set(context,{cfg,subject:a.member.appSubject,expiresAt:a.expiresAt,db:env.DB,
  drafts:env.DRAFTS,live:env.PUBLISHED_HTML,assets:env.PUBLIC_ASSETS});
 return context;
}
export function validTeamTestPaymentContext(env,context,ownerId){
 const c=contexts.get(context);
 return Boolean(c&&configured(c.cfg,env)&&c.expiresAt>Date.now()&&c.db===env.DB&&
  c.drafts===env.DRAFTS&&c.live===env.PUBLISHED_HTML&&c.assets===env.PUBLIC_ASSETS&&
  (ownerId===undefined||ownerId===c.subject));
}

const uuid='[a-f0-9-]{36}',order='shv_[a-f0-9]{32}';
const invitation=new RegExp('^/api/invitations/'+uuid+'$');
const orderList=new RegExp('^/api/invitations/'+uuid+'/orders$');
const publication=new RegExp('^/api/invitations/'+uuid+'/publication$');
const orderStatus=new RegExp('^/api/orders/'+order+'$');
const verifyOrder=new RegExp('^/api/orders/'+order+'/verify-razorpay$');
const preview=new RegExp('^/preview/'+uuid+'(?:/checkout/'+order+')?/?$');
const read=method=>method==='GET'||method==='HEAD';
export function teamTestAuthRoute(request){
 const p=new URL(request.url).pathname,m=request.method;
 return (m==='GET'&&['/api/auth/capabilities','/api/auth/get-session'].includes(p))||
  (m==='POST'&&['/api/auth/sign-in/email','/api/auth/sign-out'].includes(p));
}
export function teamTestAppRoute(request){
 const p=new URL(request.url).pathname,m=request.method;
 return (read(m)&&(['/api/templates','/api/invitations'].includes(p)||invitation.test(p)||orderList.test(p)||publication.test(p)||orderStatus.test(p)||preview.test(p)))||
  (m==='POST'&&(['/api/invitations','/api/invitations/claim-local','/api/invitations/create-intent'].includes(p)||orderList.test(p)||orderStatus.test(p)||verifyOrder.test(p)))||
  (m==='PUT'&&invitation.test(p));
}
