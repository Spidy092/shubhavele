// D22: Configurable storage/plan quota check and explicit per-charge overage approval.
// Never enables automatic overage billing (autoChargeEnabled is always false).
// Unset plan limits fail closed; Cashfree remains deferred/disabled.

export function evaluateStorageQuota({
  configuredLimitMb = null,
  usedMb = 0,
  additionalMb = 0,
} = {}) {
  if (!Number.isFinite(configuredLimitMb) || configuredLimitMb <= 0) {
    return { allowed: false, reason: 'storage_limit_unset', requiresExplicitApproval: true, autoChargeEnabled: false };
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
    return { ok: false, status: 403, error: 'automatic_overage_billing_disabled' };
  }
  if (!idempotencyKey || !accountId || !payerId || !scopeRef || !planCode) {
    return { ok: false, status: 400, error: 'invalid_approval_scope' };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0 || !/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, status: 400, error: 'invalid_amount_or_currency' };
  }

  const existing = await db.prepare(
    'SELECT * FROM overage_charge_approvals WHERE idempotency_key = ?'
  ).bind(idempotencyKey).first();
  if (existing) {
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
  const state = explicitlyApproved && approvalRef ? 'approved' : 'denied';
  const denialReason = state === 'denied' ? 'explicit_approval_missing' : null;
  await db.prepare(
    `INSERT INTO overage_charge_approvals
     (id, idempotency_key, account_id, payer_id, scope_ref, plan_code, amount_minor, currency,
      auto_charge_enabled, state, approval_ref, denial_reason, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
  ).bind(id, idempotencyKey, accountId, payerId, scopeRef, planCode, amountMinor, currency, state, approvalRef, denialReason, now).run();

  if (state === 'denied') {
    return { ok: false, status: 403, replayed: false, id, state, error: denialReason, autoChargeEnabled: false };
  }
  return { ok: true, status: 201, replayed: false, id, state, autoChargeEnabled: false };
}
