// D10 cross-product privacy lifecycle verification contracts (Wave 5, Agent 3).
// Reuses merged workers/application/retention.mjs without modifying Agent 1 (#184),
// Agent 2, #189, #163, #112, shared routing, or work.csv.
// Never invents retention periods; never performs live purges, DNS, TLS, or billing.

import {
  COPY_CLASSES,
  RETENTION_SERVICES,
  evaluateRetention,
  buildDeletionRecord,
} from './retention.mjs';

export { COPY_CLASSES, RETENTION_SERVICES };

/**
 * Evaluates retention strictly using caller-supplied configuration.
 * Unset retentionDays (null/undefined) stays inactive ('policy-unset', dryRunOnly: true).
 */
export function evaluateServiceRetentionPolicy({ service, triggerAtMs, retentionDays = null, nowMs }) {
  return evaluateRetention({ service, triggerAtMs, retentionDays, nowMs });
}

/**
 * Version-specific consent verification.
 * Any missing, withdrawn, expired, or version-mismatched consent fails closed.
 */
export function evaluateConsentState({
  consentRecord = null,
  requiredConsentVersion,
  nowMs,
} = {}) {
  if (typeof requiredConsentVersion !== 'string' || !requiredConsentVersion.trim()) {
    return { valid: false, reason: 'consent_version_unset' };
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
    return { valid: false, reason: 'invalid_clock' };
  }
  if (!consentRecord || consentRecord.granted !== true) {
    return { valid: false, reason: 'consent_missing_or_not_granted' };
  }
  if (consentRecord.withdrawnAtMs !== null && consentRecord.withdrawnAtMs !== undefined) {
    return { valid: false, reason: 'consent_withdrawn' };
  }
  if (consentRecord.version !== requiredConsentVersion) {
    return { valid: false, reason: 'consent_version_mismatch' };
  }
  if (consentRecord.expiresAtMs !== null && consentRecord.expiresAtMs !== undefined && nowMs >= consentRecord.expiresAtMs) {
    return { valid: false, reason: 'consent_expired' };
  }
  return { valid: true, reason: 'consent_active', version: consentRecord.version };
}

/**
 * Combines explicit retention policy, consent withdrawal, and publication invalidation
 * to classify deletion eligibility (always dryRunOnly: true).
 */
export function evaluateDeletionEligibility({
  service,
  triggerAtMs,
  retentionDays = null,
  consentWithdrawn = false,
  publicationInvalidated = false,
  nowMs,
}) {
  const retention = evaluateRetention({ service, triggerAtMs, retentionDays, nowMs });
  if (consentWithdrawn) {
    return {
      ...retention,
      eligibleForDeletion: true,
      reason: 'consent_withdrawal',
      dryRunOnly: true,
    };
  }
  if (retention.eligibleForDeletion) {
    return {
      ...retention,
      reason: 'retention_policy_elapsed',
      dryRunOnly: true,
    };
  }
  if (publicationInvalidated) {
    return {
      ...retention,
      eligibleForDeletion: false,
      reason: 'publication_invalidated_hidden_pending_retention',
      dryRunOnly: true,
    };
  }
  return {
    ...retention,
    reason: retention.state,
    dryRunOnly: true,
  };
}

/**
 * Verifies an external durable suppression checkpoint replay (e.g., #184 guestbook
 * suppressionPage -> reconcile contract). Enforces:
 * - Non-negative monotonic cursor advancement
 * - Deduplicated suppressed IDs
 * - Zero suppressed IDs present in active restored records
 * - Explicit expiry sweep completion before lifting the readiness barrier
 */
export function verifyExternalCheckpointReplay({
  previousCursor = 0,
  nextCursor = 0,
  rawSuppressedIds = [],
  activeRestoredIds = [],
  expiredSweepVerified = false,
} = {}) {
  const errors = [];
  if (!Number.isSafeInteger(previousCursor) || previousCursor < 0 || !Number.isSafeInteger(nextCursor) || nextCursor < previousCursor) {
    errors.push('non_monotonic_checkpoint_cursor');
  }
  const seen = new Set();
  const duplicateIds = [];
  for (const id of Array.isArray(rawSuppressedIds) ? rawSuppressedIds : []) {
    if (seen.has(id)) duplicateIds.push(id);
    else seen.add(id);
  }
  const resurrectedIds = (Array.isArray(activeRestoredIds) ? activeRestoredIds : []).filter((id) => seen.has(id));
  if (resurrectedIds.length > 0) {
    errors.push('suppressed_records_resurrected');
  }
  if (expiredSweepVerified !== true) {
    errors.push('expired_sweep_not_verified');
  }
  return {
    ok: errors.length === 0,
    readinessBarrierCanLift: errors.length === 0,
    uniqueSuppressedCount: seen.size,
    duplicateIds,
    resurrectedIds,
    errors,
  };
}

/**
 * Verifies a #189 project-invitation association receipt NEVER transfers custody,
 * historical records never grant current permissions, and consent stays version-specific.
 */
export function assertAssociationDoesNotTransferCustody({
  associationStatus = 'none',
  siteOwnerId,
  actorId,
  consentRecord = null,
  requiredConsentVersion,
  nowMs,
} = {}) {
  if (!siteOwnerId || !actorId) {
    return { allowed: false, custodyTransferred: false, reason: 'invalid_scope' };
  }
  if (actorId === siteOwnerId) {
    return { allowed: true, custodyTransferred: false, reason: 'direct_owner' };
  }
  if (['rejected', 'canceled', 'withdrawn', 'none'].includes(associationStatus)) {
    return { allowed: false, custodyTransferred: false, reason: 'association_not_active' };
  }
  const consent = evaluateConsentState({ consentRecord, requiredConsentVersion, nowMs });
  if (!consent.valid) {
    return { allowed: false, custodyTransferred: false, reason: consent.reason };
  }
  // Even with active association + valid consent, custody NEVER transfers automatically.
  return {
    allowed: false,
    custodyTransferred: false,
    reason: 'association_does_not_transfer_custody',
  };
}

/**
 * Verifies a #163 / D09 support case reference is NEVER authority to read customer
 * data, mutate custody, or revive withdrawn privileges.
 */
export function assertCaseNumberIsNotDataAuthority({ caseRef, verifiedGrant = null } = {}) {
  if (
    !caseRef ||
    !verifiedGrant ||
    verifiedGrant.authorized !== true ||
    verifiedGrant.caseRef !== caseRef ||
    verifiedGrant.source !== 'trusted_server_grant' ||
    verifiedGrant.revoked === true
  ) {
    return { allowed: false, reason: 'case_ref_is_not_data_authority' };
  }
  return { allowed: true, reason: 'trusted_grant_verified' };
}

/**
 * Filters records strictly to requestingTenantId and reports any cross-tenant denial.
 */
export function verifyUnrelatedTenantIsolation({ records = [], requestingTenantId } = {}) {
  if (typeof requestingTenantId !== 'string' || !requestingTenantId.trim()) {
    return { ok: false, allowed: [], deniedCount: Array.isArray(records) ? records.length : 0 };
  }
  const allowed = [];
  let deniedCount = 0;
  for (const rec of Array.isArray(records) ? records : []) {
    if (rec && rec.tenantId === requestingTenantId) allowed.push(rec);
    else deniedCount += 1;
  }
  return { ok: deniedCount === 0, allowed, deniedCount };
}

/**
 * Produces a PII-free 5-copy-class D10 manifest preserving historical receipt references
 * without storing message bodies or bearer capability tokens.
 */
export function buildPrivacyLifecycleManifest(entries = []) {
  return (Array.isArray(entries) ? entries : []).map((entry) => buildDeletionRecord({
    recordId: entry.recordId,
    tenantId: entry.tenantId,
    service: entry.service,
    actor: entry.actor,
    purpose: entry.purpose,
    consentVersion: entry.consentVersion,
    retentionTrigger: entry.retentionTrigger,
    withdrawnAtMs: entry.withdrawnAtMs ?? null,
    noticeSentAtMs: entry.noticeSentAtMs ?? null,
    accessRevokedAtMs: entry.accessRevokedAtMs,
    copyStates: entry.copyStates,
    recordedAtMs: entry.recordedAtMs,
  }));
}

const RSVP_COPY_STATUS_MAP = Object.freeze({
  deleted_in_primary_db: 'deleted',
  no_rsvp_public_html_derivative: 'absent',
  pending_verification: 'pending-deletion',
  pending_verification_no_pii_logged: 'pending-deletion',
  protected_by_restore_tombstone_fence: 'backup-tombstoned',
});

/**
 * Normalizes rsvp-d10-erasure.mjs descriptive copy_classes_json entries into
 * retention.mjs canonical 5-state values for buildDeletionRecord/buildPrivacyLifecycleManifest.
 * Fails closed on missing copy classes or unrecognized status strings.
 */
export function mapRsvpCopyStatusToRetentionStates(copyClasses) {
  const parsed = typeof copyClasses === 'string' ? JSON.parse(copyClasses) : copyClasses;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RangeError('copyClasses must be a JSON string or object');
  }
  const out = {};
  for (const cls of COPY_CLASSES) {
    const raw = parsed[cls]?.status;
    if (typeof raw !== 'string' || !Object.hasOwn(RSVP_COPY_STATUS_MAP, raw)) {
      throw new RangeError(`Unmapped RSVP copy status for ${cls}: ${String(raw)}`);
    }
    out[cls] = RSVP_COPY_STATUS_MAP[raw];
  }
  return Object.freeze(out);
}
