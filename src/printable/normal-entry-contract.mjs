// Reserved product/account route, not an animated celebration template or studio route.
// Importing this contract does not register a route or enable billing.
import {PRINTABLE_CANDIDATES,PRINTABLE_V1,exact} from './private-contract.mjs';
export const PRINTABLE_ACCOUNT_PATH='/app/printable/';
export const PRINTABLE_OWNER_EDITOR_PATH='/api/printable/editor/';
export const PRINTABLE_OWNER_ORIGIN='https://shubhavele.life';
export const PRINTABLE_API_PREFIX='/api/printable/';
export const PRINTABLE_SIGN_IN_PATH='/app/';
const LOOPBACK=new Set(['localhost','127.0.0.1','[::1]']);
export function localPrintableOrigin(value){
 try{const u=new URL(value);return typeof value==='string'&&u.origin===value&&['http:','https:'].includes(u.protocol)&&LOOPBACK.has(u.hostname)&&!u.username&&!u.password;}catch{return false;}
}
// Only explicit standalone local rehearsal may compose the route; hosted builds
// cannot opt-in merely by setting a flag or spoofing a path/query.
export function printableLocalBuild(env){
 return env.PRINTABLE_ACCOUNT_REVIEW_BUILD==='true'&&env.CF_PAGES===undefined&&env.CF_PAGES_BRANCH===undefined&&env.CF_PAGES_URL===undefined&&env.SHUBHAVELE_PAGES_SITE_TARGET===undefined&&localPrintableOrigin(env.PRINTABLE_ACCOUNT_REVIEW_ORIGIN);
}
export function checkedPrintableCapability(value){
 if(value?.evaluation!=='private-owner'||!Number.isSafeInteger(value.evaluationExpiresMs)||value.evaluationExpiresMs<=Date.now()||value.privateDrafts!==true||value.exportAvailable!==false||!(value.ownerId===null||typeof value.ownerId==='string'&&value.ownerId.length>0)||!Array.isArray(value.candidates)||value.candidates.length!==PRINTABLE_CANDIDATES.length)return null;
 const seen=new Set();
 for(const actual of value.candidates){
  const expected=PRINTABLE_CANDIDATES.find(x=>x.id===actual?.id);
  if(!expected||seen.has(actual.id)||actual.state!=='private-candidate'||actual.designId!==expected.designId||actual.exportAvailable!==false||!exact(actual.pins,Object.keys(PRINTABLE_V1))||Object.entries(PRINTABLE_V1).some(([k,v])=>actual.pins[k]!==v))return null;
  seen.add(actual.id);
 }
 // Price metadata is deliberately not a quote or purchase authorization.
 const protectedEditor=value.delivery==='private-worker-v1';
 if(protectedEditor&&(!value.ownerId||value.accountPath!==PRINTABLE_OWNER_EDITOR_PATH||typeof value.releaseFingerprint!=='string'||value.releaseFingerprint.length<324||value.releaseFingerprint.length>600))return null;
 if(!protectedEditor&&(value.delivery!==undefined||value.releaseFingerprint!==undefined||value.accountPath!==undefined))return null;
 return {evaluation:'private-owner',evaluationExpiresMs:value.evaluationExpiresMs,ownerId:value.ownerId,privateDrafts:true,exportAvailable:false,accountPath:protectedEditor?PRINTABLE_OWNER_EDITOR_PATH:PRINTABLE_ACCOUNT_PATH,releaseFingerprint:protectedEditor?value.releaseFingerprint:null};
}
