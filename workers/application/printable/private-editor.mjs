import {PRINTABLE_PRIVATE_EDITOR as EDITOR,PRINTABLE_PRIVATE_ASSET as ASSET,PRINTABLE_ASSET_ROLES as ROLES,printableAssetKey,printablePrivateRelease,printableReleaseFingerprint} from './release-gate.mjs';
import {handlePrintablePrivate,requirePrintableNativeOwner} from './private-drafts.mjs';
const headers={'cache-control':'private, no-store, max-age=0','x-robots-tag':'noindex,nofollow,noarchive','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin'};
const deny=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
function html(g){
 const path=role=>ASSET+g.assets[role].sha256,integrity=role=>'sha256-'+btoa(String.fromCharCode(...g.assets[role].sha256.match(/../g).map(x=>parseInt(x,16))));
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Printable invitations | Shubhavele</title><link rel="stylesheet" href="/app/studio.css"><link rel="stylesheet" href="'+path('style')+'" integrity="'+integrity('style')+'"></head><body><a class="printable-account-skip" href="#printable-entry">Skip to printable invitation</a><header class="studio-header"><div class="studio-wrap studio-header-row"><a class="studio-wordmark" href="/app/" aria-label="Shubhavele account"><img src="/brand/brand-symbol.webp" alt="" width="28" height="28">Shubhavele</a><nav aria-label="Account"><a href="/app/">Your account</a></nav></div></header><div id="printable-entry" tabindex="-1"><section class="studio-wrap"><p id="printable-entry-notice" role="status">Checking private printable preview availability…</p></section><div id="normal-printable" data-font-display="'+path('display')+'" data-font-ui="'+path('ui')+'" data-font-kannada="'+path('kannada')+'" hidden></div></div><noscript><p>Printable card editing requires JavaScript. No public download or payment is available.</p></noscript><script type="module" src="'+path('script')+'" integrity="'+integrity('script')+'"></script></body></html>';
}
async function asset(e,g,role){
 const claim=g.assets[role],obj=await e.DRAFTS.get(printableAssetKey(claim.sha256));
 if(!obj||obj.size!==claim.bytes)return null;
 const bytes=await obj.arrayBuffer();
 return bytes.byteLength===claim.bytes&&await digest(bytes)===claim.sha256?bytes:null;
}
const csp="default-src 'self'; script-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export async function handlePrintableProduction(request,e){
 const u=new URL(request.url);
 if(e.APP_ENV!=='production'||!u.pathname.startsWith('/api/printable/'))return null;
 const g=printablePrivateRelease(e);
 if(!g||u.origin!==e.APP_ORIGIN||request.headers.get('sec-fetch-site')==='cross-site')return deny(404,'not_found');
 const scope={ownerId:g.ownerId,expiresMs:g.expiresAt};
 try{
  const session=await requirePrintableNativeOwner(request,e,scope);
  if(!session)return deny(404,'not_found');
  const current=async()=>{if(!await requirePrintableNativeOwner(request,e,scope,session.sessionId))return false;const latest=printablePrivateRelease(e);return Boolean(latest&&printableReleaseFingerprint(latest)===printableReleaseFingerprint(g));};
  if(u.pathname===EDITOR){
   if(request.method!=='GET'||u.search)return deny(404,'not_found');
   // Do not render a shell that points to missing or corrupt private assets.
   for(const role of Object.keys(ROLES))if(!await asset(e,g,role))return deny(503,'printable_evaluation_unavailable');
   if(!await current())return deny(404,'not_found');
   return new Response(html(g),{headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':csp,'x-frame-options':'DENY'}});
  }
  if(u.pathname.startsWith(ASSET)){
   if(request.method!=='GET'||u.search)return deny(404,'not_found');
   const role=Object.keys(ROLES).find(k=>u.pathname===ASSET+g.assets[k].sha256);
   if(!role)return deny(404,'not_found');
   const bytes=await asset(e,g,role);
   if(!bytes)return deny(503,'printable_evaluation_unavailable');
   if(!await current())return deny(404,'not_found');
   return new Response(bytes,{headers:{...headers,'content-type':ROLES[role].type}});
  }
  const res=await handlePrintablePrivate(request,e,{ownerEvaluation:scope});
  if(!res||!await current())return deny(404,'not_found');
  if(u.pathname==='/api/printable/capabilities'&&request.method==='GET'&&res.ok){
   const value=await res.json();
   if(value.ownerId!==g.ownerId)return deny(404,'not_found');
   // A capability must not advertise missing or corrupt artifacts.
   for(const role of Object.keys(ROLES))if(!await asset(e,g,role))return deny(503,'printable_evaluation_unavailable');
   if(!await current())return deny(404,'not_found');
   return new Response(JSON.stringify({...value,evaluation:'private-owner',evaluationExpiresMs:g.expiresAt,delivery:'private-worker-v1',accountPath:EDITOR,releaseFingerprint:printableReleaseFingerprint(g)}),{status:200,headers:res.headers});
  }
  return res;
 }catch{return deny(503,'printable_evaluation_unavailable');}
}
