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

// Exact current business-settings key map. This consumes data supplied by a
// future trusted adapter, not an operator settings route, authority or grant.
const TRIAL_POLICY_FIELDS = Object.freeze({
  'studio.trial_enabled': 'enabled',
  'studio.trial_duration_days': 'durationDays',
  'studio.trial_storage_bytes': 'storageBytes',
  'studio.trial_photo_limit': 'photoLimit',
  'studio.trial_seat_limit': 'seatLimit',
  'studio.trial_project_limit': 'projectLimit',
});

// The caller must supply a coherent current read of all six settings from
// trusted versioned storage. Shape/revision/time checks alone cannot prove
// currency, authorization, or actual usage. No defaults or time-based refresh.
export function normalizeStudioTrialPolicySnapshot(input) {
  const invalid = () => ({ ok: false, error: 'invalid_trial_policy_snapshot' });
  const exactKeys = (record, keys) => isRecord(record) &&
    Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key));
  if (!exactKeys(input, ['observedAt', 'rows']) || !validTimestamp(input.observedAt) ||
      !Array.isArray(input.rows) || input.rows.length !== Object.keys(TRIAL_POLICY_FIELDS).length) {
    return invalid();
  }
  const { observedAt, rows } = input;
  const current = new Map();
  for (const row of rows) {
    if (!exactKeys(row, ['key', 'revision', 'value', 'recordedAt']) ||
        typeof row.key !== 'string' || !Object.hasOwn(TRIAL_POLICY_FIELDS, row.key) ||
        current.has(row.key) || !positiveSafeInteger(row.revision) ||
        !validTimestamp(row.recordedAt) || row.recordedAt > observedAt) {
      return invalid();
    }
    // Match existing settings data validators; the seat/project/photo limits
    // are nullable positive safe integers. Store bytes as bytes, not MB/GiB.
    const field = TRIAL_POLICY_FIELDS[row.key];
    if (field === 'enabled' ? typeof row.value !== 'boolean' : !nullableLimit(row.value) ||
        (row.value !== null && ((field === 'durationDays' && row.value > 90) ||
          (field === 'storageBytes' && row.value > 100 * 1024 ** 3)))) {
      return invalid();
    }
    current.set(row.key, row);
  }
  const limits = {}, sources = {};
  let enabled;
  for (const [key, field] of Object.entries(TRIAL_POLICY_FIELDS)) {
    const row = current.get(key);
    if (!row) return invalid();
    if (field === 'enabled') enabled = row.value;
    else limits[field] = row.value;
    sources[field] = { key, revision: row.revision, recordedAt: row.recordedAt };
  }
  return {
    ok: true,
    configurationState: !enabled ? 'disabled' : Object.values(limits).some(value => value === null) ? 'incomplete' : 'configured',
    snapshot: { observedAt, enabled, limits, sources },
  };
}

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
  // Optional coherent already-trusted settings observation; only with stable
  // intent. No operator reads or inferred defaults, and never convert bytes to MB.
  let pinned = null;
  if (Object.hasOwn(input,'policyObservation')) {
    const policy = normalizeStudioTrialPolicySnapshot(input.policyObservation);
    if (!Object.hasOwn(input,'intentKey') || !policy.ok || policy.configurationState !== 'configured' ||
        !validTimestamp(input.requestReceivedAt) || input.requestReceivedAt > policy.snapshot.observedAt ||
        policy.snapshot.observedAt > now || [durationDays,storageLimitMb,seatLimit].some(value => value !== null)) {
      return { ok:false,status:400,error:'invalid_trial_policy_observation' };
    }
    pinned = policy.snapshot;
  }
  const id = crypto.randomUUID();
  // An optional stable intent key identifies an ordinary pending submission,
  // not trial eligibility. Existing callers without it retain legacy behavior.
  if (Object.hasOwn(input, 'intentKey')) {
    const { intentKey } = input;
    if (!opaqueId(intentKey)) return { ok: false, status: 400, error: 'invalid_trial_intent' };
    const configured = durationDays !== null && storageLimitMb !== null && seatLimit !== null;
    const requestCreatedAt = pinned ? input.requestReceivedAt : now;
    // One atomic batch creates the pending request and original immutable
    // receipt, or reads the existing receipt. Never overwrite policy/limits.
    const writes = [
      db.prepare(`INSERT INTO studio_trial_requests
        (id, applicant_id, studio_name, email_verified_at_request, state, trial_duration_days,
         trial_storage_limit_mb, trial_seat_limit, auto_promoted, created_at, updated_at)
        SELECT ?, ?, ?, 1, 'pending_review', ?, ?, ?, 0, ?, ?
        WHERE NOT EXISTS(SELECT 1 FROM studio_trial_request_intents WHERE applicant_id=? AND intent_key=?)`)
        .bind(id, applicantId, cleanName, durationDays, storageLimitMb, seatLimit, requestCreatedAt, now, applicantId, intentKey),
      db.prepare(`INSERT INTO studio_trial_request_intents
        (applicant_id,intent_key,request_id,studio_name,limits_configured,submitted_at)
        SELECT applicant_id,?,id,studio_name,?,created_at FROM studio_trial_requests
        WHERE id=? AND applicant_id=? AND NOT EXISTS(
          SELECT 1 FROM studio_trial_request_intents WHERE applicant_id=? AND intent_key=?)`)
        .bind(intentKey, configured ? 1 : 0, id, applicantId, applicantId, intentKey),
    ];
    if (pinned) {
      const l=pinned.limits, r=pinned.sources;
      writes.push(db.prepare(`INSERT INTO studio_trial_policy_snapshots
        (request_id,observed_at,enabled,duration_days,storage_bytes,photo_limit,seat_limit,project_limit,
         enabled_revision,enabled_recorded_at,duration_revision,duration_recorded_at,storage_revision,storage_recorded_at,
         photo_revision,photo_recorded_at,seat_revision,seat_recorded_at,project_revision,project_recorded_at)
        SELECT request_id,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
        FROM studio_trial_request_intents WHERE request_id=? AND applicant_id=? AND intent_key=?`)
        .bind(pinned.observedAt,l.durationDays,l.storageBytes,l.photoLimit,l.seatLimit,l.projectLimit,
          r.enabled.revision,r.enabled.recordedAt,r.durationDays.revision,r.durationDays.recordedAt,
          r.storageBytes.revision,r.storageBytes.recordedAt,r.photoLimit.revision,r.photoLimit.recordedAt,
          r.seatLimit.revision,r.seatLimit.recordedAt,r.projectLimit.revision,r.projectLimit.recordedAt,
          id,applicantId,intentKey));
    }
    writes.push(db.prepare(pinned
      ? `SELECT i.request_id,i.studio_name,i.limits_configured,i.submitted_at,s.observed_at AS policy_observed_at
           FROM studio_trial_request_intents i LEFT JOIN studio_trial_policy_snapshots s ON s.request_id=i.request_id
           WHERE i.applicant_id=? AND i.intent_key=?`
      : `SELECT request_id,studio_name,limits_configured,submitted_at
           FROM studio_trial_request_intents WHERE applicant_id=? AND intent_key=?`).bind(applicantId,intentKey));
    const results=await db.batch(writes);
    const [requestWrite,intentWrite]=results, receiptRead=results.at(-1);
    const snapshotWrite=pinned?results[2]:null;
    if (pinned && (!snapshotWrite.success || snapshotWrite.meta?.changes!==requestWrite.meta?.changes))
      throw Error('trial_policy_receipt_unavailable');
    if (!requestWrite.success || !intentWrite.success || !receiptRead.success ||
        ![0,1].includes(requestWrite.meta?.changes) || requestWrite.meta.changes !== intentWrite.meta?.changes ||
        receiptRead.results.length !== 1) throw Error('trial_intent_receipt_unavailable');
    const receipt = receiptRead.results[0];
    if (receipt.studio_name !== cleanName) return { ok: false, status: 409, error: 'trial_intent_conflict' };
    const replayed = requestWrite.meta.changes === 0;
    // No backfill: an old intent without its original snapshot cannot claim one.
    if (pinned && (!validTimestamp(receipt.policy_observed_at) || receipt.policy_observed_at < receipt.submitted_at))
      return {ok:false,status:409,error:'trial_policy_receipt_unavailable'};
    return {
      ok: true, status: replayed ? 200 : 201, id: receipt.request_id,
      state: 'pending_review', receiptOnly: true, replayed, submittedAt: receipt.submitted_at,
      autoPromoted: false, limitsConfigured: receipt.limits_configured === 1,
      ...(pinned ? { policySnapshotRecorded:true, policyObservedAt:receipt.policy_observed_at } : {}),
    };
  }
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
    const includePolicy=input.includePolicySnapshot===true;
    // Opt-in immutable proposed-policy read. No policy lookup or query shape
    // change for legacy callers. The caller still establishes trusted scope.
    const row = await db.prepare(includePolicy
      ? `SELECT r.id,r.studio_name,r.state,r.trial_duration_days,r.trial_storage_limit_mb,
           r.trial_seat_limit,r.trial_started_at,r.trial_expires_at,r.auto_promoted,r.created_at,r.reviewed_at,
           s.request_id AS snapshot_request_id,s.observed_at,s.enabled,s.duration_days,s.storage_bytes,s.photo_limit,s.seat_limit,s.project_limit,
           s.enabled_revision,s.enabled_recorded_at,s.duration_revision,s.duration_recorded_at,
           s.storage_revision,s.storage_recorded_at,s.photo_revision,s.photo_recorded_at,
           s.seat_revision,s.seat_recorded_at,s.project_revision,s.project_recorded_at
         FROM studio_trial_requests r LEFT JOIN studio_trial_policy_snapshots s ON s.request_id=r.id
         WHERE r.id=? AND r.applicant_id=?`
      : `SELECT id, studio_name, state, trial_duration_days, trial_storage_limit_mb,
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

    let policyReceipt = {};
    if (includePolicy) {
      // This read only describes a pending or already-recorded rejected
      // request, never a reviewed active trial, usage or production eligibility.
      if (!['pending_review','rejected'].includes(row.state) || hasWindow || row.created_at>now ||
          (row.state==='pending_review' && row.reviewed_at!==null) ||
          (row.state==='rejected' && (!validTimestamp(row.reviewed_at) || row.reviewed_at<row.created_at || row.reviewed_at>now)))
        return unavailable();
      policyReceipt={policyReceiptState:'unavailable',proposedPolicy:null};
      if (row.snapshot_request_id!==null) {
        if (row.snapshot_request_id!==row.id || row.enabled!==1 ||
            !validTimestamp(row.observed_at) || row.observed_at<row.created_at || row.observed_at>now ||
            (row.reviewed_at!==null && row.observed_at>row.reviewed_at)) return unavailable();
        // Reuse the same exact normalization/limit/version contract as write.
        const fields=[
          ['studio.trial_enabled','enabled',true],
          ['studio.trial_duration_days','duration',row.duration_days],
          ['studio.trial_storage_bytes','storage',row.storage_bytes],
          ['studio.trial_photo_limit','photo',row.photo_limit],
          ['studio.trial_seat_limit','seat',row.seat_limit],
          ['studio.trial_project_limit','project',row.project_limit],
        ];
        const policy=normalizeStudioTrialPolicySnapshot({
          observedAt:row.observed_at,
          rows:fields.map(([key,prefix,value])=>({key,value,revision:row[prefix+'_revision'],recordedAt:row[prefix+'_recorded_at']})),
        });
        if (!policy.ok || policy.configurationState!=='configured') return unavailable();
        policyReceipt={policyReceiptState:'recorded_proposed',proposedPolicy:{
          observedAt:policy.snapshot.observedAt,...policy.snapshot.limits,
        }};
      }
    }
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
        ...policyReceipt,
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
