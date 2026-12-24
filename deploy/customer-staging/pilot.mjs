import {createRemoteJWKSet,jwtVerify} from 'jose';
import app from '../../workers/application/index.mjs';
import {getIdentity,runAuthMaintenance} from '../../workers/application/auth.mjs';
import {STAGING_ORIGIN} from '../../src/lib/public-site-target.mjs';

const failure = (status,error) => Response.json({error},{status});
const keys = new Map();
async function access(request,env) {
  const issuer = env.ACCESS_ISSUER;
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_AUD || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;
  if (!keys.has(issuer)) keys.set(issuer,createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs')));
  try {
    const {payload}=await jwtVerify(token,keys.get(issuer),{
      issuer,audience:env.ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','sub','email']
    });
    return payload.type==='app';
  } catch { return false; }
}

async function operator(request,env,action) {
  const user=await getIdentity(request,env);
  if (!user?.emailVerified) return failure(401,'verified_login_required');
  if (!env.OPERATOR_ACCESS) return failure(503,'operator_service_unavailable');
  const response=await env.OPERATOR_ACCESS.fetch('https://operator.internal/authorize',{
    method:'POST',redirect:'error',headers:{Cookie:request.headers.get('cookie'),'Content-Type':'application/json'},
    body:JSON.stringify({subject:user.id,action})
  });
  const grant=response.status===200 ? await response.json() : null;
  if (grant?.subject!==user.id || grant.action!==action || grant.mfaVerified!==true ||
      !Number.isSafeInteger(grant.expiresAt) || grant.expiresAt<=Date.now()) return failure(403,'operator_access_required');
  return null;
}

async function dashboard(env) {
  const counts=await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM user) AS customers,
    (SELECT COUNT(*) FROM invitations) AS invitations,
    (SELECT COALESCE(SUM(bytes),0) FROM media) AS privateBytes,
    (SELECT COUNT(*) FROM publication_live WHERE kind='live' AND (expires_at IS NULL OR expires_at>?)) AS hosted,
    (SELECT COUNT(*) FROM publication_jobs WHERE work_state='retry') AS retries,
    (SELECT COUNT(*) FROM payment_orders WHERE state='paid') AS paidOrders,
    (SELECT COUNT(*) FROM commerce_events) AS commerceEvents`).bind(Date.now()).first();
  const rows=Object.entries(counts).map(([key,value])=>'<dt>'+key+'</dt><dd>'+Number(value)+'</dd>').join('');
  return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Super Admin | Shubhavele TEST</title><style>body{font:1rem/1.6 system-ui;background:#fcf6ec;color:#4c1f2e;margin:auto;max-width:42rem;padding:1rem}dl{display:grid;grid-template-columns:1fr auto}dt,dd{padding:.6rem;border-bottom:1px solid #ddccbc}a{color:inherit}</style>
    <main><h1>Super Admin</h1><p>TEST application activity</p><dl>${rows}</dl>
    <a href="/activate/team/">Studio administration</a> · <a href="/app/">Account and sign out</a></main></html>`,
    {headers:{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
}

export function pilot(verify=access) {
  async function route(request,env,ctx) {
    const {origin,pathname:path}=new URL(request.url);
    if (origin!==STAGING_ORIGIN || env.APP_ORIGIN!==origin || env.APP_ENV!=='staging' ||
        env.AUTH_LOCAL_DEV || env.TEST_COMMERCE || env.AUTH_EMAIL_MODE || env.CASHFREE_MODE!=='sandbox' ||
        env.CASHFREE_CLIENT_SECRET || env.CASHFREE_CLIENT_ID || env.PAYMENT_PRICE_PAISA)
      return failure(404,'not_found');
    if (!await verify(request,env)) return failure(403,'private_test_access_required');
    const read=['GET','HEAD'].includes(request.method);
    if (!read && request.headers.get('origin')!==origin) return failure(403,'origin_required');
    if (/^\/(research|product-readiness|sitemap\.xml|i)(\/|$)/.test(path)) return failure(404,'not_found');
    if (path==='/admin/' || path==='/admin') {
      if (!read) return failure(405,'read_only');
      const denial=await operator(request,env,'dashboard.read');
      if (denial?.status===401) return Response.redirect(origin+'/app/?entry=admin',303);
      return denial || dashboard(env);
    }
    if (/^\/(desk|review|activate|api\/(session|studios|team|studio-requests|studio-activation|review|assignments|directory|albums|events|costing))(\/|$)/.test(path)) {
      if (/^\/(api|activate)\/team(\/|$)/.test(path)) {
        const denial=await operator(request,env,'studio.manage');
        if (denial) return denial;
      }
      if (path==='/desk/' && !(await getIdentity(request,env))?.emailVerified)
        return Response.redirect(origin+'/app/?entry=studio',303);
      if (!env.STUDIO) return failure(503,'studio_unavailable');
      const headers=new Headers(request.headers);
      headers.delete('cf-access-jwt-assertion');
      return env.STUDIO.fetch(new Request(request,{headers,redirect:'manual'}));
    }
    if (/^\/(api|preview|share-preview)(\/|$)/.test(path)) {
      if (/^\/api\/(webhooks|admin)(\/|$)/.test(path) || (!read && /\/(orders|publish|unpublish|publication)(\/|$)/.test(path)))
        return failure(403,'test_action_disabled');
      return app.fetch(request,env,ctx);
    }
    return read ? env.ASSETS.fetch(request) : failure(405,'method_not_allowed');
  }
  return {
    async fetch(request,env,ctx) {
      let response;
      try { response=await route(request,env,ctx); }
      catch { response=failure(503,'test_service_unavailable'); }
      const headers=new Headers(response.headers);
      headers.set('Cache-Control','private, no-store');
      headers.set('X-Robots-Tag','noindex, nofollow');
      return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
    },
    scheduled(event,env,ctx) {
      if (env.APP_ENV==='staging' && env.APP_ORIGIN===STAGING_ORIGIN) ctx.waitUntil(runAuthMaintenance(env));
    }
  };
}
export default pilot();
