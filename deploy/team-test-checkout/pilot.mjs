// Unmounted reviewed candidate for a dedicated team-only TEST target.
// No actual host, roster, resource IDs, deployed route or provider in source.
import {createApp} from '../../workers/application/index.mjs';
import {createTeamTestPaymentAuthority,verifyTeamTestAccess,teamTestTargetConfigured,teamTestAuthRoute,teamTestAppRoute} from '../../workers/application/team-test-payment-authority.mjs';
const deny=()=>Response.json({error:'not_found'},{status:404,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});
function isolatedEnv(env){
 // Deliberately distinct deployment bindings. Resource IDs must separately
 // be verified by the controller; never accept production-named bindings.
 if(env.DB||env.DRAFTS||env.PUBLISHED_HTML||env.PUBLIC_ASSETS||env.BETTER_AUTH_SECRET||env.OPERATOR_ACCESS||
    env.SUPER_ADMIN_ENABLED||env.AUTH_LOCAL_DEV||env.AUTH_PRODUCTION_APPROVED||env.CASHFREE_CLIENT_ID||
    env.CASHFREE_CLIENT_SECRET||env.TEST_COMMERCE||env.AUTH_EMAIL_MODE)return null;
 if(!env.TEAM_TEST_DB||!env.TEAM_TEST_DRAFTS||!env.TEAM_TEST_PUBLISHED_HTML||!env.TEAM_TEST_PUBLIC_ASSETS||
    new Set([env.TEAM_TEST_DRAFTS,env.TEAM_TEST_PUBLISHED_HTML,env.TEAM_TEST_PUBLIC_ASSETS]).size!==3||
    typeof env.TEAM_TEST_AUTH_SECRET!=='string'||env.TEAM_TEST_AUTH_SECRET.length<32||
    typeof env.TEAM_TEST_STATIC?.fetch!=='function')return null;
 const mapped={DB:env.TEAM_TEST_DB,DRAFTS:env.TEAM_TEST_DRAFTS,PUBLISHED_HTML:env.TEAM_TEST_PUBLISHED_HTML,
  PUBLIC_ASSETS:env.TEAM_TEST_PUBLIC_ASSETS,BETTER_AUTH_SECRET:env.TEAM_TEST_AUTH_SECRET,APP_ENV:env.APP_ENV,
  APP_ORIGIN:env.APP_ORIGIN,TEAM_TEST_ONLY:env.TEAM_TEST_ONLY,TEAM_TEST_NAMESPACE:env.TEAM_TEST_NAMESPACE,
  PAYMENT_TEST_PROVIDER:env.PAYMENT_TEST_PROVIDER,RAZORPAY_TEST_ENABLED:env.RAZORPAY_TEST_ENABLED,
  RAZORPAY_TEST_MERCHANT_REF:env.RAZORPAY_TEST_MERCHANT_REF,RAZORPAY_TEST_KEY_ID:env.RAZORPAY_TEST_KEY_ID,
  RAZORPAY_TEST_KEY_SECRET:env.RAZORPAY_TEST_KEY_SECRET,PAYMENT_PRICE_PAISA:env.PAYMENT_PRICE_PAISA,
  TEST_HOSTING_OFFER:env.TEST_HOSTING_OFFER,RAZORPAY_TEST_OFFER_KEY:env.RAZORPAY_TEST_OFFER_KEY,
  PUBLIC_ASSET_ORIGIN:env.APP_ORIGIN,MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8'};
 // Existing sign-in requires separately approved isolated verified accounts
 // and authentication config. No signup/reset/verification email routes.
 if(env.TEAM_TEST_AUTH_EMAIL_OUTBOX_KEY&&env.TEAM_TEST_RESEND_API_KEY&&env.TEAM_TEST_AUTH_FROM)
  Object.assign(mapped,{AUTH_EMAIL_OUTBOX_KEY:env.TEAM_TEST_AUTH_EMAIL_OUTBOX_KEY,RESEND_API_KEY:env.TEAM_TEST_RESEND_API_KEY,AUTH_FROM:env.TEAM_TEST_AUTH_FROM});
 return mapped;
}
function staticPath(path){
 return /^\/art\/[a-zA-Z0-9_-]+\.webp$/.test(path)||path==='/app/'||/^\/app\/[a-z0-9_.-]+\.(?:js|css)$/.test(path)||
  /^\/(?:_astro|brand|fonts|images|assets|templates|media)\/[a-zA-Z0-9_./-]+$/.test(path)&&
  !path.split('/').some(x=>x.startsWith('.'));
}
function secure(response,method){
 const headers=new Headers(response.headers);
 headers.set('Cache-Control','private, no-store');headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
 headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');
 return new Response(method==='HEAD'?null:response.body,{status:response.status,headers});
}
export function createTeamTestCheckoutPilot(config,{providerFetcher,keySource}={}){
 const authority=createTeamTestPaymentAuthority(config,keySource);
 if(!authority||typeof providerFetcher!=='function')return {fetch:deny};
 const app=createApp({teamTestAuthority:authority,razorpayTestFetcher:providerFetcher});
 return {
  async fetch(request,env,ctx){
   try{
    const mapped=isolatedEnv(env);
    if(!mapped||!teamTestTargetConfigured(authority,mapped))return deny();
    const p=new URL(request.url),read=request.method==='GET'||request.method==='HEAD';
    if(!await verifyTeamTestAccess(authority,request,mapped))return deny();
    if(!read&&request.headers.get('origin')!==mapped.APP_ORIGIN)return deny();
    if(teamTestAuthRoute(request)||teamTestAppRoute(request))return secure(await app.fetch(request,mapped,ctx),request.method);
    if(read&&p.pathname==='/')return secure(Response.redirect(mapped.APP_ORIGIN+'/app/',302),request.method);
    if(read&&staticPath(p.pathname)){
      const headers=new Headers(request.headers);
      headers.delete('cf-access-jwt-assertion');headers.delete('cookie');headers.delete('authorization');
      return secure(await env.TEAM_TEST_STATIC.fetch(new Request(request,{headers,redirect:'manual'})),request.method);
    }
    return deny();
   }catch{return deny()}
  }
  // Never schedules, routes to guest delivery, or grants public hosting.
 };
}
// No deployment config: default is intentionally unavailable.
export default {fetch:deny};
