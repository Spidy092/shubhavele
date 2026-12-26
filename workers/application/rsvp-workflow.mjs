// D07 RSVP workflow orchestration companion (RSVP-owned module only).
// Reuses workers/application/rsvp-export-and-ui.mjs without modifying shared index.mjs
// or workers/application/rsvp.mjs. Strictly default-off: existing invitations retain all
// readable ceremony/invitation details with zero attendance form or RSVP disclosure.
// Does NOT implement paid registration (REQ-080), planning tools (REQ-081 deferred), or
// automatic outbound invitations.

import { buildRsvpSummary, buildRsvpCsv } from './rsvp-export-and-ui.mjs';

/**
 * Projects an invitation snapshot alongside optional per-function RSVP state.
 * When RSVP is disabled (or absent for legacy/existing invitations), EVERY public
 * invitation and ceremony detail is preserved verbatim and rsvpEnabled stays false.
 */
export function buildInvitationRsvpView(invitationSnapshot = {}, eventSummaries = []) {
  const safeSnapshot = invitationSnapshot && typeof invitationSnapshot === 'object' ? invitationSnapshot : {};
  const ceremonies = Array.isArray(safeSnapshot.ceremonies) ? safeSnapshot.ceremonies : [];
  const summaryByKey = new Map(
    (Array.isArray(eventSummaries) ? eventSummaries : []).map((e) => [e.eventKey, e]),
  );

  const visibleCeremonies = ceremonies
    .filter((c) => c && c.enabled !== false)
    .map((c) => {
      const ev = summaryByKey.get(c.id);
      const rsvpEnabled = Boolean(ev?.enabled);
      return {
        id: c.id,
        title: c.title ?? '',
        date: c.date ?? null,
        time: c.time ?? null,
        timeZone: c.timeZone ?? null,
        venue: c.venue ?? null,
        rsvpEnabled,
        rsvpState: rsvpEnabled ? (ev.deadlinePassed ? 'closed' : 'open') : 'disabled',
        capacity: rsvpEnabled ? (ev.capacity ?? null) : null,
        remainingCapacity: rsvpEnabled ? (ev.remainingCapacity ?? null) : null,
      };
    });

  return {
    title: safeSnapshot.title ?? '',
    eventDate: safeSnapshot.eventDate ?? null,
    venue: safeSnapshot.venue ?? null,
    rsvpEnabled: visibleCeremonies.some((c) => c.rsvpEnabled),
    defaultOffPreserved: true,
    ceremonies: visibleCeremonies,
    paidRegistrationEnabled: false,
    planningToolsEnabled: false,
    automaticOutboundEnabled: false,
  };
}

/**
 * Classifies an incoming household RSVP submission deterministically for duplicate
 * handling, updates, cancellations, revoked access, and deadline boundaries.
 */
export function classifyRsvpSubmission({
  eventEnabled = false,
  householdActive = false,
  grantActive = false,
  deadlineMs = 0,
  nowMs = Date.now(),
  existingResponse = null,
  incomingRequestId = '',
  incomingDigest = '',
  incomingStatus = 'attending',
} = {}) {
  if (!eventEnabled) return { outcome: 'deny', code: 'rsvp_disabled' };
  if (!householdActive || !grantActive) return { outcome: 'deny', code: 'access_revoked' };
  if (!Number.isSafeInteger(deadlineMs) || !Number.isSafeInteger(nowMs) || nowMs >= deadlineMs) {
    return { outcome: 'deny', code: 'responses_closed' };
  }
  if (!['attending', 'declined', 'cancelled'].includes(incomingStatus)) {
    return { outcome: 'deny', code: 'invalid_status' };
  }
  if (existingResponse && existingResponse.request_id === incomingRequestId) {
    if (existingResponse.request_digest === incomingDigest) {
      return { outcome: 'replay', code: 'duplicate_exact_replay', version: existingResponse.version };
    }
    return { outcome: 'conflict', code: 'idempotency_key_conflict' };
  }
  if (incomingStatus === 'cancelled') {
    return existingResponse
      ? { outcome: 'cancel', code: 'cancellation_recorded' }
      : { outcome: 'deny', code: 'nothing_to_cancel' };
  }
  if (existingResponse) {
    return { outcome: 'update', code: 'response_updated', previousVersion: existingResponse.version };
  }
  return { outcome: 'create', code: 'response_created' };
}

/**
 * Builds an erasure-aware owner RSVP summary + optional safe CSV export.
 * Excludes erased placeholder households (`label === '[erased]' && !active`) from active
 * guest lists/CSV exports so private guest exports never surface erased household stubs,
 * while reporting the exact erasedHouseholdCount separately.
 */
export async function buildOwnerRsvpSummaryWithErasureCheck(db, siteId, generation, {
  now = Date.now(),
  includeCsv = false,
} = {}) {
  const raw = await buildRsvpSummary(db, siteId, generation, now);
  const erasedRes = await db.prepare(
    `SELECT count(*) AS n FROM rsvp_households
     WHERE site_id = ? AND generation = ? AND active = 0 AND token_digest IS NULL AND label = '[erased]'`
  ).bind(siteId, generation).first();
  const erasedHouseholdCount = Number(erasedRes?.n || 0);

  const sanitizedEvents = raw.events.map((ev) => ({
    ...ev,
    rows: ev.rows.filter((r) => !(r.householdActive === false && r.householdLabel === '[erased]')),
  }));
  const sanitized = {
    ...raw,
    activeHouseholdCount: Math.max(0, raw.householdCount - erasedHouseholdCount),
    erasedHouseholdCount,
    events: sanitizedEvents,
  };

  return includeCsv ? { ...sanitized, csv: buildRsvpCsv(sanitized) } : sanitized;
}
