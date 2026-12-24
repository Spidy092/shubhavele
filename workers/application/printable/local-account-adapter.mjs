import {handlePrintableProduction} from './private-editor.mjs';
import {getIdentity} from '../auth.mjs';
import {handlePrintablePrivate} from './private-drafts.mjs';
import {localPrintableOrigin,PRINTABLE_API_PREFIX} from '../../../src/printable/normal-entry-contract.mjs';
const ownerScope=id=>typeof id==='string'&&id.length>0&&id.length<=200&&!/[\s\u0000-\u001f\u007f]/u.test(id);
const evaluationDeadline=value=>typeof value==='string'&&/^\d{13}$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null;
const deny=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow,noarchive','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin'}});
/** Exact insertion seam after the normal app's primary-origin and auth handler.
 * Returns null for all disabled/nonlocal/other namespaces, so the existing app
 * remains authoritative. No production configuration invokes it. */
export async function handlePrintableLocalAccount(request,env){
 const url=new URL(request.url);
 const production=await handlePrintableProduction(request,env);if(production)return production;
 if(!url.pathname.startsWith(PRINTABLE_API_PREFIX)||env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.PRINTABLE_PRIVATE_DRAFTS!=='true'||env.APP_PRIMARY_HOST_TARGET!==undefined||!localPrintableOrigin(env.APP_ORIGIN)||!ownerScope(env.PRINTABLE_REVIEW_OWNER_ID))return null;
 const expiry=evaluationDeadline(env.PRINTABLE_REVIEW_EXPIRES_MS);
 if(expiry===null||expiry<=Date.now())return deny(403,'printable_evaluation_expired');
 // Match the existing origin/CSRF rule before reading the normal session.
 if(url.origin!==env.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site'||(['POST','PUT'].includes(request.method)&&request.headers.get('origin')!==env.APP_ORIGIN))return deny(403,'invalid_origin');
 try{
  // Exact signed same-origin cookie surface. Ignore supplied identity,
  // bearer/role and other headers.
  const cookie=request.headers.get('cookie');
  const identity=cookie?await getIdentity(new Request(env.APP_ORIGIN+'/api/auth/get-session',{headers:{cookie}}),env):null;
  const capability=url.pathname===PRINTABLE_API_PREFIX+'capabilities'&&request.method==='GET';
  if(identity&&(identity.id!==env.PRINTABLE_REVIEW_OWNER_ID||identity.emailVerified!==true))return deny(403,'printable_evaluation_not_granted');
  if(!capability&&!identity)return deny(401,'verified_sign_in_required');
  const r=await handlePrintablePrivate(request,env,{ownerEvaluation:{ownerId:env.PRINTABLE_REVIEW_OWNER_ID,expiresMs:expiry}});
  if(expiry<=Date.now())return deny(403,'printable_evaluation_expired');
  if(r&&capability&&r.ok){const value=await r.json();if(value.ownerId!==null&&value.ownerId!==env.PRINTABLE_REVIEW_OWNER_ID)return deny(403,'printable_evaluation_not_granted');return new Response(JSON.stringify({...value,evaluation:'private-owner',evaluationExpiresMs:expiry}),{status:r.status,headers:r.headers});}
  return r;
 }catch{return deny(503,'printable_evaluation_unavailable');}
}
/** Local rehearsal uses the actual normal application, without editing it. */
export function withPrintableLocalAccount(base){
 if(!base||typeof base.fetch!=='function')throw TypeError('existing_application_required');
 return {...base,async fetch(request,env,ctx){
  return (await handlePrintableLocalAccount(request,env))??base.fetch(request,env,ctx);
 }};
}
