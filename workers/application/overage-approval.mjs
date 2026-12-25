// D22: Configurable storage/plan quota check and explicit per-charge overage approval.
// Never enables automatic overage billing (autoChargeEnabled is always false).
// Supports optional explicit expires_at and append-only cancellation records.
// Unset plan limits fail closed; Cashfree remains deferred/disabled.
// NOT mounted into any production route yet.

export function evaluateStorageQuota({
  configuredLimitMb = null,
  usedMb = 0,
  additionalMb = 0,
} = {}) {
  if (!Number.isFinite(configuredLimitMb) || configuredLimitMb <= 0) {
    return { allowed: false, reason: 'storage_limit_unset', requiresExplicitApproval: true, autoChargeEnabled: false };
  }
  if (!Number.isFinite(usedMb) || usedMb < 0 || !Number.isFinite(additionalMb) || additionalMb < 0) {
    return { allowed: false, reason: 'invalid_usage_value', requiresExplicitApproval: true, autoChargeEnabled: false };
  }
  const projectedMb = Number(usedMb) + Number(additionalMb);
  if (projectedMb > configuredLimitMb) {
    return {
      allowed: false,
      reason: 'quota_exceeded',
      overageMb: projectedMb - configuredLimitMb,
      requiresExplicitApproval: true,
      autoChargeEnabled: false,
    };
  }
  return {
    allowed: true,
    reason: 'within_quota',
    remainingMb: configuredLimitMb - projectedMb,
    requiresExplicitApproval: false,
    autoChargeEnabled: false,
  };
}

function replayMatches(existing, expected) {
  return (
    existing.account_id === expected.accountId &&
    existing.payer_id === expected.payerId &&
    existing.scope_ref === expected.scopeRef &&
    existing.plan_code === expected.planCode &&
    existing.amount_minor === expected.amountMinor &&
    existing.currency === expected.currency &&
    existing.state === expected.state &&
    (existing.approval_ref ?? null) === (expected.approvalRef ?? null) &&
    (existing.expires_at ?? null) === (expected.expiresAt ?? null)
  );
}

export async function recordExplicitOverageApproval(db, {
  idempotencyKey,
  accountId,
  payerId,
  scopeRef,
  planCode,
  amountMinor,
  currency = 'INR',
  explicitlyApproved = false,
  approvalRef = null,
  expiresAt = null,
  autoChargeRequested = false,
}, now = Date.now()) {
  if (autoChargeRequested) {
    return { ok: false, status: 403, error: 'automatic_overage_billing_disabled', autoChargeEnabled: false };
  }
  if (
    typeof idempotencyKey !== 'string' || !idempotencyKey.trim() ||
    typeof accountId !== 'string' || !accountId.trim() ||
    typeof payerId !== 'string' || !payerId.trim() ||
    typeof scopeRef !== 'string' || !scopeRef.trim() ||
    typeof planCode !== 'string' || !planCode.trim()
  ) {
    return { ok: false, status: 400, error: 'invalid_approval_scope', autoChargeEnabled: false };
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, status: 400, error: 'invalid_amount_or_currency', autoChargeEnabled: false };
  }
  if (!Number.isSafeInteger(now) || now <= 0) {
    return { ok: false, status: 400, error: 'invalid_clock', autoChargeEnabled: false };
  }
  if (expiresAt !== null && (!Number.isSafeInteger(expiresAt) || expiresAt <= now)) {
    return { ok: false, status: 400, error: 'invalid_expiry', autoChargeEnabled: false };
  }

  const cleanApprovalRef = typeof approvalRef === 'string' && approvalRef.trim() ? approvalRef.trim() : null;
  const state = explicitlyApproved === true && cleanApprovalRef ? 'approved' : 'denied';
  const expected = {
    accountId: accountId.trim(),
    payerId: payerId.trim(),
    scopeRef: scopeRef.trim(),
    planCode: planCode.trim(),
    amountMinor,
    currency,
    state,
    approvalRef: state === 'approved' ? cleanApprovalRef : null,
    expiresAt,
  };

  const existing = await db.prepare(
    'SELECT * FROM overage_charge_approvals WHERE idempotency_key = ?'
  ).bind(idempotencyKey.trim()).first();
  if (existing) {
    if (!replayMatches(existing, expected)) {
      return { ok: false, status: 409, error: 'idempotency_key_conflict', autoChargeEnabled: false };
    }
    return {
      ok: existing.state === 'approved',
      status: existing.state === 'approved' ? 200 : 403,
      replayed: true,
      id: existing.id,
      state: existing.state,
      expiresAt: existing.expires_at ?? null,
      autoChargeEnabled: false,
    };
  }

  const id = crypto.randomUUID();
  const denialReason = state === 'denied' ? 'explicit_approval_missing' : null;
  await db.prepare(
    `INSERT INTO overage_charge_approvals
     (id, idempotency_key, account_id, payer_id, scope_ref, plan_code, amount_minor, currency,
      auto_charge_enabled, state, approval_ref, denial_reason, expires_at, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
  ).bind(
    id, idempotencyKey.trim(), expected.accountId, expected.payerId, expected.scopeRef, expected.planCode,
    expected.amountMinor, expected.currency, expected.state, expected.approvalRef, denialReason, expected.expiresAt, now
  ).run();

  if (state === 'denied') {
    return { ok: false, status: 403, replayed: false, id, state, error: denialReason, autoChargeEnabled: false };
  }
  return { ok: true, status: 201, replayed: false, id, state, expiresAt: expected.expiresAt, autoChargeEnabled: false };
}

/**
 * Append-only cancellation of an existing overage approval. Never mutates or deletes
 * the original approval row; blocks future usability immediately.
 */
export async function cancelOverageApproval(db, {
  approvalId,
  accountId,
  payerId,
  reason = 'owner_cancelled',
  idempotencyKey,
}, now = Date.now()) {
  if (!approvalId || !accountId || !payerId || !reason?.trim() || !idempotencyKey?.trim()) {
    return { ok: false, status: 400, error: 'invalid_cancellation_request', autoChargeEnabled: false };
  }
  const approval = await db.prepare(
    'SELECT id, account_id, payer_id, state FROM overage_charge_approvals WHERE id = ?'
  ).bind(approvalId).first();
  if (!approval || approval.account_id !== accountId || approval.payer_id !== payerId) {
    return { ok: false, status: 403, error: 'cancellation_denied', autoChargeEnabled: false };
  }
  const existing = await db.prepare(
    'SELECT * FROM overage_approval_cancellations WHERE approval_id = ? OR idempotency_key = ?'
  ).bind(approvalId, idempotencyKey.trim()).first();
  if (existing) {
    if (existing.approval_id === approvalId && existing.idempotency_key === idempotencyKey.trim() && existing.account_id === accountId && existing.payer_id === payerId && existing.reason === reason.trim()) {
      return { ok: true, status: 200, replayed: true, cancellationId: existing.id, approvalId, autoChargeEnabled: false };
    }
    return { ok: false, status: 409, error: 'cancellation_conflict', autoChargeEnabled: false };
  }
  const id = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO overage_approval_cancellations
     (id, approval_id, idempotency_key, account_id, payer_id, reason, cancelled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, approvalId, idempotencyKey.trim(), accountId, payerId, reason.trim(), now).run();
  return { ok: true, status: 201, replayed: false, cancellationId: id, approvalId, autoChargeEnabled: false };
}

/**
 * Checks whether an approval is currently usable for an exact charge scope.
 */
export async function checkOverageApprovalUsable(db, {
  approvalId,
  accountId,
  payerId,
  scopeRef,
  amountMinor,
  currency = 'INR',
}, now = Date.now()) {
  const row = await db.prepare(
    `SELECT a.*, c.id AS cancellation_id
     FROM overage_charge_approvals a
     LEFT JOIN overage_approval_cancellations c ON c.approval_id = a.id
     WHERE a.id = ?`
  ).bind(approvalId).first();
  if (!row || row.account_id !== accountId || row.payer_id !== payerId || row.scope_ref !== scopeRef || row.amount_minor !== amountMinor || row.currency !== currency) {
    return { usable: false, reason: 'approval_not_found_or_mismatch', autoChargeEnabled: false };
  }
  if (row.state !== 'approved') {
    return { usable: false, reason: 'approval_not_approved', autoChargeEnabled: false };
  }
  if (row.cancellation_id) {
    return { usable: false, reason: 'approval_cancelled', autoChargeEnabled: false };
  }
  if (row.expires_at !== null && now >= row.expires_at) {
    return { usable: false, reason: 'approval_expired', autoChargeEnabled: false };
  }
  return { usable: true, reason: 'approved_and_active', approvalId: row.id, autoChargeEnabled: false };
}
