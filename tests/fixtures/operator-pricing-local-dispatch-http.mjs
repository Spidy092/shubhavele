// Test-only composition. Never import into the product Worker.
// Native assurance intentionally remains production-shaped; the fixture uses
// synthetic in-memory Requests/DB only. The separate dispatcher remains
// development-only and requires the SAME disposable private D1 identity.
import {getIdentity,resolveNativeOperatorAssurance} from '../../workers/application/auth.mjs';
import {parseOperatorPricingForm} from '../../workers/application/operator-pricing.mjs';
import {executeNativePricing} from '../../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent} from '../../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {dispatchLocalPricingPublication} from '../../tools/rehearsal/operator-pricing-public-dispatch.mjs';
const origin='https://shubhavele.life',prefix='/__fixture/operator/pricing/';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex,nofollow,noarchive'}});
const sameProof=(a,b)=>b&&a.subject===b.subject&&a.sessionId===b.sessionId&&a.issuedAt===b.issuedAt&&a.expiresAt===b.expiresAt;
const status=r=>r.ok?200:({pricing_publish_scope_required:403,invalid_command:400,operation_conflict:409,conflict_or_unapproved_draft:409,version_conflict:409,stale_private_selection:409,not_published:409,retry_requires_fresh_revalidation:503,unavailable:503}[r.error]??503);
async function parse(req){
 if(req.headers.get('content-type')!=='application/x-www-form-urlencoded'||!req.body)return null;
 const reader=req.body.getReader();let text='',bytes=0;
 try{const decoder=new TextDecoder('utf-8',{fatal:true});
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return null}text+=decoder.decode(value,{stream:true})}
  text+=decoder.decode();
 }catch{return null}finally{reader.releaseLock()}
 const p=new URLSearchParams(text),keys=['action','offerId','privateRevision','expectedPublicVersion','operationId'];
 if([...p.keys()].length!==keys.length||!keys.every(k=>p.getAll(k).length===1))return null;
 const action=p.get('action'),revision=p.get('privateRevision'),version=p.get('expectedPublicVersion');
 const integer=s=>/^(0|[1-9][0-9]{0,15})$/.test(s)&&Number.isSafeInteger(Number(s));
 if(!integer(version)||(action==='publish'?!integer(revision)||revision==='0':action!=='withdraw'||revision!==''))return null;
 return {action,offerId:p.get('offerId'),privateRevision:action==='withdraw'?null:Number(revision),expectedPublicVersion:Number(version),operationId:p.get('operationId')};
}
export function createFixturePricingDispatchHandler(authEnv,localEnv,store){
 return async request=>{
  const url=new URL(request.url);
  if(localEnv?.TEST_OPERATOR_PRICING_HTTP_FIXTURE!=='enabled'||localEnv.APP_ENV!=='development'||localEnv.AUTH_LOCAL_DEV!=='true'||
    localEnv.DB!==authEnv?.DB||authEnv.APP_ENV!=='production'||authEnv.APP_ORIGIN!==origin||authEnv.OPERATOR_TOTP_OWNER_ID!==localEnv.OPERATOR_TOTP_OWNER_ID||
    localEnv.TEST_OPERATOR_PRICING_PUBLIC_DISPATCH!=='enabled'||authEnv.SUPER_ADMIN_ENABLED!=='true'||authEnv.OPERATOR_PRICING_UI_ENABLED!=='true'||
    authEnv.REQUIRE_CLOUDFLARE_ACCESS==='true'||url.origin!==origin||!['save','select','dispatch'].some(path=>url.pathname===prefix+path))return reply({error:'not_available'},404);
  if(request.method!=='POST')return reply({error:'method_not_available'},405);
  if(url.search||request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')!=='same-origin')return reply({error:'access_denied'},403);
  try{
   const identity=await getIdentity(request,authEnv);
   if(identity?.emailVerified!==true)return reply({error:'sign_in_required'},401);
   if(identity.id!==authEnv.OPERATOR_TOTP_OWNER_ID)return reply({error:'permission_required'},403);
   const proof=await resolveNativeOperatorAssurance(request,authEnv);
   if(!proof||proof.subject!==identity.id)return reply({error:'fresh_verification_required'},403);
   const action=url.pathname.slice(prefix.length);
   if(action==='save'){
    const cmd=await parseOperatorPricingForm(request,true,true);if(!cmd)return reply({error:'invalid_command'},400);
    if(!sameProof(proof,await resolveNativeOperatorAssurance(request,authEnv)))return reply({error:'fresh_verification_required'},403);
    const result=await executeNativePricing(localEnv,proof,cmd);
    if(!sameProof(proof,await resolveNativeOperatorAssurance(request,authEnv)))return reply({error:'verification_expired'},403);
    return reply(await result.json(),result.status);
   }
   const cmd=await parse(request);if(!cmd||action==='select'&&cmd.action!=='publish')return reply({error:'invalid_command'},400);
   if(!sameProof(proof,await resolveNativeOperatorAssurance(request,authEnv)))return reply({error:'fresh_verification_required'},403);
   const result=action==='select'?await recordLocalPricingPublishIntent(localEnv,proof,cmd):await dispatchLocalPricingPublication(localEnv,proof,cmd,store);
   if(!sameProof(proof,await resolveNativeOperatorAssurance(request,authEnv)))return reply({error:'verification_expired'},403);
   return reply(result,status(result));
  }catch{return reply({error:'unavailable'},503)}
 };
}
