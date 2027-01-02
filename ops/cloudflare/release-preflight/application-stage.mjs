// Staging-only contract. No provider client, credential, deployment, or traffic mutation.
// Production wiring requires independently verified private evidence and provider adapters.
import {createHash} from 'node:crypto';
import {normalizeReleasePlan} from './main-release-plan.mjs';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const matches = (snapshot,plan,version) => snapshot?.target===plan.target &&
  snapshot?.inventoryDigest===plan.inventoryDigest && snapshot?.version===version;
export async function stageApplicationRelease(input, context, artifact, adapters) {
  const plan=normalizeReleasePlan(input,context);
  if(plan.surface!=='application') throw Error('Only existing application Worker may be staged');
  if(!Buffer.isBuffer(artifact)||!artifact.length) throw Error('Candidate artifact missing');
  const bytes=Buffer.from(artifact);
  if(sha256(bytes)!==plan.artifactDigest) throw Error('Candidate artifact digest mismatch');
  const {evidence,provider}=adapters??{};
  if(!evidence||!provider||!await evidence.verifyReviewedRelease(plan))
    throw Error('Independent verified evidence required');
  const before=await provider.readActive(plan.target);
  if(!matches(before,plan,plan.previousVersion)||before.percentage!==100)
    throw Error('Active version or exact inventory changed');
  if(!await provider.verifyRollback(plan.target,plan.previousVersion,plan.inventoryDigest))
    throw Error('Known-good rollback not verified');
  // Fresh reread before the inactive upload, which does not change traffic.
  const current=await provider.readActive(plan.target);
  if(!matches(current,plan,plan.previousVersion)||current.percentage!==100)
    throw Error('Active version or inventory changed before staging');
  const candidate=await provider.stageInactive(plan.target,bytes,plan.commit);
  if(!uuid.test(candidate??'')||candidate===plan.previousVersion)
    throw Error('Invalid inactive version receipt; reconcile before retry');
  const staged=await provider.readInactive(plan.target,candidate);
  if(!matches(staged,plan,candidate)||staged.active!==false||
      staged.commit!==plan.commit||staged.artifactDigest!==plan.artifactDigest)
    throw Error('Inactive candidate readback mismatch; do not promote');
  const after=await provider.readActive(plan.target);
  if(!matches(after,plan,plan.previousVersion)||after.percentage!==100)
    throw Error('Active version or inventory changed while staging; do not promote');
  return Object.freeze({status:'inactive-awaiting-authorization',candidate,previousVersion:plan.previousVersion});
}
