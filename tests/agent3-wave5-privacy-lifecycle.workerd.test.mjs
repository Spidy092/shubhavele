// Unique Agent 3 Wave 5 independent verification suite covering D10 privacy lifecycle,
// consent versioning, external suppression checkpoint replay (#184 interface),
// #189 association non-custody, #163 support case non-authority, #112 restore isolation,
// and unrelated tenant isolation. Mapped to exact scenario IDs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COPY_CLASSES,
  evaluateServiceRetentionPolicy,
  evaluateConsentState,
  evaluateDeletionEligibility,
  verifyExternalCheckpointReplay,
  assertAssociationDoesNotTransferCustody,
  assertCaseNumberIsNotDataAuthority,
  verifyUnrelatedTenantIsolation,
  buildPrivacyLifecycleManifest,
} from '../workers/application/privacy-lifecycle.mjs';
import { evaluateHostingState } from '../workers/application/hosting-lifecycle.mjs';
import { validateCustomHostname } from '../workers/application/custom-domains.mjs';

const NOW = 1_766_700_000_000;

test('AT-G01/AT-G12 (D10): unset retention stays inactive dryRunOnly; explicit consent version enforced', () => {
  const unset = evaluateServiceRetentionPolicy({ service: 'rsvp', triggerAtMs: NOW - 86_400_000, retentionDays: null, nowMs: NOW });
  assert.equal(unset.state, 'policy-unset');
  assert.equal(unset.eligibleForDeletion, false);
  assert.equal(unset.dryRunOnly, true);

  const withdrawn = evaluateDeletionEligibility({
    service: 'rsvp', triggerAtMs: NOW - 1000, retentionDays: null, consentWithdrawn: true, nowMs: NOW,
  });
  assert.equal(withdrawn.eligibleForDeletion, true);
  assert.equal(withdrawn.reason, 'consent_withdrawal');
  assert.equal(withdrawn.dryRunOnly, true);

  const unpub = evaluateDeletionEligibility({
    service: 'invitation', triggerAtMs: NOW - 1000, retentionDays: 30, publicationInvalidated: true, nowMs: NOW,
  });
  assert.equal(unpub.eligibleForDeletion, false);
  assert.equal(unpub.reason, 'publication_invalidated_hidden_pending_retention');

  assert.equal(evaluateConsentState({ consentRecord: { granted: true, version: 'v1' }, requiredConsentVersion: 'v2', nowMs: NOW }).reason, 'consent_version_mismatch');
  assert.equal(evaluateConsentState({ consentRecord: { granted: true, version: 'v2', withdrawnAtMs: NOW - 5 }, requiredConsentVersion: 'v2', nowMs: NOW }).reason, 'consent_withdrawn');
  assert.equal(evaluateConsentState({ consentRecord: { granted: true, version: 'v2', expiresAtMs: NOW }, requiredConsentVersion: 'v2', nowMs: NOW }).reason, 'consent_expired');
  assert.equal(evaluateConsentState({ consentRecord: { granted: true, version: 'v2', expiresAtMs: NOW + 10 }, requiredConsentVersion: 'v2', nowMs: NOW }).valid, true);
});

test('AT-G02/AT-G07 (#184 interface): external suppression checkpoint replay detects dupes, resurrection, and missing expiry sweep', () => {
  const dupAndHeld = verifyExternalCheckpointReplay({
    previousCursor: 5,
    nextCursor: 9,
    rawSuppressedIds: ['m1', 'm1', 'm2'],
    activeRestoredIds: ['m3'],
    expiredSweepVerified: false,
  });
  assert.equal(dupAndHeld.ok, false);
  assert.equal(dupAndHeld.readinessBarrierCanLift, false);
  assert.equal(dupAndHeld.uniqueSuppressedCount, 2);
  assert.deepEqual(dupAndHeld.duplicateIds, ['m1']);
  assert.deepEqual(dupAndHeld.errors, ['expired_sweep_not_verified']);

  const resurrected = verifyExternalCheckpointReplay({
    previousCursor: 5,
    nextCursor: 9,
    rawSuppressedIds: ['m1', 'm2'],
    activeRestoredIds: ['m2'],
    expiredSweepVerified: true,
  });
  assert.equal(resurrected.ok, false);
  assert.deepEqual(resurrected.resurrectedIds, ['m2']);

  const clean = verifyExternalCheckpointReplay({
    previousCursor: 5,
    nextCursor: 9,
    rawSuppressedIds: ['m1', 'm2'],
    activeRestoredIds: ['m3'],
    expiredSweepVerified: true,
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.readinessBarrierCanLift, true);
});

test('AT-G13/AT-G16 (#189/#163): association does not transfer custody; case reference is not data authority', () => {
  // Withdrawn or active #189 association NEVER grants automatic custody to non-owner
  assert.equal(assertAssociationDoesNotTransferCustody({
    associationStatus: 'withdrawn', siteOwnerId: 'cust-1', actorId: 'studio-a',
    consentRecord: { granted: true, version: 'v2' }, requiredConsentVersion: 'v2', nowMs: NOW,
  }).allowed, false);
  const activeAssoc = assertAssociationDoesNotTransferCustody({
    associationStatus: 'recorded', siteOwnerId: 'cust-1', actorId: 'studio-a',
    consentRecord: { granted: true, version: 'v2' }, requiredConsentVersion: 'v2', nowMs: NOW,
  });
  assert.equal(activeAssoc.allowed, false);
  assert.equal(activeAssoc.custodyTransferred, false);
  assert.equal(activeAssoc.reason, 'association_does_not_transfer_custody');

  // Direct owner stays allowed without transferring custody
  assert.equal(assertAssociationDoesNotTransferCustody({
    associationStatus: 'withdrawn', siteOwnerId: 'cust-1', actorId: 'cust-1',
  }).allowed, true);

  // Support case number alone or revoked grant never authorizes data access
  assert.equal(assertCaseNumberIsNotDataAuthority({ caseRef: 'SV-SUP-12345678' }).allowed, false);
  assert.equal(assertCaseNumberIsNotDataAuthority({
    caseRef: 'SV-SUP-12345678',
    verifiedGrant: { authorized: true, caseRef: 'SV-SUP-12345678', source: 'trusted_server_grant', revoked: true },
  }).allowed, false);
  assert.equal(assertCaseNumberIsNotDataAuthority({
    caseRef: 'SV-SUP-12345678',
    verifiedGrant: { authorized: true, caseRef: 'SV-SUP-12345678', source: 'trusted_server_grant', revoked: false },
  }).allowed, true);
});

test('AT-G08/AT-G14/AT-G15: tenant isolation, 5-copy-class manifest, D05 paid-term preservation, D06 host guard', () => {
  const iso = verifyUnrelatedTenantIsolation({
    records: [{ id: 'a', tenantId: 't-1' }, { id: 'b', tenantId: 't-2' }],
    requestingTenantId: 't-1',
  });
  assert.equal(iso.ok, false);
  assert.equal(iso.allowed.length, 1);
  assert.equal(iso.deniedCount, 1);

  const manifest = buildPrivacyLifecycleManifest([{
    recordId: 'rec-1',
    tenantId: 't-1',
    service: 'rsvp',
    actor: 'owner-1',
    purpose: 'consent_withdrawal',
    consentVersion: 'v1',
    retentionTrigger: 'guest_withdrawal',
    accessRevokedAtMs: NOW,
    recordedAtMs: NOW,
    copyStates: Object.fromEntries(COPY_CLASSES.map((c) => [c, c === 'backup' ? 'backup-tombstoned' : 'deleted'])),
  }]);
  assert.equal(manifest.length, 1);
  assert.equal(manifest[0].complete, true);

  // D05 paid-term continuity preserves exact 15-day grace without deletion
  const life = evaluateHostingState({ expiresAtMs: NOW - 86_400_000, graceDays: 15, nowMs: NOW });
  assert.equal(life.state, 'grace');
  assert.equal(life.neverDeleteFromExpiry, true);

  // D06 host validator still rejects reserved platform apex
  assert.equal(validateCustomHostname('shubhavele.life').ok, false);
});
