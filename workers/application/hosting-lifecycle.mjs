// Pure controlled-clock hosting lifecycle and 15-day grace period engine (D05, 25 Dec 2026).
// Never guesses hosting duration or reminder offsets, and never infers deletion from expiry.
export const DEFAULT_GRACE_DAYS = 15;
export const MS_PER_DAY = 86_400_000;

function assertTimestamp(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Invalid ${label}`);
}

export function evaluateHostingState({ expiresAtMs, graceDays = DEFAULT_GRACE_DAYS, nowMs }) {
  assertTimestamp(expiresAtMs, 'expiresAtMs');
  assertTimestamp(nowMs, 'nowMs');
  if (!Number.isSafeInteger(graceDays) || graceDays < 0 || graceDays > 365) {
    throw new RangeError('Invalid graceDays');
  }
  const graceEndsAtMs = expiresAtMs + graceDays * MS_PER_DAY;
  assertTimestamp(graceEndsAtMs, 'graceEndsAtMs');
  if (nowMs < expiresAtMs) {
    return {
      state: 'active',
      expiresAtMs,
      graceEndsAtMs,
      graceDaysRemaining: graceDays,
      guestAccessible: true,
      neverDeleteFromExpiry: true,
    };
  }
  if (nowMs < graceEndsAtMs) {
    return {
      state: 'grace',
      expiresAtMs,
      graceEndsAtMs,
      graceDaysRemaining: Math.ceil((graceEndsAtMs - nowMs) / MS_PER_DAY),
      guestAccessible: true,
      neverDeleteFromExpiry: true,
    };
  }
  return {
    state: 'expired',
    expiresAtMs,
    graceEndsAtMs,
    graceDaysRemaining: 0,
    guestAccessible: false,
    neverDeleteFromExpiry: true,
  };
}

/**
 * Computes idempotent renewal reminders due at nowMs without inventing unconfigured offsets.
 * Each emitted key is scoped to (invitationId, expiresAtMs, kind) so a renewal cleanly resets
 * the schedule while duplicate cron ticks never re-emit an already-sent notice.
 */
export function planHostingReminders({
  invitationId,
  expiresAtMs,
  graceDays = DEFAULT_GRACE_DAYS,
  reminderOffsetsDays = [],
  nowMs,
  sentKeys = new Set(),
}) {
  if (typeof invitationId !== 'string' || !invitationId.trim()) throw new RangeError('Invalid invitationId');
  const status = evaluateHostingState({ expiresAtMs, graceDays, nowMs });
  if (!Array.isArray(reminderOffsetsDays) || reminderOffsetsDays.some((d) => !Number.isSafeInteger(d) || d < 0 || d > 365)) {
    throw new RangeError('Invalid reminderOffsetsDays');
  }
  const sent = new Set(sentKeys);
  const due = [];
  const emit = (kind) => {
    const idempotencyKey = `hosting:${invitationId}:${expiresAtMs}:${kind}`;
    if (!sent.has(idempotencyKey)) {
      sent.add(idempotencyKey); // Suppress repeated offsets within this tick without mutating caller state.
      due.push({ idempotencyKey, kind, expiresAtMs, graceEndsAtMs: status.graceEndsAtMs });
    }
  };

  for (const offset of reminderOffsetsDays) {
    const triggerAt = expiresAtMs - offset * MS_PER_DAY;
    if (nowMs >= triggerAt && nowMs < expiresAtMs) emit(`pre-expiry-${offset}d`);
  }
  if (status.state === 'grace') emit('grace-entered');
  if (status.state === 'expired') emit('grace-expired');
  return due;
}

/**
 * Computes the new hosting expiry on renewal.
 * Early renewals extend from currentExpiresAtMs (preserving paid time);
 * post-expiry renewals extend from nowMs. Never guesses durationDays.
 */
export function computeRenewalExpiry({ currentExpiresAtMs, durationDays, nowMs }) {
  assertTimestamp(currentExpiresAtMs, 'currentExpiresAtMs');
  assertTimestamp(nowMs, 'nowMs');
  if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
    throw new RangeError('durationDays must be an explicit integer between 1 and 3650');
  }
  const base = Math.max(currentExpiresAtMs, nowMs);
  const expiresAtMs = base + durationDays * MS_PER_DAY;
  assertTimestamp(expiresAtMs, 'renewed expiresAtMs');
  return expiresAtMs;
}
