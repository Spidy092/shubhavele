// Candidate native operator measurement status. Not imported by the live router.
// A native owner proof grants status visibility ONLY. No analytics.read grant, audit
// service or production collector exists on this revision. Never run the offline
// SQLite intake in a Worker or use its synthetic records as operator metrics.
import {getIdentity,resolveNativeOperatorAssurance} from './auth.mjs';
const ORIGIN='https://shubhavele.life',PATH='/admin/analytics/',HUB='/admin/tools/';
const SAFE_ID=/^[A-Za-z0-9_-]{1,128}$/;
const HEADERS={
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
 'X-Robots-Tag':'noindex,nofollow,noarchive','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
};
const styles=`:root{--paper:#fcf6ec;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--panel:#fff;--accent:#7a2335;--tint:#f7e7dc}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,sans-serif}main{max-width:64rem;margin:auto;padding:clamp(1rem,3vw,2.5rem);overflow-wrap:anywhere}a{color:var(--accent);text-underline-offset:.2em}a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}.mast{border-bottom:1px solid var(--line);background:#fff9f2}.mast-inner{max-width:64rem;margin:auto;padding:.75rem clamp(1rem,3vw,2.5rem);display:flex;justify-content:space-between;align-items:center;gap:.8rem 1.5rem;flex-wrap:wrap}.brand{color:var(--ink);font:650 1.22rem Georgia,serif;letter-spacing:.01em;text-decoration:none}.brand small{display:block;font:500 .75rem/1.1 system-ui,sans-serif;color:var(--muted);margin-top:.2rem}nav{display:flex;gap:.25rem 1.25rem;flex-wrap:wrap}nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 .3rem;border-bottom:2px solid transparent;text-decoration:none;font-size:.91rem}nav a[aria-current]{border-color:var(--accent);font-weight:700}a.skip{position:absolute;left:-9999px}a.skip:focus{left:1rem;top:.5rem;background:white;padding:.5rem;z-index:2}
h1,h2,h3,p{margin:0}h1{font:500 clamp(2rem,5vw,3.2rem)/1.13 Georgia,serif;margin:1rem 0 .65rem;text-wrap:balance}h2{font:500 1.55rem/1.2 Georgia,serif;margin:0 0 .65rem}h3{font-size:1rem;line-height:1.4;font-weight:650}p{max-width:72ch;margin:.35rem 0}.muted{color:var(--muted)}.notice{background:var(--tint);border-left:3px solid var(--accent);padding:1rem;margin:1.2rem 0 1.8rem}.notice h2{font:650 1.05rem/1.4 system-ui}.panel{background:var(--panel);border:1px solid var(--line);border-radius:.6rem;padding:clamp(.9rem,3vw,1.6rem);margin:1.4rem 0;min-width:0}.coverage{list-style:none;margin:.9rem 0 0;padding:0;border-top:1px solid var(--line)}.coverage li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.25rem 1.1rem;align-items:start;border-bottom:1px solid var(--line);padding:1rem 0}.coverage li:last-child{border:0;padding-bottom:0}.coverage p{color:var(--muted);margin:0;font-size:.94rem;grid-column:1/-1}.badge{display:inline-block;font-weight:650;background:var(--tint);padding:.15rem .55rem;border-radius:.25rem;font-size:.83rem;color:var(--ink);min-width:0}.foot{font-size:.9rem;color:var(--muted);margin-top:2rem}.return{display:inline-flex;align-items:center;min-height:44px}
@media(max-width:560px){.mast-inner{align-items:start;gap:.6rem}.mast nav{display:grid;grid-template-columns:1fr 1fr;gap:0 .8rem;width:100%;border-top:1px solid var(--line);padding-top:.25rem}.mast nav a{padding:.1rem .15rem}.coverage li{grid-template-columns:1fr;gap:.3rem}.badge{justify-self:start;grid-row:2}.coverage li h3{grid-row:1}.coverage li p{grid-row:3}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}`;
function response(title,content,status=200,nav=false){
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${title} · Shubhavele</title><style>${styles}</style></head><body><a class="skip" href="#main">Skip to measurement status</a><header class="mast"><div class="mast-inner"><span class="brand">Shubhavele<small>Operator workspace</small></span>${nav?'<nav aria-label="Operator navigation"><a href="/app/">Account</a><a href="/app/operator-mfa/">Owner verification</a><a href="/admin/tools/">Operator tools</a><a href="/admin/analytics/" aria-current="page">Analytics</a></nav>':''}</div></header><main id="main" tabindex="-1">${content}</main></body></html>`,{status,headers:HEADERS});
}
const fail=(title,detail,status,verify=false)=>response(title,`<h1>${title}</h1><p>${detail}</p><p><a class="return" href="${verify?'/app/operator-mfa/':'/app/'}">${verify?'Verify owner identity':'Return to account'}</a></p>`,status);
const enabled=e=>e.SUPER_ADMIN_ENABLED==='true'&&e.OPERATOR_ANALYTICS_UI_ENABLED==='true'&&e.OPERATOR_MFA_MODE==='native-owner'&&e.OPERATOR_TOTP_ENABLED==='true'&&e.APP_ENV==='production'&&e.APP_ORIGIN===ORIGIN&&e.APP_PRIMARY_HOST_TARGET==='apex-primary'&&e.AUTH_PRODUCTION_APPROVED==='true'&&e.REQUIRE_CLOUDFLARE_ACCESS!=='true'&&!e.AUTH_LOCAL_DEV&&!e.TEST_COMMERCE&&!e.AUTH_EMAIL_MODE&&typeof e.OPERATOR_TOTP_OWNER_ID==='string'&&SAFE_ID.test(e.OPERATOR_TOTP_OWNER_ID);
function metadataAllowed(request){
 const h=request.headers,site=h.get('sec-fetch-site'),origin=h.get('origin');
 return !h.get('purpose')?.toLowerCase().includes('prefetch')&&!h.get('sec-purpose')?.toLowerCase().includes('prefetch')&&['same-origin','none'].includes(site)&&(!origin||origin===ORIGIN);
}
function row(title,detail,state){return `<li><h3>${title}</h3><span class="badge">${state}</span><p>${detail}</p></li>`;}
function panel(id,title,description,rows){return `<section class="panel" aria-labelledby="${id}"><h2 id="${id}">${title}</h2><p class="muted">${description}</p><ul class="coverage">${rows.join('')}</ul></section>`;}
const render=()=>response('Analytics',`<h1>Analytics</h1><p class="muted">Measurement readiness for customer acquisition and public product interactions.</p><aside class="notice" aria-labelledby="status"><h2 id="status">Measurement source not connected</h2><p>There is no authorized production aggregate source attached to this screen. No figures are available. Owner verification is not permission to read analytics data.</p></aside>${
panel('coverage','Report coverage','These reports require a server-owned, consent-aware aggregate source and separately authorized read scope.',[
 row('Campaign arrivals','First-party source, medium and approved campaign categories for Instagram, Facebook, Google and other arrivals.','Unavailable'),
 row('Direct customer actions','Broad catalogue actions and independently verified account, payment and publication milestones. Checkout requests are not purchases.','Unavailable'),
 row('Studio acquisition and operations','Separate direct and Studio outcomes; no client, photo, proof or guest content.','Unavailable'),
 row('Published invitation visits and responses','Protected guest and invitation surfaces are outside this measurement scope. Separate policy required.','Excluded')
])}${
panel('consent','Consent and destinations','This module does not collect events, load tracking tags or send information to advertising services.',[
 row('Optional analytics','No production collection authority established by this screen. A real report requires current explicit permission.','Not connected'),
 row('Marketing attribution','Requires independently approved purpose and bounded campaign taxonomy. Denied and unmeasured traffic cannot be inferred.','Not connected'),
 row('Google Ads and Google Analytics','No destination connected by this module. Basic consent mode required before any future integration.','Not connected'),
 row('Meta / Instagram and Facebook','No Pixel or Conversions API connected by this module. Separate provider-specific approval required.','Not connected')
])}<p class="foot">Unique visitors, consent-denied proportion, conversion rates, ad spend and return on ad spend are unavailable, not zero. No guest, biometric or private project data is displayed.</p><p><a class="return" href="${HUB}">← Return to operator tools</a></p>`,200,true);

// Exact future route adapter, deliberately not attached to app or workbench.
// Only displays readiness status; no provider reads, store queries or fictional metrics.
export async function handleNativeAnalytics(request,env){
 const url=new URL(request.url);
 if(url.pathname!==PATH&&url.pathname!==PATH.slice(0,-1))return null;
 if(!enabled(env)||url.origin!==ORIGIN)return fail('Not available','This operator tool is disabled.',404);
 if(request.method!=='GET')return fail('Method unavailable','This page is read only.',405);
 if(url.search||url.hash)return fail('Invalid request','Open the analytics page without parameters.',400);
 if(!metadataAllowed(request))return fail('Access denied','Open this page from your signed-in Shubhavele account.',403);
 try{
  const user=await getIdentity(request,env);
  if(user?.emailVerified!==true)return fail('Sign in required','Sign in to your verified account before opening this page.',401);
  const proof=await resolveNativeOperatorAssurance(request,env);
  if(user.id!==env.OPERATOR_TOTP_OWNER_ID||proof?.subject!==user.id)return fail('Access not confirmed','Fresh owner verification is required.',403,user.id===env.OPERATOR_TOTP_OWNER_ID);
  // Native proof alone does not allow analytics reads. No read grant or reader is
  // defined until privacy policy, exact scope, audit and aggregate contracts exist.
  return render();
 }catch{return fail('Temporarily unavailable','The service could not verify access. Please try again later.',503);}
}

