// Synthetic transition evidence only. Inputs are trusted scope/mode snapshots
// and pre-verified opaque processor records, never browser or provider payloads.
const modes = new Set(['local','hybrid','cloud','disabled']);
const token = value => typeof value === 'string' && value.length > 0 && value.trim() === value;
const fence = value => Number.isSafeInteger(value) && value >= 0;
const scopeValid = value => [value?.workspace,value?.project,value?.event].every(token);
const sameScope = (a,b) => a.workspace === b?.workspace && a.project === b?.project && a.event === b?.event;
const checkedRoute = route => scopeValid(route?.scope) && modes.has(route.mode) && fence(route.generation);

/**
 * Called against the currently committed route snapshot, not a requested mode.
 * An eligible result is only a candidate for an atomic generation-checked
 * commit/reply. Durable idempotency, release, and authorization are external.
 */
export function examineCandidateFence(route,evidence) {
  if(!checkedRoute(route))return 'invalid-route';
  if(route.mode==='disabled')return 'disabled';
  if(!token(route.profile))return 'invalid-route';
  if(!sameScope(route.scope,evidence?.scope))return 'wrong-scope';
  if(!fence(evidence.generation) || evidence.generation!==route.generation)return 'stale-generation';
  if(evidence.mode!==route.mode)return 'inactive-mode';
  if(evidence.profile!==route.profile)return 'incompatible-profile';
  return 'eligible-for-current-generation-check';
}

const gate = 'eligible-for-current-generation-check';
const sameIndex = (route,evidence) => examineCandidateFence(route,evidence)===gate &&
  token(route.indexRevision) && evidence.indexRevision===route.indexRevision;
const ids = value => Array.isArray(value) && Array.from(value).every(token) && new Set(value).size===value.length;

/**
 * A checked index mutation acknowledgment is not visibility. This fixture
 * probes an independently available query path after cutover using a known
 * synthetic photo set. The receipt of that challenge must match everything
 * about the committed route. Neither receipt constitutes guest release.
 */
export function examineIndependentReadiness(route,{visible,probe}={}) {
  if(!checkedRoute(route))return 'invalid-route';
  if(route.mode==='disabled')return 'disabled';
  if(!token(route.profile))return 'invalid-route';
  if(route.mode==='local')return 'local-only';
  if(!sameIndex(route,visible) || visible.status!=='observed-visible')return 'pending-visibility';
  const expected = route.challenge?.expectedAssetIds;
  if(!token(route.challenge?.id) || !ids(expected) || !expected.length)return 'pending-independent-probe';
  if(!sameIndex(route,probe) || probe.status!=='completed' || probe.fresh!==true ||
     probe.independent!==true || probe.challengeId!==route.challenge.id ||
     !ids(probe.assetIds) || probe.assetIds.length!==expected.length ||
     !expected.every(id=>probe.assetIds.includes(id)))return 'pending-independent-probe';
  return 'current-independent-probe-verified';
}
