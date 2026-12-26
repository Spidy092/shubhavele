// Explicit cross-product integration rehearsal (Agent 3, Wave 6).
// Requires main + PR #182 + PR #200 overlays. Never modifies production routes or data.
// Exercises real Miniflare D1 migrations across:
//   - D07 RSVP workflow + D10 atomic erasure + restore fence + sanitized CSV export
//   - D05 15-day hosting grace + D06/REQ-124 three-scope domain isolation & fallback
//   - D22 overage approval (expiry, append-only cancellation, cross-tenant denial)
//   - D10 privacy-lifecycle contracts (manifest, checkpoint barrier, custody & case ref guards)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

import {
  buildInvitationRsvpView,
  classifyRsvpSubmission,
  buildOwnerRsvpSummaryWithErasureCheck,
} from '../workers/application/rsvp-workflow.mjs';
import {
  eraseRsvpHouseholdData,
  reconcileRsvpRestoreAgainstTombstones,
} from '../workers/application/rsvp-d10-erasure.mjs';
import {
  DOMAIN_SCOPES,
  registerDomainScopeBinding,
  resolveDomainScopeRequest,
  detachDomainScopeBinding,
} from '../workers/application/domain-scopes.mjs';
import {
  evaluateStorageQuota,
  recordExplicitOverageApproval,
  cancelOverageApproval,
  checkOverageApprovalUsable,
} from '../workers/application/overage-approval.mjs';
import {
  evaluateHostingState,
  DEFAULT_GRACE_DAYS,
  MS_PER_DAY,
} from '../workers/application/hosting-lifecycle.mjs';
import {
  evaluateServiceRetentionPolicy,
  evaluateConsentState,
  evaluateDeletionEligibility,
  verifyExternalCheckpointReplay,
  assertAssociationDoesNotTransferCustody,
  assertCaseNumberIsNotDataAuthority,
  verifyUnrelatedTenantIsolation,
  buildPrivacyLifecycleManifest,
} from '../workers/application/privacy-lifecycle.mjs';

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function applySql(db, filePath) {
  let buf = '';
  let inTrigger = false;
  for (const line of (await fs.readFile(filePath, 'utf8')).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/^CREATE TRIGGER\b/i.test(trimmed)) inTrigger = true;
    if (trimmed.endsWith(';') && (!inTrigger || /\bEND;$/i.test(trimmed))) {
      await db.prepare(buf).run();
      buf = '';
      inTrigger = false;
    }
  }
  assert.equal(buf, '');
}

async function createRehearsalDb(t, name) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{
      name,
      modules: true,
      compatibilityDate: '2026-12-10',
      script: 'export default {fetch(){return new Response()}}',
      d1Databases: ['DB'],
    }],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', name);
  for (const p of ['0001_auth', '0002_invitations', '0003_payments', '0004_publication']) {
    await applySql(db, `workers/application/migrations/${p}.sql`);
  }
  for (const opt of ['rsvp', 'rsvp-d10-erasure', 'domain-scopes', 'overage-approval']) {
    await applySql(db, `workers/application/optional-migrations/${opt}/0001.sql`);
  }
  return db;
}

async function seedInvitationWithRsvp(db, {
  ownerId,
  email,
  sessionId,
  siteId,
  pubId,
  revId,
  generation,
  now,
  deadlineMs,
  households,
}) {
  await db.batch([
    db.prepare(
      `INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
       VALUES (?, ?, ?, 1, ?, ?)`
    ).bind(ownerId, ownerId, email, now, now),
    db.prepare(
      `INSERT INTO session (id, userId, token, expiresAt, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(sessionId, ownerId, `tok-${sessionId}`, now + MS_PER_DAY, now, now),
    db.prepare(
      `INSERT INTO invitations VALUES (?, ?, ?, 'naadu', '{}', 1, ?, ?)`
    ).bind(siteId, ownerId, pubId, now, now),
    db.prepare(
      `INSERT INTO revisions VALUES (?, ?, 1, '{}', ?)`
    ).bind(revId, siteId, now),
    db.prepare(
      `INSERT INTO rsvp_site_scopes (site_id, generation, revision_id, owner_id)
       VALUES (?, ?, ?, ?)`
    ).bind(siteId, generation, revId, ownerId),
    db.prepare(
      `INSERT INTO rsvp_event_versions (site_id, generation, revision_id, event_key, version, enabled, deadline_ms, capacity, details_json, questions_json, recorded_ms)
       VALUES (?, ?, ?, 'muhurtha', 1, 1, ?, 20, ?, '[]', ?)`
    ).bind(siteId, generation, revId, deadlineMs, JSON.stringify({ title: 'Muhurtha', venue: 'Mandapa', timeZone: 'Asia/Kolkata' }), now),
  ]);

  for (const hh of households) {
    const tokenDigest = await sha256Hex(`bearer-${siteId}-${hh.id}`);
    const reqDigest = await sha256Hex(`req-${siteId}-${hh.id}`);
    const guestObjs = hh.guests.map((name, i) => ({ id: `${hh.id}-g${i + 1}`, name }));
    await db.batch([
      db.prepare(
        `INSERT INTO rsvp_households (site_id, generation, revision_id, household_id, version, label, token_digest, active, expires_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).bind(siteId, generation, revId, hh.id, hh.version ?? 1, hh.label, tokenDigest, deadlineMs),
      db.prepare(
        `INSERT INTO rsvp_grant_versions (site_id, generation, household_id, event_key, version, active, guests_json, companion_limit, recorded_ms)
         VALUES (?, ?, ?, 'muhurtha', 1, 1, ?, 2, ?)`
      ).bind(siteId, generation, hh.id, JSON.stringify(guestObjs), now),
      db.prepare(
        `INSERT INTO rsvp_responses (site_id, generation, household_id, event_key, version, config_version, grant_version, request_id, request_digest, status, attendees_json, companions_json, answers_json, headcount, recorded_ms)
         VALUES (?, ?, ?, 'muhurtha', 1, 1, 1, ?, ?, 'attending', ?, '[]', ?, ?, ?)`
      ).bind(
        siteId, generation, hh.id, `req-${hh.id}`, reqDigest,
        JSON.stringify(guestObjs.map((g) => g.id)), JSON.stringify({ meal: hh.meal ?? 'veg', secretNote: hh.secretNote ?? 'private-note' }),
        guestObjs.length, now
      ),
    ]);
  }
}

test('Scenario 1: D07 + D10 lifecycle, erasure, manifest, backup restore fence, and sanitized CSV export', async (t) => {
  const now = 1_766_700_000_000;
  const deadlineMs = now + 7 * MS_PER_DAY;
  const siteId = 'site-a', pubId = 'pub-a', revId = 'rev-a';

  // Default-off check before any RSVP event is enabled.
  const defaultView = buildInvitationRsvpView({
    title: 'Ananya & Kiran',
    ceremonies: [{ id: 'muhurtha', enabled: true, title: 'Muhurtha', venue: 'Mandapa', timeZone: 'Asia/Kolkata' }],
  }, []);
  assert.equal(defaultView.rsvpEnabled, false);
  assert.equal(defaultView.defaultOffPreserved, true);
  assert.equal(classifyRsvpSubmission({ eventEnabled: false }).code, 'rsvp_disabled');

  // Unset retention policy must fail closed; consent withdrawal opens review eligibility (dryRunOnly).
  const unset = evaluateServiceRetentionPolicy({ service: 'rsvp', triggerAtMs: now, retentionDays: null, nowMs: now + 90 * MS_PER_DAY });
  assert.equal(unset.state, 'policy-unset');
  assert.equal(unset.eligibleForDeletion, false);

  const withdrawn = evaluateDeletionEligibility({
    service: 'rsvp',
    triggerAtMs: now,
    retentionDays: null,
    consentWithdrawn: true,
    nowMs: now + 1000,
  });
  assert.equal(withdrawn.eligibleForDeletion, true);
  assert.equal(withdrawn.reason, 'consent_withdrawal');
  assert.equal(withdrawn.dryRunOnly, true);

  // Build BOTH live primary DB and a pre-erasure backup snapshot DB.
  const primary = await createRehearsalDb(t, 'rehearsal-primary');
  const backup = await createRehearsalDb(t, 'rehearsal-backup');
  const seed = {
    ownerId: 'owner-a',
    email: 'owner-a@example.invalid',
    sessionId: 'sess-a',
    siteId, pubId, revId, generation: 1, now, deadlineMs,
    households: [
      { id: 'hh-erase', label: 'Sharma Family Secret', guests: ['Rohan Secret'], secretNote: 'allergy-nut-secret' },
      { id: 'hh-keep', label: 'Nair Family', guests: ['Meera Nair'], meal: 'sadhya' },
    ],
  };
  await seedInvitationWithRsvp(primary, seed);
  await seedInvitationWithRsvp(backup, seed);

  // Cross-account erasure denied before any write.
  const denied = await eraseRsvpHouseholdData(primary, {
    idempotencyKey: 'erase-key-1',
    siteId,
    generation: 1,
    householdId: 'hh-erase',
    actorId: 'owner-b',
    sessionId: 'sess-b',
    reason: 'consent_withdrawal',
  }, now + 5000);
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);

  // Authorized owner erases hh-erase atomically.
  const erased = await eraseRsvpHouseholdData(primary, {
    idempotencyKey: 'erase-key-1',
    siteId,
    generation: 1,
    householdId: 'hh-erase',
    actorId: 'owner-a',
    sessionId: 'sess-a',
    reason: 'consent_withdrawal',
  }, now + 5000);
  assert.equal(erased.ok, true);
  assert.equal(erased.status, 200);
  assert.equal(erased.deletedResponses, 1);
  assert.equal(erased.deletedGrants, 1);
  assert.equal(erased.revokedHouseholds, 1);

  // Tombstone carries zero PII, answers, or bearer capability tokens.
  const tombstone = await primary.prepare('SELECT * FROM rsvp_erasure_tombstones WHERE id = ?').bind(erased.tombstoneId).first();
  const tombstoneJson = JSON.stringify(tombstone);
  for (const leaked of ['Sharma Family Secret', 'Rohan Secret', 'allergy-nut-secret', 'bearer-site-a-hh-erase']) {
    assert.equal(tombstoneJson.includes(leaked), false, `tombstone leaked: ${leaked}`);
  }

  // Build D10 5-copy-class manifest from tombstone receipt without leaking guest text.
  const manifest = buildPrivacyLifecycleManifest([{
    recordId: tombstone.id,
    tenantId: 'owner-a',
    service: 'rsvp',
    actor: 'owner-a',
    purpose: 'attendance',
    consentVersion: 'v1',
    retentionTrigger: 'consent_withdrawal',
    withdrawnAtMs: now + 5000,
    accessRevokedAtMs: now + 5000,
    copyStates: {
      original: 'deleted',
      derivative: 'absent',
      cache: 'pending-deletion',
      log: 'pending-deletion',
      backup: 'backup-tombstoned',
    },
    recordedAtMs: now + 5000,
  }]);
  assert.equal(manifest.length, 1);
  assert.equal(manifest[0].recordId, tombstone.id);

  // Pre-erasure backup replay: suppressed household MUST be erased again; hh-keep survives.
  const restoreRes = await reconcileRsvpRestoreAgainstTombstones(backup, [tombstone], { now: now + 10_000 });
  assert.equal(restoreRes.ok, true);
  assert.equal(restoreRes.matchedTombstones, 1);
  assert.equal(restoreRes.purgedResponses, 1);
  assert.equal(restoreRes.purgedGrants, 1);
  assert.equal(restoreRes.revokedHouseholds, 1);

  // Verify external checkpoint replay barrier blocks lift if resurrected ID remains, lifts when clean.
  const blockedBarrier = verifyExternalCheckpointReplay({
    previousCursor: 0,
    nextCursor: 1,
    rawSuppressedIds: ['hh-erase'],
    activeRestoredIds: ['hh-erase', 'hh-keep'],
    expiredSweepVerified: true,
  });
  assert.equal(blockedBarrier.ok, false);
  assert.equal(blockedBarrier.readinessBarrierCanLift, false);

  const openBarrier = verifyExternalCheckpointReplay({
    previousCursor: 0,
    nextCursor: 1,
    rawSuppressedIds: ['hh-erase'],
    activeRestoredIds: ['hh-keep'],
    expiredSweepVerified: true,
  });
  assert.equal(openBarrier.ok, true);
  assert.equal(openBarrier.readinessBarrierCanLift, true);

  // Owner sanitized summary & CSV exclude [erased] stub while preserving hh-keep.
  const summary = await buildOwnerRsvpSummaryWithErasureCheck(backup, siteId, 1, { now: now + 11_000, includeCsv: true });
  assert.equal(summary.erasedHouseholdCount, 1);
  assert.equal(summary.activeHouseholdCount, 1);
  assert.equal(summary.csv.includes('Nair Family'), true);
  assert.equal(summary.csv.includes('Sharma Family Secret'), false);
  assert.equal(summary.csv.includes('[erased]'), false);
});

test('Scenario 2: D05 15-day grace + D06/REQ-124 three-scope domain isolation and safe fallback', async (t) => {
  assert.equal(DEFAULT_GRACE_DAYS, 15);
  const now = 1_766_700_000_000;
  const expiresAtMs = now + 10 * MS_PER_DAY;
  assert.equal(evaluateHostingState({ expiresAtMs, nowMs: expiresAtMs - 1 }).state, 'active');
  assert.equal(evaluateHostingState({ expiresAtMs, nowMs: expiresAtMs + 14 * MS_PER_DAY }).state, 'grace');
  assert.equal(evaluateHostingState({ expiresAtMs, nowMs: expiresAtMs + 15 * MS_PER_DAY }).state, 'expired');

  const db = await createRehearsalDb(t, 'rehearsal-domains');
  assert.deepEqual(DOMAIN_SCOPES, [
    'customer_invitation_domain',
    'studio_client_invitation_domain',
    'studio_dashboard_domain',
  ]);

  const regCustomer = await registerDomainScopeBinding(db, {
    featureEnabled: true,
    hostname: 'ananya-kiran.example',
    scopeKind: 'customer_invitation_domain',
    tenantId: 'tenant-cust-a',
    targetId: 'pub-a',
    offerCode: 'd06-offer',
    actorId: 'owner-a',
  }, now);
  assert.equal(regCustomer.ok, true);

  // Global uniqueness across scopes: studio cannot steal customer hostname.
  const collision = await registerDomainScopeBinding(db, {
    featureEnabled: true,
    hostname: 'ananya-kiran.example',
    scopeKind: 'studio_client_invitation_domain',
    tenantId: 'studio-s',
    targetId: 'pub-s',
    offerCode: 'req124-client',
    actorId: 'studio-owner',
  }, now);
  assert.equal(collision.ok, false);
  assert.equal(collision.status, 409);

  const regStudioClient = await registerDomainScopeBinding(db, {
    featureEnabled: true,
    hostname: 'invites.mystudio.example',
    scopeKind: 'studio_client_invitation_domain',
    tenantId: 'studio-s',
    targetId: 'pub-s',
    offerCode: 'req124-client',
    actorId: 'studio-owner',
  }, now);
  const regStudioDesk = await registerDomainScopeBinding(db, {
    featureEnabled: true,
    hostname: 'desk.mystudio.example',
    scopeKind: 'studio_dashboard_domain',
    tenantId: 'studio-s',
    targetId: 'studio-s',
    offerCode: 'req124-desk',
    actorId: 'studio-owner',
  }, now);
  assert.equal(regStudioClient.ok, true);
  assert.equal(regStudioDesk.ok, true);

  // Activate all three bindings (simulating verified DNS ownership).
  for (const id of [regCustomer.binding.id, regStudioClient.binding.id, regStudioDesk.binding.id]) {
    await db.prepare(`UPDATE domain_scope_bindings SET state = 'active' WHERE id = ?`).bind(id).run();
  }

  // Super Admin paths blocked on ALL three scopes; customer session routes blocked on invitation scopes.
  for (const host of ['ananya-kiran.example', 'invites.mystudio.example', 'desk.mystudio.example']) {
    const adminBlocked = await resolveDomainScopeRequest(db, { featureEnabled: true, hostHeader: host, pathname: '/admin/' });
    assert.equal(adminBlocked.mode, 'deny');
    assert.equal(adminBlocked.reason, 'route_blocked_for_scope');
  }
  const deskApiOk = await resolveDomainScopeRequest(db, { featureEnabled: true, hostHeader: 'desk.mystudio.example', pathname: '/desk/' });
  assert.equal(deskApiOk.mode, 'studio_dashboard_domain');
  assert.equal(deskApiOk.crossDomainSessionAllowed, false);
  assert.equal(deskApiOk.platformLegalIdentityPreserved, true);

  // Cross-tenant detach denied.
  const wrongTenant = await detachDomainScopeBinding(db, {
    bindingId: regCustomer.binding.id,
    tenantId: 'studio-s',
    actorId: 'studio-owner',
    revokeEntitlement: true,
  }, now + 1000);
  assert.equal(wrongTenant.ok, false);
  assert.equal(wrongTenant.status, 404);

  // Entitlement revocation suspends hostname and preserves platform fallback URL.
  const revoked = await detachDomainScopeBinding(db, {
    bindingId: regCustomer.binding.id,
    tenantId: 'tenant-cust-a',
    actorId: 'operator-1',
    reason: 'hosting_expired',
    revokeEntitlement: true,
  }, now + 1000);
  assert.equal(revoked.ok, true);
  assert.equal(revoked.fallbackPreserved, true);
  assert.equal(revoked.fallbackUrl, 'https://shubhavele.life/i/pub-a/');

  const afterRevoke = await resolveDomainScopeRequest(db, { featureEnabled: true, hostHeader: 'ananya-kiran.example', pathname: '/' });
  assert.equal(afterRevoke.mode, 'deny');
  assert.equal(afterRevoke.reason, 'binding_not_active_or_entitled');
});

test('Scenario 3: D22 overage approval, expiry, append-only cancel, custody & case-ref guards, tenant isolation', async (t) => {
  const now = 1_766_700_000_000;
  const db = await createRehearsalDb(t, 'rehearsal-overage');

  // Unset storage limit fails closed with autoChargeEnabled = false.
  const unsetQuota = evaluateStorageQuota({ configuredLimitMb: null, usedMb: 10, additionalMb: 5 });
  assert.equal(unsetQuota.allowed, false);
  assert.equal(unsetQuota.reason, 'storage_limit_unset');
  assert.equal(unsetQuota.autoChargeEnabled, false);

  // Explicit approval with expiry.
  const app = await recordExplicitOverageApproval(db, {
    idempotencyKey: 'ov-1',
    accountId: 'tenant-a',
    payerId: 'payer-a',
    scopeRef: 'site-a',
    planCode: 'fictional-plan',
    amountMinor: 50000,
    currency: 'INR',
    explicitlyApproved: true,
    approvalRef: 'owner-ack-1',
    expiresAt: now + 3600_000,
  }, now);
  assert.equal(app.ok, true);
  assert.equal(app.autoChargeEnabled, false);

  // Active before expiry, expired at expiry.
  assert.equal((await checkOverageApprovalUsable(db, {
    approvalId: app.id, accountId: 'tenant-a', payerId: 'payer-a', scopeRef: 'site-a', amountMinor: 50000, currency: 'INR',
  }, now + 1000)).usable, true);
  assert.equal((await checkOverageApprovalUsable(db, {
    approvalId: app.id, accountId: 'tenant-a', payerId: 'payer-a', scopeRef: 'site-a', amountMinor: 50000, currency: 'INR',
  }, now + 3600_000)).reason, 'approval_expired');

  // Cross-tenant cancellation denied.
  const badCancel = await cancelOverageApproval(db, {
    approvalId: app.id,
    accountId: 'tenant-b',
    payerId: 'payer-b',
    idempotencyKey: 'cancel-bad',
  }, now + 2000);
  assert.equal(badCancel.ok, false);
  assert.equal(badCancel.status, 403);

  // Owner append-only cancellation blocks reuse immediately without deleting approval row.
  const okCancel = await cancelOverageApproval(db, {
    approvalId: app.id,
    accountId: 'tenant-a',
    payerId: 'payer-a',
    reason: 'changed_mind',
    idempotencyKey: 'cancel-ok',
  }, now + 2000);
  assert.equal(okCancel.ok, true);
  assert.equal((await checkOverageApprovalUsable(db, {
    approvalId: app.id, accountId: 'tenant-a', payerId: 'payer-a', scopeRef: 'site-a', amountMinor: 50000, currency: 'INR',
  }, now + 2500)).reason, 'approval_cancelled');
  const originalRow = await db.prepare('SELECT state, auto_charge_enabled FROM overage_charge_approvals WHERE id = ?').bind(app.id).first();
  assert.equal(originalRow.state, 'approved');
  assert.equal(originalRow.auto_charge_enabled, 0);

  // #189 custody non-transfer, consent version check, D09 case-number guard, tenant isolation.
  assert.equal(evaluateConsentState({
    consentRecord: { granted: true, version: 'v1', withdrawnAtMs: null, expiresAtMs: now + 1000 },
    requiredConsentVersion: 'v2',
    nowMs: now,
  }).valid, false);
  assert.deepEqual(
    assertAssociationDoesNotTransferCustody({
      associationStatus: 'active',
      siteOwnerId: 'owner-a',
      actorId: 'studio-s',
      consentRecord: { granted: true, version: 'v1', withdrawnAtMs: null, expiresAtMs: now + 1000 },
      requiredConsentVersion: 'v1',
      nowMs: now,
    }),
    { allowed: false, custodyTransferred: false, reason: 'association_does_not_transfer_custody' }
  );
  assert.equal(assertCaseNumberIsNotDataAuthority({ caseRef: 'SV-SUP-12345678' }).allowed, false);
  const isolated = verifyUnrelatedTenantIsolation({
    requestingTenantId: 'tenant-a',
    records: [{ tenantId: 'tenant-a', id: 'r1' }, { tenantId: 'tenant-b', id: 'r2' }],
  });
  assert.equal(isolated.ok, false);
  assert.equal(isolated.allowed.length, 1);
  assert.equal(isolated.deniedCount, 1);
});
