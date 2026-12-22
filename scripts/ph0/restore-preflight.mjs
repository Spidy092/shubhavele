// Offline evidence validator. No provider, filesystem paths, or route changes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const roles = Object.freeze({
  // Keep in step with the D1 and R2 bindings in the application Worker.
  // A live HTML object does not contain the private upload or public image bytes.
  'customer-invitations':['DB','DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'],
  'photo-studio':['DB','PROOFS'],
});
export function restoreInventoryRoles(product) {
  return typeof product==='string'&&Object.hasOwn(roles,product)?[...roles[product]]:[];
}

const id = value => typeof value==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const sha = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const tally = value => Number.isSafeInteger(value) && value>=0;
const arr = value => Array.isArray(value) ? Array.from(value) : [];
const exactSet = (a,b) => a.length===b.size && new Set(a).size===a.length && a.every(value=>b.has(value));
const scopeMatches = (a,b) => a?.product===b?.product && a?.scopeRef===b?.scopeRef;

export function checkRestoreEvidence(evidence) {
  const errors = new Set();
  const scope = evidence?.scope;
  const scopedRoles = restoreInventoryRoles(scope?.product);
  if (!scopedRoles.length || !id(scope?.scopeRef)) errors.add('invalid-scope');
  const source=evidence?.source, target=evidence?.target;
  if (!id(source?.groupRef) || !id(target?.groupRef) || source.groupRef===target.groupRef ||
      target?.routing!=='isolated' || !id(source?.snapshotRef)) errors.add('target-not-isolated');

  const entries = arr(evidence?.inventory);
  const expectedRoles = new Set(scopedRoles);
  if (!expectedRoles.size || !exactSet(entries.map(e=>e?.role),expectedRoles)) errors.add('incomplete-inventory');
  const sourceRefs = entries.map(e=>e?.sourceRef), targetRefs = entries.map(e=>e?.targetRef);
  if (![...sourceRefs,...targetRefs].every(id) ||
      new Set([...sourceRefs,...targetRefs]).size !== 2*entries.length) errors.add('bindings-not-distinct');
  for (const entry of entries) {
    if (!scopeMatches(entry?.scope,scope) || entry?.sourceGroupRef!==source?.groupRef ||
        entry?.targetGroupRef!==target?.groupRef || entry?.snapshotRef!==source?.snapshotRef) errors.add('wrong-inventory-scope');
    if (!sha(entry?.expectedDigest) || entry?.expectedDigest!==entry?.observedDigest ||
        !tally(entry?.expectedCount) || entry?.expectedCount!==entry?.observedCount) errors.add('inventory-mismatch');
  }

  const current = evidence?.currentDenials;
  const required = arr(current?.denyRefs);
  if (!scopeMatches(current?.scope,scope) || current?.origin!=='independent-current-control' ||
      !id(current?.observationRef) || current.observationRef===source?.snapshotRef ||
      !id(current?.barrierRef) || current?.coverage!=='complete-through-barrier' ||
      !Array.isArray(current?.denyRefs) || !required.every(id) || required.length!==new Set(required).size) {
    errors.add('current-denial-evidence-missing');
  }

  const replay = evidence?.replay, applied = arr(replay?.appliedDenials);
  if (!scopeMatches(replay?.scope,scope) || replay?.targetGroupRef!==target?.groupRef ||
      replay?.observationRef!==current?.observationRef || replay?.barrierRef!==current?.barrierRef ||
      !Array.isArray(replay?.appliedDenials) || !exactSet(applied,new Set(required))) {
    errors.add('denial-replay-incomplete');
  }

  const probes = evidence?.checks, denials = arr(probes?.denied);
  if (!scopeMatches(probes?.scope,scope) || probes?.targetGroupRef!==target?.groupRef ||
      probes?.barrierRef!==current?.barrierRef || !Array.isArray(probes?.denied) ||
      !exactSet(denials.map(e=>e?.ref),new Set(required)) ||
      !denials.every(e=>e?.result==='denied')) errors.add('denial-parity-unverified');
  if (!id(probes?.positiveControl?.ref) || required.includes(probes.positiveControl.ref) ||
      probes?.positiveControl?.result!=='allowed') errors.add('positive-control-unverified');

  // Passing means these evidence records agree. It is not approval to route.
  return { status:errors.size ? 'blocked' : 'evidence-complete', codes:[...errors] };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  let result;
  try {
    result=checkRestoreEvidence(JSON.parse(readFileSync(0,'utf8')));
  } catch {
    result={status:'blocked',codes:['invalid-evidence-input']};
  }
  process.stdout.write(JSON.stringify(result)+'\n');
  if (result.status==='blocked') process.exitCode=1;
}
