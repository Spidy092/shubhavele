// D07/D10 per-invitation opt-in RSVP & private guest management service (25 Dec 2026).
// Default OFF for every invitation including existing invitations.
// Zero automatic messaging, tracking, payments, or public guest lists.

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });

const sha256Hex = async (value) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
};

const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'rsvp1_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

const isIdemKey = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(x);

async function requireOwnedInvitation(db, invitationId, ownerId) {
  return db.prepare('SELECT id, owner_id FROM invitations WHERE id = ? AND owner_id = ?').bind(invitationId, ownerId).first();
}

export async function getRsvpSettings(db, invitationId, ownerId) {
  if (!(await requireOwnedInvitation(db, invitationId, ownerId))) return json({ error: 'not_found' }, 404);
  const row = await db.prepare('SELECT * FROM invitation_rsvp_settings WHERE invitation_id = ?').bind(invitationId).first();
  if (!row) {
    return json({
      invitationId,
      enabled: false,
      version: 0,
      deadlineAt: null,
      maxGuestsTotal: null,
      consentVersion: null,
    });
  }
  return json({
    invitationId: row.invitation_id,
    enabled: row.enabled === 1,
    version: row.version,
    deadlineAt: row.deadline_at,
    maxGuestsTotal: row.max_guests_total,
    consentVersion: row.consent_version,
    updatedAt: row.updated_at,
  });
}

export async function updateRsvpSettings(db, invitationId, ownerId, input, now = Date.now()) {
  if (!(await requireOwnedInvitation(db, invitationId, ownerId))) return json({ error: 'not_found' }, 404);
  if (typeof input?.enabled !== 'boolean') return json({ error: 'enabled_boolean_required' }, 400);
  const deadlineAt = input.deadlineAt === undefined || input.deadlineAt === null ? null : input.deadlineAt;
  const maxGuestsTotal = input.maxGuestsTotal === undefined || input.maxGuestsTotal === null ? null : input.maxGuestsTotal;
  const consentVersion = typeof input.consentVersion === 'string' ? input.consentVersion.trim().slice(0, 64) : null;
  if (deadlineAt !== null && (!Number.isSafeInteger(deadlineAt) || deadlineAt <= 0)) {
    return json({ error: 'invalid_deadline' }, 400);
  }
  if (maxGuestsTotal !== null && (!Number.isSafeInteger(maxGuestsTotal) || maxGuestsTotal < 0 || maxGuestsTotal > 10000)) {
    return json({ error: 'invalid_capacity' }, 400);
  }
  if (input.enabled && !consentVersion) {
    return json({ error: 'consent_version_required' }, 400);
  }
  const expectedVersion = input.expectedVersion;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    return json({ error: 'expected_version_required' }, 400);
  }

  let res;
  if (expectedVersion === 0) {
    res = await db
      .prepare(
        `INSERT INTO invitation_rsvp_settings (invitation_id, enabled, version, deadline_at, max_guests_total, consent_version, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)
         ON CONFLICT (invitation_id) DO NOTHING`,
      )
      .bind(invitationId, input.enabled ? 1 : 0, deadlineAt, maxGuestsTotal, consentVersion, now)
      .run();
  } else {
    res = await db
      .prepare(
        `UPDATE invitation_rsvp_settings
         SET enabled = ?, version = version + 1, deadline_at = ?, max_guests_total = ?, consent_version = ?, updated_at = ?
         WHERE invitation_id = ? AND version = ?`,
      )
      .bind(input.enabled ? 1 : 0, deadlineAt, maxGuestsTotal, consentVersion, now, invitationId, expectedVersion)
      .run();
  }
  if ((res.meta?.changes ?? 0) !== 1) return json({ error: 'rsvp_settings_conflict' }, 409);
  return getRsvpSettings(db, invitationId, ownerId);
}

export async function addRsvpGuest(db, invitationId, ownerId, input, now = Date.now()) {
  if (!(await requireOwnedInvitation(db, invitationId, ownerId))) return json({ error: 'not_found' }, 404);
  const displayName = typeof input?.displayName === 'string' ? input.displayName.trim() : '';
  const maxPartySize = input?.maxPartySize ?? 1;
  if (!displayName || displayName.length > 120) return json({ error: 'invalid_display_name' }, 400);
  if (!Number.isSafeInteger(maxPartySize) || maxPartySize < 1 || maxPartySize > 20) {
    return json({ error: 'invalid_max_party_size' }, 400);
  }
  const id = crypto.randomUUID();
  const token = randomToken();
  const tokenDigest = await sha256Hex(token);
  await db
    .prepare(
      `INSERT INTO invitation_rsvp_guests (id, invitation_id, display_name, token_digest, max_party_size, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, invitationId, displayName, tokenDigest, maxPartySize, now)
    .run();
  // Return plaintext token exactly once on issuance; only SHA-256 digest is stored.
  return json({ id, invitationId, displayName, maxPartySize, token }, 201);
}

export async function revokeRsvpGuest(db, invitationId, ownerId, guestId, now = Date.now()) {
  if (!(await requireOwnedInvitation(db, invitationId, ownerId))) return json({ error: 'not_found' }, 404);
  const res = await db
    .prepare('UPDATE invitation_rsvp_guests SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ? AND invitation_id = ?')
    .bind(now, guestId, invitationId)
    .run();
  if ((res.meta?.changes ?? 0) !== 1) return json({ error: 'not_found' }, 404);
  return json({ revoked: true, guestId });
}

export async function listRsvpResponses(db, invitationId, ownerId) {
  if (!(await requireOwnedInvitation(db, invitationId, ownerId))) return json({ error: 'not_found' }, 404);
  const rows = await db
    .prepare(
      `SELECT g.id AS guestId, g.display_name AS displayName, g.max_party_size AS maxPartySize,
              g.revoked_at AS revokedAt, r.status, r.party_size AS partySize,
              r.consent_version AS consentVersion, r.consented_at AS consentedAt, r.updated_at AS updatedAt
       FROM invitation_rsvp_guests g
       LEFT JOIN invitation_rsvp_responses r ON r.guest_id = g.id
       WHERE g.invitation_id = ?
       ORDER BY g.created_at, g.id`,
    )
    .bind(invitationId)
    .all();
  const totalAttending = rows.results.reduce((acc, r) => acc + (r.status === 'attending' ? Number(r.partySize || 0) : 0), 0);
  return json({ invitationId, totalAttending, responses: rows.results });
}

async function resolveGuest(db, rawToken) {
  if (typeof rawToken !== 'string' || !/^rsvp1_[a-f0-9]{64}$/.test(rawToken)) return null;
  const digest = await sha256Hex(rawToken);
  return db
    .prepare(
      `SELECT g.*, s.enabled, s.deadline_at, s.max_guests_total, s.consent_version AS active_consent_version
       FROM invitation_rsvp_guests g
       LEFT JOIN invitation_rsvp_settings s ON s.invitation_id = g.invitation_id
       WHERE g.token_digest = ? AND g.revoked_at IS NULL`,
    )
    .bind(digest)
    .first();
}

export async function submitGuestRsvp(db, rawToken, input, now = Date.now()) {
  const guest = await resolveGuest(db, rawToken);
  if (!guest) return json({ error: 'guest_access_denied' }, 403);
  if (guest.enabled !== 1) return json({ error: 'rsvp_disabled' }, 409);
  if (guest.deadline_at !== null && now > Number(guest.deadline_at)) return json({ error: 'rsvp_deadline_passed' }, 409);

  const idem = input?.idempotencyKey;
  const status = input?.status;
  const partySize = input?.partySize;
  const consentVersion = typeof input?.consentVersion === 'string' ? input.consentVersion.trim() : '';
  if (!isIdemKey(idem)) return json({ error: 'idempotency_key_required' }, 400);
  if (!['attending', 'declined'].includes(status)) return json({ error: 'invalid_status' }, 400);
  if (consentVersion !== guest.active_consent_version) return json({ error: 'consent_version_mismatch' }, 409);
  if (status === 'attending') {
    if (!Number.isSafeInteger(partySize) || partySize < 1 || partySize > guest.max_party_size) {
      return json({ error: 'invalid_party_size' }, 400);
    }
  } else if (partySize !== 0) {
    return json({ error: 'invalid_party_size' }, 400);
  }

  // Exact replay check (idempotent duplicate submission never double-counts capacity).
  const existing = await db
    .prepare('SELECT id, status, party_size, idempotency_key, consent_version, consented_at, updated_at FROM invitation_rsvp_responses WHERE guest_id = ?')
    .bind(guest.id)
    .first();
  if (existing && existing.idempotency_key === idem) {
    return json({ receipt: { status: existing.status, partySize: existing.party_size, consentVersion: existing.consent_version, updatedAt: existing.updated_at }, replayed: true }, 200);
  }

  // Atomic capacity & live-enabled check inside SQLite statement prevents concurrent overbooking
  // and rejects stale submissions immediately after the owner disables RSVP.
  const previousParty = existing?.status === 'attending' ? Number(existing.party_size) : 0;
  const delta = status === 'attending' ? partySize - previousParty : -previousParty;
  const write = await db
    .prepare(
      `INSERT INTO invitation_rsvp_responses
         (id, invitation_id, guest_id, status, party_size, idempotency_key, consent_version, consented_at, updated_at)
       SELECT ?, g.invitation_id, g.id, ?, ?, ?, ?, ?, ?
       FROM invitation_rsvp_guests g
       JOIN invitation_rsvp_settings s ON s.invitation_id = g.invitation_id
       WHERE g.id = ? AND g.revoked_at IS NULL
         AND s.enabled = 1
         AND (s.deadline_at IS NULL OR s.deadline_at >= ?)
         AND (s.max_guests_total IS NULL OR
              (SELECT COALESCE(SUM(party_size), 0) FROM invitation_rsvp_responses WHERE invitation_id = g.invitation_id AND status = 'attending') + ? <= s.max_guests_total)
       ON CONFLICT (guest_id) DO UPDATE SET
         status = excluded.status,
         party_size = excluded.party_size,
         idempotency_key = excluded.idempotency_key,
         consent_version = excluded.consent_version,
         consented_at = excluded.consented_at,
         updated_at = excluded.updated_at
       WHERE excluded.idempotency_key <> invitation_rsvp_responses.idempotency_key`,
    )
    .bind(
      crypto.randomUUID(), status, partySize, idem, consentVersion, now, now,
      guest.id, now, delta,
    )
    .run();

  if ((write.meta?.changes ?? 0) !== 1) {
    // Recheck exact denial reason without disclosing other guests' responses or counts.
    const latest = await resolveGuest(db, rawToken);
    if (!latest) return json({ error: 'guest_access_denied' }, 403);
    if (latest.enabled !== 1) return json({ error: 'rsvp_disabled' }, 409);
    if (latest.deadline_at !== null && now > Number(latest.deadline_at)) return json({ error: 'rsvp_deadline_passed' }, 409);
    return json({ error: 'rsvp_capacity_full' }, 409);
  }
  return json({ receipt: { status, partySize, consentVersion, updatedAt: now }, replayed: false }, existing ? 200 : 201);
}

export async function withdrawGuestRsvp(db, rawToken, now = Date.now()) {
  const guest = await resolveGuest(db, rawToken);
  if (!guest) return json({ error: 'guest_access_denied' }, 403);
  const res = await db
    .prepare(
      `UPDATE invitation_rsvp_responses
       SET status = 'withdrawn', party_size = 0, updated_at = ?
       WHERE guest_id = ? AND status <> 'withdrawn'`,
    )
    .bind(now, guest.id)
    .run();
  return json({ withdrawn: true, changed: (res.meta?.changes ?? 0) === 1, updatedAt: now }, 200);
}
