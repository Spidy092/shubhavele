// DEV-24/D21/D22: provider qualification boundary; no real model execution,
// network, model downloads, guest route, embedding or release capability.
// The trusted caller MUST obtain approval from independent control storage.
// A digest binds evidence; it does not establish the truth of a license or audit.
import { createHash } from 'node:crypto';
import { collectSyntheticCandidates, isSyntheticManifest } from './candidate-scan.mjs';

const purpose='event-private-discovery';
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const token=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._-]{0,127}$/.test(x);
const fixture=x=>token(x)&&x.startsWith('fixture-');
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const epoch=x=>Number.isSafeInteger(x)&&x>0;
const modes=['local','hybrid','cloud'];
const dossierKeys=['provider','profile','purpose','syntheticOnly','mode','codeSha256','runtimeSha256','detectorSha256','embedderSha256','preprocessSha256','configSha256','dimensions','metric'];
const evidenceKeys=['codeLicense','detectorWeightLicense','embedderWeightLicense','detectorTrainingRights','embedderTrainingRights','dependencyReview','modelSecurity','accuracyCalibration','privacyRetention','spendApproval','operationalReview'];
const approvalKeys=['record','state','dossierSha256','syntheticOnly','purpose','validFrom','validUntil','evidence'];
const canonical=x=>JSON.stringify(x,Object.keys(x).sort()); // all dossier values are primitive
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
function validDossier(x){
 return exact(x,dossierKeys)&&token(x.provider)&&token(x.profile)&&x.purpose===purpose&&typeof x.syntheticOnly==='boolean'&&
  modes.includes(x.mode)&&['codeSha256','runtimeSha256','detectorSha256','embedderSha256','preprocessSha256','configSha256'].every(k=>sha(x[k]))&&
  Number.isSafeInteger(x.dimensions)&&x.dimensions>0&&x.dimensions<=8192&&['cosine','euclidean','fixture-class'].includes(x.metric)&&
  (x.syntheticOnly?fixture(x.provider)&&fixture(x.profile):x.metric!=='fixture-class'&&!fixture(x.provider)&&!fixture(x.profile));
}
function approvalValid(a,x,at){
 return exact(a,approvalKeys)&&token(a.record)&&a.state==='approved'&&a.syntheticOnly===x.syntheticOnly&&a.purpose===purpose&&
  sha(a.dossierSha256)&&a.dossierSha256===digest(x)&&epoch(a.validFrom)&&epoch(a.validUntil)&&epoch(at)&&
  a.validFrom<=at&&at<a.validUntil&&exact(a.evidence,evidenceKeys)&&evidenceKeys.every(k=>sha(a.evidence[k]))&&
  (!x.syntheticOnly||fixture(a.record));
}
const hold=reason=>({state:'manual-only',reason});
export function processorDossierDigest(x){if(!validDossier(x))throw TypeError('Invalid provider dossier');return digest(x);}
/**
 * This is an eligibility check on already independently reviewed records.
 * Production activation intentionally has no switch or dispatch implementation
 * here. Even structurally complete real approvals stay held pending the separate
 * authorized production implementation/review.
 */
export function examineProviderQualification({dossier,approval,at}={}){
 try{
  if(!validDossier(dossier))return hold('invalid-dossier');
  if(!approvalValid(approval,dossier,at))return hold('missing-or-stale-independent-review');
  if(!dossier.syntheticOnly)return hold('real-processing-disabled');
  return {state:'fixture-provider-qualified',dossierSha256:digest(dossier),record:approval.record};
 }catch{return hold('invalid-dossier');}
}
const approvalIdentity=a=>JSON.stringify([a.record,a.dossierSha256,a.syntheticOnly,a.purpose,a.validFrom,a.validUntil,...evidenceKeys.map(k=>a.evidence[k])]);
/**
 * Local synthetic provider interface. It enumerates the EXACT immutable manifest
 * with page envelopes from candidate-scan; it may not return raw data or
 * release rights. The consent-aware caller still owns one-use probes and
 * transactional candidate storage. Every page is bracketed by fresh review
 * and the existing independently read consent/route/index stamp.
 */
export async function collectQualifiedFixtureProvider({enabled=false,dossier,manifest,readApproval,readGate,readPage,now}={}){
 if(enabled!==true)return hold('disabled');
 try{
  const d=structuredClone(dossier),m=structuredClone(manifest);
  // Real origin/subject/adapter must never pass this fixture-only lane.
  if(!validDossier(d)||!d.syntheticOnly||!isSyntheticManifest(m)||d.profile!==m.stamp.profile||
     d.mode!==m.stamp.mode||![readApproval,readGate,readPage,now].every(f=>typeof f==='function'))return hold('invalid-fixture-provider');
  const first=await readApproval(processorDossierDigest(d));
  if(examineProviderQualification({dossier:d,approval:first,at:now()}).state!=='fixture-provider-qualified')
   return hold('missing-or-stale-independent-review');
  const pin=approvalIdentity(first);
  async function guardedRead(){
   const a=await readApproval(processorDossierDigest(d));
   if(examineProviderQualification({dossier:d,approval:a,at:now()}).state!=='fixture-provider-qualified'||approvalIdentity(a)!==pin)return null;
   // Recheck qualification after asynchronous consent-authority read too.
   const gate=await readGate();
   const post=await readApproval(processorDossierDigest(d));
   if(examineProviderQualification({dossier:d,approval:post,at:now()}).state!=='fixture-provider-qualified'||approvalIdentity(post)!==pin)return null;
   return gate;
  }
  // Existing exhaustive coverage, invalid/foreign IDs, malformed pages,
  // consent withdrawal and route-generation checks remain authoritative.
  return await collectSyntheticCandidates({enabled:true,manifest:m,readGate:guardedRead,readPage});
 }catch{return hold('provider-unavailable');}
}
