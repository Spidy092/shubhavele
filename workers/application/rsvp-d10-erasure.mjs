// D07 <-> D10 reconciliation: narrowly authorized RSVP consent-withdrawal & erasure
// with append-only hashed tombstones and backup-restore resurrection prevention.
// Keeps deleted guest names, answers, and bearer capability tokens OUT of tombstones.
//
// Security & reliability invariants (PR #103 review #8056618032 + final verification):
// 1. Authorization ALWAYS executes BEFORE idempotency-key lookup (no receipt leak).
// 2. Idempotent replay requires exact match on actor_id, actor_role, site_id,
//    generation, scope_kind, target_digest, and reason (mismatch => 409 conflict).
// 3. Privacy-operator authority is NEVER accepted from caller-supplied role strings;
//    it must come from a server-injected authorizePrivacyOperator verifier.
// 4. Owner session validity is re-checked AT STATEMENT TIME inside the atomic db.batch();
//    if revoked/expired mid-flight, zero tombstone/delete/update writes occur (403).
// 5. Deleted-record counts (responses, grants, household) are computed INSIDE the exact
//    same atomic db.batch() as the deletes, guaranteeing stored tombstone, first-call
//    response, and idempotent replay ALWAYS report identical counts under concurrency.
// 6. Household revocation and label/token clearing execute unconditionally even at
//    version = 50, preserving CHECK(version BETWEEN 1 AND 50) and all schema constraints.
// 7. Commit-time BEFORE DELETE trigger on rsvp_erasure_authorizations aborts & rolls back
//    the entire transaction if ANY response, grant, active flag, token_digest, or label survives.
// 8. Backup-restore reconciliation detects duplicate-vs-conflicting tombstones explicitly
//    and never silently reuses a conflicting existing tombstone row.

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

async function resolveAuthorizedErasureActor(db, {
  siteId,
  generation,
  householdId,
  actorId,
  sessionId,
  now,
  authorizePrivacyOperator,
}) {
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
      return { actorId: grant.actorId, actorRole: 'privacy_operator', sessionId: null };
    }
  }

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
      return { actorId, actorRole: 'owner', sessionId };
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

function tombstoneMatchesIncoming(existing, incoming) {
  return (
    existing.id === incoming.id &&
    existing.idempotency_key === incoming.idempotency_key &&
    existing.site_id === incoming.site_id &&
    existing.generation === incoming.generation &&
    existing.scope_kind === incoming.scope_kind &&
    existing.target_digest === incoming.target_digest &&
    existing.reason === incoming.reason &&
    existing.actor_id === incoming.actor_id &&
    existing.actor_role === incoming.actor_role
  );
}

function receiptFromRow(row, replayed) {
  return {
    ok: true,
    status: 200,
    replayed,
    tombstoneId: row.id,
    targetDigest: row.target_digest,
    deletedResponses: row.deleted_responses,
    deletedGrants: row.deleted_grants,
    revokedHouseholds: row.revoked_households,
    copyClasses: JSON.parse(row.copy_classes_json),
    requiredCopyClasses: COPY_CLASSES,
  };
}

/**
 * Erases targeted RSVP household responses and grants, revokes the household capability
 * token and clears its label unconditionally (including at version = 50), and records an
 * append-only hashed tombstone with atomic statement-time counts — all inside one D1 batch.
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
  const expectedReplay = {
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    siteId,
    generation,
    targetDigest,
    reason,
  };

  // 2. Bind idempotent replay to the exact authorized actor, role, site, generation, target, and reason.
  const existing = await db.prepare(
    `SELECT id, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
            deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms
     FROM rsvp_erasure_tombstones
     WHERE idempotency_key = ?`
  ).bind(idempotencyKey).first();

  if (existing) {
    if (!replayMatchesExactly(existing, expectedReplay)) {
      return { ok: false, status: 409, error: 'idempotency_key_conflict' };
    }
    return receiptFromRow(existing, true);
  }

  const tombstoneId = crypto.randomUUID();
  const copyClassesJson = JSON.stringify(buildCopyStatus(now));

  // Statement-time authorization fence inside the atomic batch:
  // - For owners: re-verifies active non-expired session + emailVerified + site ownership.
  // - For server-verified privacy operators: already proven above; always evaluates true.
  const insertTombstoneStmt = actor.actorRole === 'owner'
    ? db.prepare(
        `INSERT INTO rsvp_erasure_tombstones
         (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
          deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
         SELECT ?, ?, ?, ?, 'household', ?, ?, ?, 'owner',
                (SELECT count(*) FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?),
                (SELECT count(*) FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?),
                (SELECT CASE WHEN EXISTS (SELECT 1 FROM rsvp_households WHERE site_id = ? AND generation = ? AND household_id = ?) THEN 1 ELSE 0 END),
                ?, ?
         WHERE EXISTS (
           SELECT 1
           FROM rsvp_site_scopes sc
           JOIN invitations i ON i.id = sc.site_id AND i.owner_id = sc.owner_id
           JOIN session s ON s.id = ? AND s.userId = ?
           JOIN user u ON u.id = s.userId
           WHERE sc.site_id = ? AND sc.generation = ? AND sc.owner_id = ?
             AND u.emailVerified = 1
             AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE unixepoch(s.expiresAt)*1000 END) > ?
         )`
      ).bind(
        tombstoneId, idempotencyKey, siteId, generation, targetDigest, reason, actor.actorId,
        siteId, generation, householdId,
        siteId, generation, householdId,
        siteId, generation, householdId,
        copyClassesJson, now,
        actor.sessionId, actor.actorId, siteId, generation, actor.actorId, now,
      )
    : db.prepare(
        `INSERT INTO rsvp_erasure_tombstones
         (id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
          deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms)
         SELECT ?, ?, ?, ?, 'household', ?, ?, ?, 'privacy_operator',
                (SELECT count(*) FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ?),
                (SELECT count(*) FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ?),
                (SELECT CASE WHEN EXISTS (SELECT 1 FROM rsvp_households WHERE site_id = ? AND generation = ? AND household_id = ?) THEN 1 ELSE 0 END),
                ?, ?`
      ).bind(
        tombstoneId, idempotencyKey, siteId, generation, targetDigest, reason, actor.actorId,
        siteId, generation, householdId,
        siteId, generation, householdId,
        siteId, generation, householdId,
        copyClassesJson, now,
      );

  const authGate = `EXISTS (SELECT 1 FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?)`;

  // 3. Atomic self-verifying batch with exact SQL-computed counts and mid-flight auth guard.
  let results;
  try {
    results = await db.batch([
      insertTombstoneStmt,
      db.prepare(
        `INSERT INTO rsvp_erasure_authorizations (tombstone_id, site_id, generation, household_id)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM rsvp_erasure_tombstones WHERE id = ?)`
      ).bind(tombstoneId, siteId, generation, householdId, tombstoneId),
      db.prepare(`DELETE FROM rsvp_responses WHERE site_id = ? AND generation = ? AND household_id = ? AND ${authGate}`)
        .bind(siteId, generation, householdId, tombstoneId, siteId, generation, householdId),
      db.prepare(`DELETE FROM rsvp_grant_versions WHERE site_id = ? AND generation = ? AND household_id = ? AND ${authGate}`)
        .bind(siteId, generation, householdId, tombstoneId, siteId, generation, householdId),
      db.prepare(
        `UPDATE rsvp_households
         SET active = 0,
             token_digest = NULL,
             label = '[erased]',
             version = CASE WHEN version < ? THEN version + 1 ELSE ? END
         WHERE site_id = ? AND generation = ? AND household_id = ? AND ${authGate}`
      ).bind(HOUSEHOLD_MAX_VERSION, HOUSEHOLD_MAX_VERSION, siteId, generation, householdId, tombstoneId, siteId, generation, householdId),
      db.prepare(
        'DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id = ? AND site_id = ? AND generation = ? AND household_id = ?'
      ).bind(tombstoneId, siteId, generation, householdId),
      db.prepare(
        `SELECT id, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
                deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms
         FROM rsvp_erasure_tombstones WHERE id = ?`
      ).bind(tombstoneId),
    ]);
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('UNIQUE constraint')) {
      const raced = await db.prepare(
        `SELECT id, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role,
                deleted_responses, deleted_grants, revoked_households, copy_classes_json, recorded_ms
         FROM rsvp_erasure_tombstones WHERE idempotency_key = ?`
      ).bind(idempotencyKey).first();
      if (raced && replayMatchesExactly(raced, expectedReplay)) {
        return receiptFromRow(raced, true);
      }
      return { ok: false, status: 409, error: 'idempotency_key_conflict' };
    }
    return { ok: false, status: 503, error: 'erasure_failed_rolled_back' };
  }

  const [insT, insA, delR, delG, updH, delA, selectT] = results;
  if (Number(insT?.meta?.changes || 0) === 0) {
    // Statement-time owner session fence rejected the write mid-flight. Zero mutations occurred.
    return { ok: false, status: 403, error: 'erasure_denied' };
  }
  const committed = selectT?.results?.[0];
  if (
    !committed ||
    Number(insA?.meta?.changes || 0) !== 1 ||
    Number(delA?.meta?.changes || 0) !== 1 ||
    Number(delR?.meta?.changes || 0) !== committed.deleted_responses ||
    Number(delG?.meta?.changes || 0) !== committed.deleted_grants ||
    Number(updH?.meta?.changes || 0) !== committed.revoked_households
  ) {
    return { ok: false, status: 503, error: 'erasure_verification_incomplete' };
  }

  return receiptFromRow(committed, false);
}

/**
 * Backup-restore resurrection fence: given an exported list of erasure tombstones from
 * the authoritative tombstone ledger, re-applies erasure against any restored D1 copy so
 * withdrawn or deleted guest responses and bearer capability tokens cannot resurrect.
 * Detects conflicting existing tombstone records (same id or idempotency_key with
 * differing fields) instead of silently ignoring them.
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

    // Check for duplicate vs conflicting existing tombstone row by id OR idempotency_key.
    const existingRows = await db.prepare(
      `SELECT id, idempotency_key, site_id, generation, scope_kind, target_digest, reason, actor_id, actor_role
       FROM rsvp_erasure_tombstones WHERE id = ? OR idempotency_key = ?`
    ).bind(t.id, t.idempotency_key).all();
    const conflicts = (existingRows.results || []).filter((row) => !tombstoneMatchesIncoming(row, t));
    if (conflicts.length > 0) {
      errors.push({ tombstoneId: t.id, error: 'conflicting_tombstone_record' });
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
