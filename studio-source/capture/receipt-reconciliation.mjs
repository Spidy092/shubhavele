// Report adapter for already-authorized, normalized receipt evidence.
// Not an event-envelope parser, provider adapter, validator of raw media, or handover.
const ownText = x => typeof x === 'string' && x.length > 0 && x.trim() === x;
const sha256 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const bytes = x => Number.isSafeInteger(x) && x > 0;
const requireValue = (ok, code) => {
  if (!ok) throw Object.assign(new Error(code), {code});
};
const tuple = (...parts) => JSON.stringify(parts);
const ownScope = (row, scope) => row?.workspace === scope.workspace &&
  row?.project === scope.project && row?.event === scope.event;
const sourceKey = ({device, function: functionId, source}) => tuple(device, functionId, source);
const objectKey = ({objectId, objectVersion}) => tuple(objectId, objectVersion);
const identity = row => {
  const {device, function: functionId, source} = row;
  requireValue([device, functionId, source].every(ownText), 'INVALID_SOURCE_IDENTITY');
  return {device, function: functionId, source};
};
const original = row => {
  const {objectId, objectVersion, sha, byteSize} = row;
  requireValue(ownText(objectId) && ownText(objectVersion) && sha256(sha) && bytes(byteSize),
    'INVALID_IMMUTABLE_OBJECT_EVIDENCE');
  return {objectId, objectVersion, sha, byteSize};
};
const bucket = (map, key) => {
  if (!map.has(key)) map.set(key, new Map());
  return map.get(key);
};
const sorted = map => [...map.keys()].sort();

/**
 * Internal Phase 6 evidence slice. Input all belongs to one verified
 * workspace/project/event. An array is a trusted complete eligible source
 * manifest; null means that the total capture population is unknown.
 * Receipts are current normalized observations (exact replay is allowed).
 * Inventory is the independently observed, immutable object/version projection.
 * Do not feed this function raw camera events, staging URLs, or guest input.
 */
export function reconcileCaptureReceipts({scope, manifest, receipts, inventory} = {}) {
  requireValue([scope?.workspace, scope?.project, scope?.event].every(ownText), 'INVALID_CAPTURE_SCOPE');
  requireValue(manifest === null || Array.isArray(manifest), 'MANIFEST_KNOWN_OR_UNKNOWN_REQUIRED');
  requireValue(Array.isArray(receipts) && Array.isArray(inventory), 'INVALID_CAPTURE_EVIDENCE');
  const known = manifest !== null;
  const expected = new Map();
  for (const row of manifest ?? []) {
    requireValue(ownScope(row, scope), 'CAPTURE_EVIDENCE_SCOPE_MISMATCH');
    const item = identity(row), key = sourceKey(item);
    requireValue(!expected.has(key), 'DUPLICATE_MANIFEST_SOURCE');
    expected.set(key, item);
  }
  const objects = new Map();
  for (const row of inventory) {
    requireValue(ownScope(row, scope), 'CAPTURE_EVIDENCE_SCOPE_MISMATCH');
    if (row.kind === 'derivative') continue;
    requireValue(row.kind === 'immutable-original', 'INVENTORY_NOT_IMMUTABLE_ORIGINAL');
    const object = original(row);
    bucket(objects,objectKey(object)).set(tuple(object.sha,object.byteSize),object);
  }
  const observed = new Map(), evidence = new Map();
  for (const row of receipts) {
    requireValue(ownScope(row, scope), 'CAPTURE_EVIDENCE_SCOPE_MISMATCH');
    const item = identity(row), key = sourceKey(item);
    observed.set(key,item);
    let receipt;
    switch(row.status) {
      case 'verified': receipt = {status:'verified', ...original(row)}; break;
      case 'rejected':
      case 'excluded':
        requireValue(ownText(row.reason),'CAPTURE_DISPOSITION_REASON_REQUIRED');
        receipt = {status:row.status, reason:row.reason}; break;
      case 'pending': receipt = {status:'pending'}; break;
      default: requireValue(false,'INVALID_CAPTURE_RECEIPT_STATUS');
    }
    bucket(evidence,key).set(JSON.stringify(receipt),receipt);
  }
  const counts = {verified:0, rejected:0, excluded:0, unresolved:0};
  const sources = known ? expected : observed;
  const missing = [], classifications = [], matchedObjects = new Set(), distinctOriginals = new Map();
  for (const key of sorted(sources)) {
    const item = sources.get(key), snapshots = evidence.get(key);
    let disposition;
    if (!snapshots) {
      missing.push(item); disposition = {status:'unresolved',reason:'receipt-missing'};
    } else if (snapshots.size !== 1) {
      disposition = {status:'unresolved',reason:'conflicting-receipts'};
    } else {
      const receipt = snapshots.values().next().value;
      if(receipt.status==='pending') {
        disposition = {status:'unresolved',reason:'awaiting-cloud-confirmation'};
      } else if (receipt.status !== 'verified') {
        disposition = receipt;
      } else {
        const objectId = objectKey(receipt), versions = objects.get(objectId);
        const checked = versions?.size === 1 && versions.has(tuple(receipt.sha,receipt.byteSize));
        if (!checked) {
          disposition = {status:'unresolved',reason:'immutable-object-not-confirmed'};
        } else {
          matchedObjects.add(objectId);
          const content = tuple(receipt.sha,receipt.byteSize);
          if (!distinctOriginals.has(content)) distinctOriginals.set(content,{sha:receipt.sha,byteSize:receipt.byteSize});
          disposition = receipt;
        }
      }
    }
    counts[disposition.status]++;
    classifications.push({...item,...disposition});
  }
  const unexpectedSources = known ? sorted(observed).filter(key=>!expected.has(key)).map(key=>observed.get(key)) : [];
  const unmatchedObjects = sorted(objects).filter(key=>!matchedObjects.has(key)).flatMap(key=>
    sorted(objects.get(key)).map(fingerprint=>objects.get(key).get(fingerprint)));
  return {
    expectedSourceCount:known ? expected.size : null,
    counts,classifications,missing,unexpectedSources,unmatchedObjects,
    verifiedOriginals:sorted(distinctOriginals).map(key=>distinctOriginals.get(key)),
  };
}
