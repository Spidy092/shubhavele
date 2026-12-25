// D07 <-> D10 reconciliation: narrowly authorized RSVP consent-withdrawal & erasure
// with append-only hashed tombstones and backup-restore resurrection prevention.
// Keeps deleted guest names, answers, and bearer capability tokens OUT of tombstones.
//
// Security invariants enforced here (PR #103 review #8056618032):
// 1. Authorization ALWAYS executes BEFORE idempotency-key lookup (no receipt leak).
// 2. Idempotent replay requires exact match on actor_id, actor_role, site_id,
//    generation, scope_kind, target_digest, and reason (mismatch => 409 conflict).
// 3. Privacy-operator authority is NEVER accepted from caller-supplied role strings;
//    it must come from a server-injected authorizePrivacyOperator verifier.
// 4. Household revocation and label/token clearing execute unconditionally even at
//    the rsvp_households schema version ceiling (version = 50), preserving all CHECKs.
// 5. Revocation is verified atomically inside D1 (BEFORE DELETE trigger on transient
//    rsvp_erasure_authorizations) AND checked via meta.changes before returning success.

const VALID_REASONS = new Set(['consent_withdrawal', 'owner_request', 'retention_expiry', 'privacy_erasure']);
const COPY_CLASSES = Object.freeze(['original', 'derivative', 'cache', 'log', 'backup']);
const HOUSEHOLD_MAX_VERSION = 50;
const ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildCopyStatus(now) {
  return {
    original: { status: 'deleted_in_primary_db', at: now },
    derivative: { status: 'no_rsvp_public_html_derivative', at: now },
    cache: { status: 'pending_verification', at: null },
    log: { status: 'pending_verification_no_pii_logged', at: null },
    backup: { status: 'protected_by_restore_tombstone_fence', at: now },
  };
}

/**
 * Resolves exact trusted actor identity and role.
 * - Owner path: verified directly against D1 rsvp_site_scopes + invitations + active
 *   non-expired session + emailVerified=1.
 * - Privacy-operator path: MUST be proven by a server-injected authorizePrivacyOperator
 *   callback returning { authorized: true, actorId, scope: 'rsvp.erase', siteId, generation,
 *   householdId, expiresMs > now }. Caller-supplied actorRole strings are NEVER trusted.
 */
async function resolveAuthorizedErasureActor(db, {
  siteId,
  generation,
  householdId,
  actorId,
  sessionId,
  now,
  authorizePrivacyOperator,
}) {
  // Path A: server-injected privacy operator proof (checked only when verifier supplied)
  if (typeof authorizePrivacyOperator === 'function') {
    const grant = await authorizePrivacyOperator({
      action: 'rsvp.erase',
      siteId,
      generation,
      householdId,
      actorId: actorId ?? null,
      sessionId: sessionId ?? null,
      now,
    });
    if (
      grant &&
      grant.authorized === true &&
      typeof grant.actorId === 'string' &&
      ID_RE.test(grant.actorId) &&
      grant.scope === 'rsvp.erase' &&
      grant.siteId === siteId &&
      grant.generation === generation &&
      grant.householdId === householdId &&
      Number.isSafeInteger(grant.expiresMs) &&
      grant.expiresMs > now
    ) {
      return { actorId: grant.actorId, actorRole: 'privacy_operator' };
    }
  }

  // Path B: verified site owner with active, non-expired session in D1
  if (typeof actorId === 'string' && ID_RE.test(actorId) && typeof sessionId === 'string' && sessionId.length > 0) {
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
    if (auth?.ok) {
      return { actorId, actorRole: 'owner' };
    }
  }

  return null;
}

function replayMatchesExactly(existing, expected) {
  return (
    existing.actor_id === expected.actorId &&
    existing.actor_role === expected.actorRole &&
    existing.site_id === expected.siteId &&
    existing.generation === expected.generation &&
    existing.scope_kind === 'household' &&
    existing.target_digest === expected.targetDigest &&
    existing.reason === expected.reason
  );
}

/**
 * Erases targeted RSVP household responses and grants, revokes the household capability
 * token and clears its label unconditionally (including at version = 50), and records an
 * append-only hashed tombstone — all inside one atomic, self-verifying D1 batch.
 *
 * NOTE: Any caller-supplied `actorRole` property is intentionally ignored.
 */
export async function eraseRsvpHouseholdData(db, input = {}, now = Date.now(), options = {}) {
  const {
    siteId,
    generation,
    householdId,
    actorId,
    sessionId = null,
    reason = 'consent_withdrawal',
    idempotencyKey,
  } = input || {};
  const { authorizePrivacyOperator } = options || {};

  if (
    !db || typeof db.prepare !== 'function' || typeof db.batch !== 'function' ||
    typeof siteId !== 'string' || !siteId ||
    !Number.isSafeInteger(generation) || generation < 1 ||
    typeof householdId !== 'string' || !householdId ||
    typeof idempotencyKey !== 'string' || !ID_RE.test(idempotencyKey) ||
    !VALID_REASONS.has(reason) ||
    !Number.isSafeInteger(now) || now <= 0
  ) {
    return { ok: false, status: 400, error: 'invalid_erasure_request' };
  }

  // 1. ALWAYS authorize BEFORE looking up or returning any existing receipt.
  const actor = await resolveAuthorizedErasureActor(db, {
    siteId,
    generation,
    householdId,
    actorId,
    sessionId,
    now,
    authorizePrivacyOperator,
  });
  if (!actor) {
    return { ok: false, status: 403, error: 'erasure_denied' };
  }

  const targetDigest = await sha256Hex(`rsvp-hh:${siteId}:${generation}:${householdId}`);

  // 2. Bind idempotent replay to the exact authorized actor, role, site, generation, target, and reason.
  const existing = await db.prepare(
    `SELECT id, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
            deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms
     FROM rsvp_erasure_tombstones
     WHERE idempotency_key = ?`
  ).bind(idempotencyKey).first();

  if (existing) {
    if (!replayMatchesExactly(existing, {
      actorId: actor.actorId,
      actorRole: actor.actorRole,
      siteId,
      generation,
      targetDigest,
      reason,
    })) {
      return { ok: false, status: 409, error: 'idempotency_key_conflict' };
    }
    return {
      ok: true,
      status: 200,
      replayed: true,
      tombstoneId: existing.id,
      targetDigest: existing.target_digest,
      deletedResponses: existing.deleted_responses,
      deletedGrants: existing.deleted_grants,
      revokedHouseholds: existing.revoked_households,
      copyClasses: JSON.parse(existing.copy_classes_json),
      requiredCopyClasses: COPY_CLASSES,
    };
  }

  const tombstoneId = crypto.randomUUID();
  const copyClasses = buildCopyStatus(now);

  // Measure rows to be erased (counts only; zero PII retained).
  const [respCnt, grantCnt, hhRow] = await Promise.all([
    db.prepare('SELECT count(*) AS n FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
    db.prepare('SELECT count(*) AS n FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
    db.prepare('SELECT version, active FROM rsvp_households WHERE site_id = ? AND generation = ? AND household_id = ?')
      .bind(siteId, generation, householdId).first(),
  ]);
  const deletedResponses = Number(respCnt?.n || 0);
  const deletedGrants = Number(grantCnt?.n || 0);
  const hadHousehold = Boolean(hhRow);

  // 3. Atomic self-verifying batch:
  //    - Inserts tombstone + transient authorization row.
  //    - Deletes responses & grants.
  //    - Unconditionally revokes household, clears token_digest & label — clamping version
  //      at HOUSEHOLD_MAX_VERSION (50) so schema CHECK(version BETWEEN 1 AND 50) holds.
  //    - Deletes transient authorization row, firing trg_rsvp_erasure_verify_revoked which
  //      ABORTS & rolls back the ENTIRE transaction if any record or active flag survives.
  let results;
  try {
    results = await db.batch([
      db.prepare(
        `INSERT INTO rsvp_erasure_tombstones
         (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
          deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
         VALUES (?, ?, ?, ?, 'household', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tombstoneId, idempotencyKey, siteId, generation, targetDigest, reason, actor.actorId, actor.actorRole,
        deletedResponses, deletedGrants, hadHousehold ? 1 : 0, JSON.stringify(copyClasses), now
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
         SET active = 0,
             token_digest = NULL,
             label = '[erased]',
             version = CASE WHEN version < ? THEN version + 1 ELSE ? END
         WHERE site_id = ? AND generation = ? AND household_id = ?`
      ).bind(HOUSEHOLD_MAX_VERSION, HOUSEHOLD_MAX_VERSION, siteId, generation, householdId),
      db.prepare(
        'DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?'
      ).bind(tombstoneId, siteId, generation, householdId),
    ]);
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('UNIQUE constraint')) {
      // Concurrent replay race: re-authorize & verify exact payload match before returning receipt.
      const raced = await db.prepare(
        `SELECT id, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
                deleted_responses, deleted_grants, revoked_households, copy_classes_json
         FROM rsvp_erasure_tombstones WHERE idempotency_key = ?`
      ).bind(idempotencyKey).first();
      if (raced && replayMatchesExactly(raced, {
        actorId: actor.actorId,
        actorRole: actor.actorRole,
        siteId,
        generation,
        targetDigest,
        reason,
      })) {
        return {
          ok: true,
          status: 200,
          replayed: true,
          tombstoneId: raced.id,
          targetDigest: raced.target_digest,
          deletedResponses: raced.deleted_responses,
          deletedGrants: raced.deleted_grants,
          revokedHouseholds: raced.revoked_households,
          copyClasses: JSON.parse(raced.copy_classes_json),
          requiredCopyClasses: COPY_CLASSES,
        };
      }
      return { ok: false, status: 409, error: 'idempotency_key_conflict' };
    }
    return { ok: false, status: 503, error: 'erasure_failed_rolled_back' };
  }

  const [, , delR, delG, updH, delA] = results;
  const actualDeletedResponses = Number(delR?.meta?.changes || 0);
  const actualDeletedGrants = Number(delG?.meta?.changes || 0);
  const actualRevokedHouseholds = Number(updH?.meta?.changes || 0);
  if ((hadHousehold && actualRevokedHouseholds !== 1) || Number(delA?.meta?.changes || 0) !== 1) {
    return { ok: false, status: 503, error: 'erasure_verification_incomplete' };
  }

  return {
    ok: true,
    status: 200,
    replayed: false,
    tombstoneId,
    targetDigest,
    deletedResponses: actualDeletedResponses,
    deletedGrants: actualDeletedGrants,
    revokedHouseholds: actualRevokedHouseholds,
    copyClasses,
    requiredCopyClasses: COPY_CLASSES,
  };
}

/**
 * Backup-restore resurrection fence: given an exported list of erasure tombstones from
 * the authoritative tombstone ledger, re-applies erasure against any restored D1 copy so
 * withdrawn or deleted guest responses and bearer capability tokens cannot resurrect.
 * Fails honestly (ok: false) if any tombstone fails validation or revocation.
 */
export async function reconcileRsvpRestoreAgainstTombstones(db, tombstones = [], { now = Date.now() } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function' || !Array.isArray(tombstones)) {
    return { ok: false, error: 'invalid_restore_input', matchedTombstones: 0, purgedResponses: 0, purgedGrants: 0, revokedHouseholds: 0, errors: ['invalid_restore_input'] };
  }

  let purgedResponses = 0;
  let purgedGrants = 0;
  let revokedHouseholds = 0;
  let matchedTombstones = 0;
  const errors = [];

  for (const t of tombstones) {
    if (
      !t ||
      t.scope_kind !== 'household' ||
      typeof t.id !== 'string' || !t.id ||
      typeof t.idempotency_key !== 'string' || !t.idempotency_key ||
      typeof t.site_id !== 'string' || !t.site_id ||
      !Number.isSafeInteger(t.generation) || t.generation < 1 ||
      typeof t.target_digest !== 'string' || !/^[0-9a-f]{64}$/.test(t.target_digest) ||
      !VALID_REASONS.has(t.reason) ||
      !['owner', 'privacy_operator'].includes(t.actor_role) ||
      typeof t.actor_id !== 'string' || !t.actor_id.trim()
    ) {
      errors.push({ tombstoneId: t?.id ?? null, error: 'invalid_tombstone_record' });
      continue;
    }

    const hhs = await db.prepare(
      'SELECT household_id FROM rsvp_households WHERE site_id = ? AND generation = ?'
    ).bind(t.site_id, t.generation).all();

    for (const h of hhs.results || []) {
      const digest = await sha256Hex(`rsvp-hh:${t.site_id}:${t.generation}:${h.household_id}`);
      if (digest !== t.target_digest) continue;
      matchedTombstones += 1;
      try {
        const [, , delR, delG, updH, delA] = await db.batch([
          db.prepare(
            `INSERT OR IGNORE INTO rsvp_erasure_tombstones
             (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
              deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            t.id, t.idempotency_key, t.site_id, t.generation, t.scope_kind, t.target_digest,
            t.reason, t.actor_id, t.actor_role,
            Number(t.deleted_responses || 0), Number(t.deleted_grants || 0), Number(t.revoked_households || 0),
            typeof t.copy_classes_json === 'string' ? t.copy_classes_json : JSON.stringify(buildCopyStatus(now)),
            Number.isSafeInteger(t.recorded_ms) && t.recorded_ms > 0 ? t.recorded_ms : now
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
             SET active = 0,
                 token_digest = NULL,
                 label = '[erased]',
                 version = CASE WHEN version < ? THEN version + 1 ELSE ? END
             WHERE site_id = ? AND generation = ? AND household_id = ?`
          ).bind(HOUSEHOLD_MAX_VERSION, HOUSEHOLD_MAX_VERSION, t.site_id, t.generation, h.household_id),
          db.prepare(
            'DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?'
          ).bind(t.id, t.site_id, t.generation, h.household_id),
        ]);
        if (Number(updH?.meta?.changes || 0) !== 1 || Number(delA?.meta?.changes || 0) !== 1) {
          errors.push({ tombstoneId: t.id, error: 'restore_revocation_incomplete' });
          continue;
        }
        purgedResponses += Number(delR?.meta?.changes || 0);
        purgedGrants += Number(delG?.meta?.changes || 0);
        revokedHouseholds += Number(updH?.meta?.changes || 0);
      } catch {
        errors.push({ tombstoneId: t.id, error: 'restore_reconcile_aborted' });
      }
    }
  }

  return {
    ok: errors.length === 0,
    matchedTombstones,
    purgedResponses,
    purgedGrants,
    revokedHouseholds,
    errors,
  };
}
