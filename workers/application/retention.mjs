// D10 privacy, retention inventory, deletion evidence, and restore tombstone engine (25 Dec 2026).
// Never guesses retention durations and never executes live purges.
export const COPY_CLASSES = Object.freeze(['original', 'derivative', 'cache', 'log', 'backup']);
export const RETENTION_SERVICES = Object.freeze(['invitation', 'studio_proof', 'live_event', 'support_case', 'rsvp']);

function assertNonEmpty(value, field) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) {
    throw new RangeError(`Invalid ${field}`);
  }
}

function assertEpoch(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Invalid ${field}`);
}

export function evaluateRetention({ service, triggerAtMs, retentionDays, nowMs }) {
  if (!RETENTION_SERVICES.includes(service)) throw new RangeError(`Unknown service: ${service}`);
  assertEpoch(triggerAtMs, 'triggerAtMs');
  assertEpoch(nowMs, 'nowMs');
  if (retentionDays === null || retentionDays === undefined) {
    return {
      service,
      state: 'policy-unset',
      eligibleForDeletion: false,
      deleteAfterMs: null,
      dryRunOnly: true,
    };
  }
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
    throw new RangeError('retentionDays must be null or an explicit integer between 1 and 3650');
  }
  const deleteAfterMs = triggerAtMs + retentionDays * 86_400_000;
  return {
    service,
    state: nowMs >= deleteAfterMs ? 'eligible-for-deletion-review' : 'retained',
    eligibleForDeletion: nowMs >= deleteAfterMs,
    deleteAfterMs,
    dryRunOnly: true,
  };
}

/**
 * Creates a complete D10 deletion inventory record covering all 5 required copy classes.
 * Rejects partial inventories so no copy class (original, derivative, cache, log, backup) is overlooked.
 */
export function buildDeletionRecord({
  recordId,
  tenantId,
  service,
  actor,
  purpose,
  consentVersion,
  retentionTrigger,
  withdrawnAtMs = null,
  noticeSentAtMs = null,
  accessRevokedAtMs,
  copyStates,
  recordedAtMs,
}) {
  assertNonEmpty(recordId, 'recordId');
  assertNonEmpty(tenantId, 'tenantId');
  if (!RETENTION_SERVICES.includes(service)) throw new RangeError(`Unknown service: ${service}`);
  assertNonEmpty(actor, 'actor');
  assertNonEmpty(purpose, 'purpose');
  assertNonEmpty(consentVersion, 'consentVersion');
  assertNonEmpty(retentionTrigger, 'retentionTrigger');
  assertEpoch(accessRevokedAtMs, 'accessRevokedAtMs');
  assertEpoch(recordedAtMs, 'recordedAtMs');
  if (withdrawnAtMs !== null) assertEpoch(withdrawnAtMs, 'withdrawnAtMs');
  if (noticeSentAtMs !== null) assertEpoch(noticeSentAtMs, 'noticeSentAtMs');

  if (!copyStates || typeof copyStates !== 'object' || Array.isArray(copyStates)) {
    throw new RangeError('copyStates must specify all 5 copy classes');
  }
  const allowedCopyStates = new Set(['absent', 'pending-deletion', 'deleted', 'backup-tombstoned', 'retained-by-law']);
  const normalizedCopies = {};
  for (const cls of COPY_CLASSES) {
    const state = copyStates[cls];
    if (!allowedCopyStates.has(state)) {
      throw new RangeError(`Invalid or missing state for copy class ${cls}`);
    }
    normalizedCopies[cls] = state;
  }

  return Object.freeze({
    recordId,
    tenantId,
    service,
    actor,
    purpose,
    consentVersion,
    retentionTrigger,
    withdrawnAtMs,
    noticeSentAtMs,
    accessRevokedAtMs,
    copyStates: Object.freeze(normalizedCopies),
    recordedAtMs,
    complete: COPY_CLASSES.every((cls) => ['absent', 'deleted', 'backup-tombstoned', 'retained-by-law'].includes(normalizedCopies[cls])),
  });
}

/**
 * Prevents backup restore from resurrecting deleted or revoked records.
 * Scoped strictly to (tenantId, service, recordId) so cross-tenant tombstones never interfere.
 */
export function reconcileRestoreAgainstTombstones({ tenantId, restoredRecords, tombstones }) {
  assertNonEmpty(tenantId, 'tenantId');
  if (!Array.isArray(restoredRecords) || !Array.isArray(tombstones)) {
    throw new RangeError('restoredRecords and tombstones must be arrays');
  }
  const blocked = new Set(
    tombstones
      .filter((t) => t && t.tenantId === tenantId)
      .map((t) => `${t.tenantId}\0${t.service}\0${t.recordId}`),
  );
  const kept = [];
  const suppressed = [];
  for (const rec of restoredRecords) {
    if (!rec || rec.tenantId !== tenantId) {
      suppressed.push({ record: rec, reason: 'cross-tenant-denied' });
      continue;
    }
    const key = `${rec.tenantId}\0${rec.service}\0${rec.recordId}`;
    if (blocked.has(key)) {
      suppressed.push({ record: rec, reason: 'tombstoned-no-resurrection' });
    } else {
      kept.push(rec);
    }
  }
  return { kept, suppressed };
}
