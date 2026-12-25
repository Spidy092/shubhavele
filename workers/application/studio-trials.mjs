// D17 & D19: Verified Studio trial requests and configurable seat/storage cap checks.
// Unset trial duration/storage/seat values fail closed (never invent commercial defaults).
// Production Studio access ALWAYS requires explicit team approval (never auto-promoted).
// Keeps D17's 3-shared-preview customer limit strictly separate from Studio seat limits.

export const CUSTOMER_SHARED_PREVIEW_LIMIT = 3;

export async function submitStudioTrialRequest(db, {
  applicantId,
  studioName,
  emailVerified = false,
  trialEnabled = false,
  configuredLimits = {},
}, now = Date.now()) {
  if (!trialEnabled) {
    return { ok: false, status: 403, error: 'studio_trials_disabled' };
  }
  if (!emailVerified) {
    return { ok: false, status: 403, error: 'verified_email_required' };
  }
  const cleanName = typeof studioName === 'string' ? studioName.trim() : '';
  if (cleanName.length < 2 || cleanName.length > 120 || !applicantId) {
    return { ok: false, status: 400, error: 'invalid_trial_request' };
  }
  const { durationDays = null, storageLimitMb = null, seatLimit = null } = configuredLimits || {};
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

export async function activateApprovedTrial(db, {
  requestId,
  reviewerId,
  durationDays,
  storageLimitMb,
  seatLimit,
}, now = Date.now()) {
  if (!Number.isInteger(durationDays) || durationDays <= 0 ||
      !Number.isInteger(storageLimitMb) || storageLimitMb <= 0 ||
      !Number.isInteger(seatLimit) || seatLimit <= 0) {
    return { ok: false, status: 400, error: 'explicit_trial_limits_required' };
  }
  const expiresAt = now + durationDays * 86_400_000;
  const res = await db.prepare(
    `UPDATE studio_trial_requests
     SET state = 'trial_active', trial_duration_days = ?, trial_storage_limit_mb = ?,
         trial_seat_limit = ?, trial_started_at = ?, trial_expires_at = ?,
         reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ? AND state = 'pending_review'`
  ).bind(durationDays, storageLimitMb, seatLimit, now, expiresAt, reviewerId, now, now, requestId).run();
  if (!res.meta?.changes) return { ok: false, status: 409, error: 'trial_not_pending' };
  return { ok: true, status: 200, id: requestId, state: 'trial_active', trialExpiresAt: expiresAt, productionAccessGranted: false };
}

/**
 * Evaluates Studio seat capacity independently from D17's 3-shared-preview customer limit.
 */
export function checkStudioSeatAllocation({
  configuredSeatLimit = null,
  activeMemberCount = 0,
  requestedSeats = 1,
} = {}) {
  if (!Number.isInteger(configuredSeatLimit) || configuredSeatLimit <= 0) {
    return { allowed: false, reason: 'seat_limit_unset', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  if (activeMemberCount + requestedSeats > configuredSeatLimit) {
    return { allowed: false, reason: 'seat_limit_exceeded', customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
  }
  return { allowed: true, reason: 'within_seat_limit', remainingSeats: configuredSeatLimit - (activeMemberCount + requestedSeats), customerPreviewLimitUnchanged: CUSTOMER_SHARED_PREVIEW_LIMIT };
}
