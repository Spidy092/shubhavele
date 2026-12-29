// Inactive orchestrator, never instantiates a Cloudflare client or reads secrets.
// Adapters MUST implement the private trusted evidence and conditional write contracts.
// Production wiring is prohibited until their actual semantics are independently verified.
import {createHash} from 'node:crypto';
import {normalizeReleasePlan} from './main-release-plan.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const same=(v,p)=>v?.target===p.target && v?.inventoryDigest===p.inventoryDigest;
const expected=(plan,version)=>Object.freeze({version,inventoryDigest:plan.inventoryDigest});
export async function runMainRelease(input, context, artifact, adapters){
 const plan=normalizeReleasePlan(input,context);
 if(!Buffer.isBuffer(artifact) || !artifact.length) throw Error('Candidate artifact missing');
 const bytes=Buffer.from(artifact);
 if(digest(bytes)!==plan.artifactDigest)
   throw Error('Candidate artifact digest mismatch');
 const {evidence,provider}=adapters??{};
 if(!evidence || !provider || typeof provider.activateIfCurrentSnapshot!=='function' || !await evidence.verifyReviewedRelease(plan))
   throw Error('Independent verified evidence required');
 const before=await provider.readActive(plan.target);
 if(!same(before,plan)||before.version!==plan.previousVersion)
   throw Error('Fresh target inventory or prior version mismatch');
 if(!await provider.verifyRollback(plan.target,plan.previousVersion,plan.inventoryDigest))
   throw Error('Known-good rollback not verified');
 const candidate=await provider.stageInactive(plan.target,bytes,plan.commit);
 if(!uuid.test(candidate??'')||candidate===plan.previousVersion)
   throw Error('Invalid inactive version receipt');
 const staged=await provider.readInactive(plan.target,candidate);
 if(!same(staged,plan)||staged.version!==candidate||staged.commit!==plan.commit||
   staged.artifactDigest!==plan.artifactDigest||staged.active!==false)
   throw Error('Inactive candidate failed verification');
 const current=await provider.readActive(plan.target);
 if(!same(current,plan)||current.version!==plan.previousVersion)
   throw Error('Active release changed before activation');
 // Separate trusted final authority, issued only after evidence and inactive readback.
 if(!await evidence.authorizeActivation(plan,candidate))
   return Object.freeze({status:'inactive-awaiting-authorization',candidate});
 try {
   // MUST atomically compare the active version AND inventory digest; version-only adapters are rejected.
   if(!await provider.activateIfCurrentSnapshot(plan.target,expected(plan,plan.previousVersion),candidate))
     return Object.freeze({status:'activation-not-applied',candidate});
   const active=await provider.readActive(plan.target);
   if(!same(active,plan)||active.version!==candidate||
     !await provider.verifyPostflight(plan.target,candidate))
     throw Error('Postflight failed');
   const final=await provider.readActive(plan.target);
   if(!same(final,plan)||final.version!==candidate)
     return Object.freeze({status:'manual-reconciliation',candidate});
   return Object.freeze({status:'verified-active',candidate});
 } catch {
   // Unknown write result: re-read. Never overwrite a newer release.
   try {
     const active=await provider.readActive(plan.target);
     if(!same(active,plan)) return Object.freeze({status:'manual-reconciliation',candidate});
     if(active.version===plan.previousVersion) return Object.freeze({status:'previous-active',candidate});
     if(active.version!==candidate) return Object.freeze({status:'manual-reconciliation',candidate});
     if(!await provider.activateIfCurrentSnapshot(plan.target,expected(plan,candidate),plan.previousVersion))
       return Object.freeze({status:'manual-reconciliation',candidate});
     const rollback=await provider.readActive(plan.target);
     if(!same(rollback,plan)||rollback.version!==plan.previousVersion||
       !await provider.verifyPostflight(plan.target,plan.previousVersion))
       return Object.freeze({status:'manual-reconciliation',candidate});
     const final=await provider.readActive(plan.target);
     if(!same(final,plan)||final.version!==plan.previousVersion)
       return Object.freeze({status:'manual-reconciliation',candidate});
     return Object.freeze({status:'verified-rollback',candidate});
   } catch {return Object.freeze({status:'manual-reconciliation',candidate});}
 }
}
