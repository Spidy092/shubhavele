// Build/server only. Never import into a browser/client script.
// A trusted protected build configuration is the source of owner approval;
// this code verifies the exact approved bytes, not a person's legal authority.
import { renderApprovedPolicy } from '../../tools/rehearsal/public-policy-preflight.mjs';
import { resolvePublicBuild, customerPrimaryOrigin, knownPagesMain, PRODUCTION_TARGET } from './public-site-target.mjs';

const PROFILE='google-legal';
const ROUTES=Object.freeze(['/privacy/','/terms/','/contact/']);
const keys=(o,k)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(i=>Object.hasOwn(o,i));
const exactManifest=['schema','environment','origin','consentPrivacyUrl','brand','operator','operatorType','operatorAddress','supportEmail','supportPhone','salesEmail','grievanceName','grievanceRole','grievanceEmail','grievancePhone','effectiveDate','description','googleDataUse','privacy','previewTerms'];
const privacyFields=['collection','purposes','sharing','retention','deletion'];
const approvalFields=['profile','decision','approvedOn','reference','sha256'];
const error=()=>new Error('Approved public legal pages are not configured for this build or the exact approved policy bundle failed validation.');
const placeholders=v=>typeof v==='string'&&/\[(?:[^\]\n]{1,100})\]|\b(?:placeholder|not yet approved|pending approval|to be confirmed)\b/i.test(v);

export function loadApprovedPublicLegal(env,now=new Date()){
 const mode=env.SHUBHAVELE_PUBLIC_LEGAL_MODE, input=env.SHUBHAVELE_PUBLIC_LEGAL_BUNDLE;
 if(mode===undefined&&input===undefined)return null; // normal locked build
 if(typeof input!=='string'||input.length===0||input.length>120000||!['local-rehearsal','owner-approved-main'].includes(mode))throw error();
 try{
  const release=resolvePublicBuild(env);
  const ORIGIN=customerPrimaryOrigin(release.target);
  if(!ORIGIN||release.origin!==ORIGIN+'/')throw error();
  if(mode==='local-rehearsal'){
   if(env.CF_PAGES!==undefined||env.SHUBHAVELE_PAGES_SITE_TARGET!==release.target)throw error();
  }else{
   // Require actual environment intended for the known Pages production main
   // build, independently of a manually supplied final-origin override.
   if(!knownPagesMain(env)||release.target!==PRODUCTION_TARGET)throw error();
  }
  const bundle=JSON.parse(input);
  if(!keys(bundle,['manifest','approval']))throw error();
  const {manifest:m,approval}=bundle;
  if(!keys(m,exactManifest)||!keys(m.privacy,privacyFields)||!keys(approval,approvalFields)||
    m.origin!==ORIGIN||m.consentPrivacyUrl!==ORIGIN+'/privacy/'||m.brand!=='Shubhavele'||approval.profile!==PROFILE||
    [...Object.values(m),...Object.values(m.privacy)].some(placeholders))throw error();
  // No alternate Cashfree or earlier Google receipt can approve these bytes.
  const result=renderApprovedPolicy(PROFILE,m,approval,now);
  if(result.status!=='local-bundle-only'||!result.pages)throw error();
  const expected=['homepage-fragment.html',...ROUTES.map(r=>r.slice(1)+'index.html')];
  if(!keys(result.pages,expected))throw error();
  /** @type {Record<string, string>} */
  const pages={};
  let home=result.pages['homepage-fragment.html'];
  for(const route of ROUTES){
   const raw=result.pages[route.slice(1)+'index.html'];
   // Local fixtures are unmistakably rehearsal output, NEVER accepted in CF
   // build contexts. Production uses the exact approved renderer page bytes.
   pages[route]=mode==='local-rehearsal'?raw.replace('<head>','<head><meta name="robots" content="noindex,nofollow">').replace('<main>','<main><p role="status">Synthetic local legal-page rehearsal; not published terms.</p>'):raw;
  }
  if(mode==='local-rehearsal')home='<p role="status">Synthetic local legal-page rehearsal; not published terms.</p>'+home;
  return Object.freeze({routes:ROUTES,pages:Object.freeze(pages),homepageFragment:home,publicSupport:Object.freeze({email:m.supportEmail,phone:m.supportPhone})});
 }catch{
  // Never print the private approval reference, proposed legal identity or email
  // address on CI failure. Nothing is rendered when a gate is invalid.
  throw error();
 }
}
