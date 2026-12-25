// D22: Configurable storage/plan quota check and explicit per-charge overage approval.
// Never enables automatic overage billing (autoChargeEnabled is always false).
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
    (existing.approval_ref ?? null) === (expected.approvalRef ?? null)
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
      autoChargeEnabled: false,
    };
  }

  const id = crypto.randomUUID();
  const denialReason = state === 'denied' ? 'explicit_approval_missing' : null;
  await db.prepare(
    `INSERT INTO overage_charge_approvals
     (id, idempotency_key, account_id, payer_id, scope_ref, plan_code, amount_minor, currency,
      auto_charge_enabled, state, approval_ref, denial_reason, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
  ).bind(
    id, idempotencyKey.trim(), expected.accountId, expected.payerId, expected.scopeRef, expected.planCode,
    expected.amountMinor, expected.currency, expected.state, expected.approvalRef, denialReason, now
  ).run();

  if (state === 'denied') {
    return { ok: false, status: 403, replayed: false, id, state, error: denialReason, autoChargeEnabled: false };
  }
  return { ok: true, status: 201, replayed: false, id, state, autoChargeEnabled: false };
}
