// D07 <-> D10 reconciliation: narrowly authorized RSVP consent-withdrawal & erasure
// with append-only hashed tombstones and backup-restore resurrection prevention.
// Keeps deleted guest names, answers, and bearer capability tokens OUT of tombstones.

const VALID_REASONS = new Set(['consent_withdrawal', 'owner_request', 'retention_expiry', 'privacy_erasure']);
const COPY_CLASSES = ['original', 'derivative', 'cache', 'log', 'backup'];

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildCopyStatus(now) {
  // Primary DB rows are deleted synchronously; cache/log/backup require downstream verification.
  return {
    original: { status: 'deleted_in_primary_db', at: now },
    derivative: { status: 'no_rsvp_public_html_derivative', at: now },
    cache: { status: 'pending_verification', at: null },
    log: { status: 'pending_verification_no_pii_logged', at: null },
    backup: { status: 'protected_by_restore_tombstone_fence', at: now },
  };
}

/**
 * Verifies exact site ownership (or explicit privacy_operator authorization), deletes
 * targeted RSVP responses/grants, revokes household capability token digests atomically,
 * and records an append-only hashed erasure tombstone.
 */
export async function eraseRsvpHouseholdData(db, {
  siteId,
  generation,
  householdId,
  actorId,
  actorRole = 'owner',
  sessionId = null,
  reason = 'consent_withdrawal',
  idempotencyKey,
}, now = Date.now()) {
  if (!siteId || !Number.isSafeInteger(generation) || !householdId || !actorId || !idempotencyKey || !VALID_REASONS.has(reason)) {
    return { ok: false, status: 400, error: 'invalid_erasure_request' };
  }

  // Idempotent replay check
  const existing = await db.prepare(
    'SELECT id, deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms FROM rsvp_erasure_tombstones WHERE idempotency_key = ?'
  ).bind(idempotencyKey).first();
  if (existing) {
    return {
      ok: true,
      status: 200,
      replayed: true,
      tombstoneId: existing.id,
      deletedResponses: existing.deleted_responses,
      deletedGrants: existing.deleted_grants,
      revokedHouseholds: existing.revoked_households,
      copyClasses: JSON.parse(existing.copy_classes_json),
    };
  }

  if (actorRole === 'owner') {
    if (!sessionId) return { ok: false, status: 403, error: 'erasure_denied' };
    const auth = await db.prepare(
      `SELECT 1 AS ok
       FROM rsvp_site_scopes sc
       JOIN invitations i ON i.id = sc.site_id AND i.owner_id = sc.owner_id
       JOIN session s ON s.id = ? AND s.userId = ?
       JOIN user u ON u.id = s.userId
       WHERE sc.site_id = ? AND sc.generation = ? AND sc.owner_id = ?
         AND u.emailVerified = 1
         AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE unixepoch(s.expiresAt)*1000 END) > ?`
    ).bind(sessionId, actorId, siteId, generation, actorId, now).first();
    if (!auth?.ok) return { ok: false, status: 403, error: 'erasure_denied' };
  } else if (actorRole !== 'privacy_operator') {
    return { ok: false, status: 403, error: 'erasure_denied' };
  }

  const targetDigest = await sha256Hex(`rsvp-hh:${siteId}:${generation}:${householdId}`);
  const tombstoneId = crypto.randomUUID();
  const copyClasses = buildCopyStatus(now);

  // Measure rows to be erased before atomic batch (counts only, zero PII retained).
  const [respCnt, grantCnt, hhRow] = await Promise.all([
    db.prepare('SELECT count(*) AS n FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
    db.prepare('SELECT count(*) AS n FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
    db.prepare('SELECT active FROM rsvp_households WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
  ]);
  const deletedResponses = Number(respCnt?.n || 0);
  const deletedGrants = Number(grantCnt?.n || 0);
  const revokedHouseholds = hhRow ? 1 : 0;

  await db.batch([
    db.prepare(
      `INSERT INTO rsvp_erasure_tombstones
       (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
        deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
       VALUES (?, ?, ?, ?, 'household', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tombstoneId, idempotencyKey, siteId, generation, targetDigest, reason, actorId, actorRole,
      deletedResponses, deletedGrants, revokedHouseholds, JSON.stringify(copyClasses), now
    ),
    db.prepare(
      `INSERT INTO rsvp_erasure_authorizations (tombstone_id, site_id, generation, household_id)
       VALUES (?, ?, ?, ?)`
    ).bind(tombstoneId, siteId, generation, householdId),
    db.prepare('DELETE FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId),
    db.prepare('DELETE FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId),
    db.prepare(
      `UPDATE rsvp_households
       SET active = 0, token_digest = NULL, label = '[erased]', version = version + 1
       WHERE site_id = ? AND generation = ? AND household_id = ? AND version < 50`
    ).bind(siteId, generation, householdId),
    db.prepare(
      'DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?'
    ).bind(tombstoneId, siteId, generation, householdId),
  ]);

  return {
    ok: true,
    status: 200,
    replayed: false,
    tombstoneId,
    targetDigest,
    deletedResponses,
    deletedGrants,
    revokedHouseholds,
    copyClasses,
    requiredCopyClasses: COPY_CLASSES,
  };
}

/**
 * Backup-restore resurrection fence: given an exported list of erasure tombstones from
 * the authoritative tombstone ledger, re-applies erasure against any restored D1 copy so
 * withdrawn or deleted guest responses and bearer capability tokens cannot resurrect.
 */
export async function reconcileRsvpRestoreAgainstTombstones(db, tombstones = []) {
  let purgedResponses = 0;
  let purgedGrants = 0;
  let revokedHouseholds = 0;
  let matchedTombstones = 0;

  for (const t of tombstones) {
    if (!t || t.scope_kind !== 'household' || typeof t.target_digest !== 'string' || !t.id) continue;
    const hhs = await db.prepare(
      'SELECT household_id, version FROM rsvp_households WHERE site_id = ? AND generation = ?'
    ).bind(t.site_id, t.generation).all();
    for (const h of hhs.results || []) {
      const digest = await sha256Hex(`rsvp-hh:${t.site_id}:${t.generation}:${h.household_id}`);
      if (digest !== t.target_digest) continue;
      matchedTombstones += 1;
      const [, , delR, delG, updH] = await db.batch([
        db.prepare(
          `INSERT OR IGNORE INTO rsvp_erasure_tombstones
           (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
            deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          t.id, t.idempotency_key, t.site_id, t.generation, t.scope_kind, t.target_digest,
          t.reason, t.actor_id, t.actor_role, t.deleted_responses ?? 0, t.deleted_grants ?? 0,
          t.revoked_households ?? 0, t.copy_classes_json ?? '{}', t.recorded_ms ?? Date.now()
        ),
        db.prepare(
          `INSERT INTO rsvp_erasure_authorizations (tombstone_id, site_id, generation, household_id)
           VALUES (?, ?, ?, ?)`
        ).bind(t.id, t.site_id, t.generation, h.household_id),
        db.prepare('DELETE FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?')
          .bind(t.site_id, t.generation, h.household_id),
        db.prepare('DELETE FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?')
          .bind(t.site_id, t.generation, h.household_id),
        db.prepare(
          `UPDATE rsvp_households
           SET active = 0, token_digest = NULL, label = '[erased]'
           WHERE site_id = ? AND generation = ? AND household_id = ?`
        ).bind(t.site_id, t.generation, h.household_id),
        db.prepare(
          'DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?'
        ).bind(t.id, t.site_id, t.generation, h.household_id),
      ]);
      purgedResponses += Number(delR.meta?.changes || 0);
      purgedGrants += Number(delG.meta?.changes || 0);
      revokedHouseholds += Number(updH.meta?.changes || 0);
    }
  }

  return {
    ok: true,
    matchedTombstones,
    purgedResponses,
    purgedGrants,
    revokedHouseholds,
  };
}
