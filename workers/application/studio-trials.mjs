// D17 & D19: Verified Studio trial requests and configurable seat/storage cap checks.
// Unset trial duration/storage/seat values fail closed (never invent commercial defaults).
// Production Studio access ALWAYS requires explicit team approval (never auto-promoted).
// Keeps D17's 3-shared-preview customer limit strictly separate from Studio seat limits.

export const CUSTOMER_SHARED_PREVIEW_LIMIT = 3;

const positiveSafeInteger = value => Number.isSafeInteger(value) && value > 0;
const nullableLimit = value => value === null || positiveSafeInteger(value);
const opaqueId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const nonnegativeSafeInteger = value => Number.isSafeInteger(value) && value >= 0;
const validTimestamp = value => nonnegativeSafeInteger(value) && Number.isFinite(new Date(value).getTime());
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const trialExpiry = (now, durationDays) => {
  const expiry = now + durationDays * 86_400_000;
  return validTimestamp(expiry) && expiry > now ? expiry : null;
};

// Internal helpers only: the caller must verify the authenticated applicant,
// current Studio trial policy and authorized team reviewer. These shape checks
// cannot establish identity, grant permission, or allocate seats atomically.

export async function submitStudioTrialRequest(db, input, now = Date.now()) {
  if (!isRecord(input)) return { ok: false, status: 400, error: 'invalid_trial_request' };
  const { applicantId, studioName, emailVerified = false, trialEnabled = false, configuredLimits = {} } = input;
  if (trialEnabled !== true) {
    return { ok: false, status: 403, error: 'studio_trials_disabled' };
  }
  if (emailVerified !== true) {
    return { ok: false, status: 403, error: 'verified_email_required' };
  }
  const cleanName = typeof studioName === 'string' ? studioName.trim() : '';
  if (cleanName.length < 2 || cleanName.length > 120 || !opaqueId(applicantId) || !validTimestamp(now)) {
    return { ok: false, status: 400, error: 'invalid_trial_request' };
  }
  if (configuredLimits !== null && !isRecord(configuredLimits)) {
    return { ok: false, status: 400, error: 'invalid_trial_limits' };
  }
  const { durationDays = null, storageLimitMb = null, seatLimit = null } = configuredLimits ?? {};
  if (![durationDays, storageLimitMb, seatLimit].every(nullableLimit) ||
      (durationDays !== null && trialExpiry(now, durationDays) === null)) {
    return { ok: false, status: 400, error: 'invalid_trial_limits' };
  }
  const id = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO studio_trial_requests
     (id, applicant_id, studio_name, email_verified_at_request, state, trial_duration_days,
      trial_storage_limit_mb, trial_seat_limit, auto_promoted, created_at, updated_at)
     VALUES (?, ?, ?, 1, 'pending_review', ?, ?, ?, 0, ?, ?)`
  ).bind(id, applicantId, cleanName, durationDays, storageLimitMb, seatLimit, now, now).run();
  return {
    ok: true,
    status: 201,
    id,
    state: 'pending_review',
    autoPromoted: false,
    limitsConfigured: durationDays !== null && storageLimitMb !== null && seatLimit !== null,
  };
}

export async function activateApprovedTrial(db, input, now = Date.now()) {
  if (!isRecord(input)) return { ok: false, status: 400, error: 'invalid_trial_review' };
  const { requestId, reviewerId, durationDays, storageLimitMb, seatLimit } = input;
  if (!opaqueId(requestId) || !opaqueId(reviewerId) || !validTimestamp(now)) {
    return { ok: false, status: 400, error: 'invalid_trial_review' };
  }
  if (![durationDays, storageLimitMb, seatLimit].every(positiveSafeInteger)) {
    return { ok: false, status: 400, error: 'explicit_trial_limits_required' };
  }
  const expiresAt = trialExpiry(now, durationDays);
  if (expiresAt === null) {
    return { ok: false, status: 400, error: 'invalid_trial_expiry' };
  }
  const res = await db.prepare(
    `UPDATE studio_trial_requests
     SET state = 'trial_active', trial_duration_days = ?, trial_storage_limit_mb = ?,
         trial_seat_limit = ?, trial_started_at = ?, trial_expires_at = ?,
         reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND state = 'pending_review' AND created_at <= ?`
  ).bind(durationDays, storageLimitMb, seatLimit, now, expiresAt, reviewerId, now, now, requestId, now).run();
  if (!res.meta?.changes) return { ok: false, status: 409, error: 'trial_not_pending' };
  return { ok: true, status: 200, id: requestId, state: 'trial_active', trialExpiresAt: expiresAt, productionAccessGranted: false };
}

// Read-only effective status for one request owned by the authenticated
// applicant. The future route must derive applicantId from trusted identity,
// not a URL/body claim. This projection is not a grant or entitlement check.
export async function getOwnStudioTrialRequest(db, input, now = Date.now()) {
  if (!isRecord(input) || !opaqueId(input.applicantId) || !opaqueId(input.requestId) || !validTimestamp(now)) {
    return { ok: false, status: 400, error: 'invalid_trial_request' };
  }
  const unavailable = () => ({ ok: false, status: 503, error: 'trial_status_unavailable' });
  try {
    // Deliberately do not select reviewer/notes, applicant identity, or unrelated requests.
    const row = await db.prepare(
      `SELECT id, studio_name, state, trial_duration_days, trial_storage_limit_mb,
              trial_seat_limit, trial_started_at, trial_expires_at, auto_promoted, created_at
       FROM studio_trial_requests WHERE id = ? AND applicant_id = ?`
    ).bind(input.requestId, input.applicantId).first();
    if (!row) return { ok: false, status: 404, error: 'trial_request_not_found' };
    if (row.id !== input.requestId || typeof row.studio_name !== 'string' ||
        row.studio_name.length < 2 || row.studio_name.length > 120 || row.auto_promoted !== 0 ||
        !validTimestamp(row.created_at) || ![row.trial_duration_days, row.trial_storage_limit_mb, row.trial_seat_limit].every(nullableLimit) ||
        !['pending_review', 'trial_active', 'trial_expired', 'approved_for_production', 'rejected'].includes(row.state)) {
      return unavailable();
    }
    const startedAt = row.trial_started_at, expiresAt = row.trial_expires_at;
    const hasWindow = startedAt !== null || expiresAt !== null;
    if (hasWindow && (!validTimestamp(startedAt) || !validTimestamp(expiresAt) || startedAt < row.created_at ||
        ![row.trial_duration_days, row.trial_storage_limit_mb, row.trial_seat_limit].every(positiveSafeInteger) ||
        trialExpiry(startedAt, row.trial_duration_days) !== expiresAt)) return unavailable();
    if ((['trial_active', 'trial_expired'].includes(row.state) && !hasWindow) ||
        (row.state === 'pending_review' && hasWindow) ||
        (row.state === 'trial_active' && startedAt > now)) return unavailable();

    // The exact stored cutoff is effective without relying on a scheduled
    // mutation. Preserve explicitly expired/rejected states and never revive.
    const state = row.state === 'trial_active' && now >= expiresAt ? 'trial_expired' : row.state;
    return {
      ok: true, status: 200,
      request: {
        id: row.id, studioName: row.studio_name, state,
        durationDays: row.trial_duration_days, storageLimitMb: row.trial_storage_limit_mb,
        seatLimit: row.trial_seat_limit, trialStartedAt: startedAt, trialExpiresAt: expiresAt,
        createdAt: row.created_at, autoPromoted: false, productionAccessGranted: false,
      },
    };
  } catch {
    return unavailable();
  }
}

/**
 * Evaluates Studio seat capacity independently from D17's 3-shared-preview customer limit.
 */
export function checkStudioSeatAllocation(input = {}) {
  if (!isRecord(input)) {
    return { allowed: false, reason: 'invalid_seat_count', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  const { configuredSeatLimit = null, activeMemberCount = null, requestedSeats = 1 } = input;
  if (!positiveSafeInteger(configuredSeatLimit)) {
    return { allowed: false, reason: 'seat_limit_unset', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  if (!nonnegativeSafeInteger(activeMemberCount) || !positiveSafeInteger(requestedSeats)) {
    return { allowed: false, reason: 'invalid_seat_count', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  // Subtract before comparing to avoid unsafe-integer sum arithmetic.
  const available = configuredSeatLimit - activeMemberCount;
  if (requestedSeats > available) {
    return { allowed: false, reason: 'seat_limit_exceeded', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  return { allowed: true, reason: 'within_seat_limit', remainingSeats: available - requestedSeats, customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
}
