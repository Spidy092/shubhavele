// D09: Customer support & custom build request intake.
// Distinct from internal assigned Super Admin cases (support-case.mjs).
// Submitting a request NEVER authorizes charges or guarantees deadlines.

const ROUTE_BY_CATEGORY = Object.freeze({
  self_service_help: 'self_service',
  studio_assistance: 'studio_team',
  platform_technical: 'platform_engineering',
  custom_build_inquiry: 'custom_builds',
});

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const isSafeId = (value) => typeof value === 'string' && SAFE_ID_RE.test(value);
const validTimestamp = value => Number.isSafeInteger(value) && value >= 0 && Number.isFinite(new Date(value).getTime());
const validReceiptTimes = row => validTimestamp(row.created_at) && validTimestamp(row.updated_at) &&
  row.updated_at >= row.created_at && (row.state === 'closed'
    ? validTimestamp(row.closed_at) && row.closed_at === row.updated_at
    : row.closed_at === null);
const receiptUnavailable = () => ({ ok: false, status: 503, error: 'support_intake_receipt_unavailable' });

// Internal helpers only: callers must derive actor/requester identity and verify related
// resource scope from trusted server authority before invoking them. Intake is not a grant.

function dto(row) {
  return {
    id: row.id,
    acknowledgementCode: row.acknowledgement_code,
    category: row.category,
    routingQueue: row.routing_queue,
    subject: row.subject,
    state: row.state,
    authorizesCharge: false,
    guaranteesDeadline: false,
    resolutionNote: row.resolution_note ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at ?? null,
    notice: 'Submitting a support or custom build request does not authorize charges or guarantee a deadline.',
  };
}

export async function submitSupportRequest(db, {
  requesterId,
  clientRequestId,
  category,
  subject,
  message,
  relatedSiteId = null,
  relatedStudioId = null,
}, now = Date.now()) {
  if (!isSafeId(requesterId) || !isSafeId(clientRequestId)) {
    return { ok: false, status: 400, error: 'invalid_requester_or_key' };
  }
  if (!validTimestamp(now)) return { ok: false, status: 400, error: 'invalid_request_time' };
  const routingQueue = typeof category === 'string' && Object.hasOwn(ROUTE_BY_CATEGORY, category)
    ? ROUTE_BY_CATEGORY[category] : null;
  if (!routingQueue) {
    return { ok: false, status: 400, error: 'invalid_category' };
  }
  const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
  const cleanMessage = typeof message === 'string' ? message.trim() : '';
  if (cleanSubject.length < 3 || cleanSubject.length > 160) {
    return { ok: false, status: 400, error: 'invalid_subject' };
  }
  if (cleanMessage.length < 10 || cleanMessage.length > 4000) {
    return { ok: false, status: 400, error: 'invalid_message' };
  }

  if ((relatedSiteId !== null && !isSafeId(relatedSiteId)) ||
      (relatedStudioId !== null && !isSafeId(relatedStudioId))) {
    return { ok: false, status: 400, error: 'invalid_related_reference' };
  }

  // The composite request key is the idempotency boundary. Insert, audit the
  // actual winner, and read the canonical receipt in a single D1 transaction.
  // A retry may not reinterpret this key as a different support request.

  const id = crypto.randomUUID();
  const ack = 'SV-SUP-' + id.slice(0, 8).toUpperCase();
  const [inserted, event, selected] = await db.batch([
    db.prepare(
      `INSERT INTO support_intake_requests
       (id, requester_id, client_request_id, category, routing_queue, subject, message,
        related_site_id, related_studio_id, state, acknowledgement_code, authorizes_charge,
        guarantees_deadline, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, 0, 0, ?, ?)
       ON CONFLICT (requester_id, client_request_id) DO NOTHING`
    ).bind(id, requesterId, clientRequestId, category, routingQueue, cleanSubject, cleanMessage, relatedSiteId, relatedStudioId, ack, now, now),
    db.prepare(
      `INSERT INTO support_intake_events
       (id, request_id, actor_id, action, previous_state, next_state, note, recorded_at)
       SELECT ?, id, requester_id, 'submitted', NULL, 'submitted', ?, ?
       FROM support_intake_requests WHERE id = ?`
    ).bind(crypto.randomUUID(), `routed:${routingQueue}`, now, id),
    db.prepare(
      'SELECT * FROM support_intake_requests WHERE requester_id = ? AND client_request_id = ?'
    ).bind(requesterId, clientRequestId),
  ]);
  const saved = selected.results[0];
  if (!saved || !inserted.success || !event.success || !selected.success ||
      inserted.meta?.changes !== event.meta?.changes) {
    throw new Error('support_intake_receipt_unavailable');
  }
  if (saved.category !== category || saved.routing_queue !== routingQueue ||
      saved.subject !== cleanSubject || saved.message !== cleanMessage ||
      saved.related_site_id !== relatedSiteId || saved.related_studio_id !== relatedStudioId) {
    return { ok: false, status: 409, error: 'request_key_conflict' };
  }
  if (!validReceiptTimes(saved)) return receiptUnavailable();
  const replayed = inserted.meta.changes === 0;
  return { ok: true, status: replayed ? 200 : 201, replayed, request: dto(saved) };
}

export async function getOwnSupportRequest(db, { requesterId, requestId }) {
  const row = await db.prepare(
    'SELECT * FROM support_intake_requests WHERE id = ? AND requester_id = ?'
  ).bind(requestId, requesterId).first();
  if (!row) return { ok: false, status: 404, error: 'request_not_found' };
  if (!validReceiptTimes(row)) return receiptUnavailable();
  return { ok: true, status: 200, request: dto(row) };
}

export async function transitionSupportRequest(db, {
  requestId,
  actorId,
  nextState,
  note = null,
}, now = Date.now()) {
  if (!isSafeId(requestId) || !isSafeId(actorId)) {
    return { ok: false, status: 400, error: 'invalid_request_or_actor' };
  }
  if (!validTimestamp(now)) return { ok: false, status: 400, error: 'invalid_request_time' };
  const allowed = {
    submitted: ['acknowledged', 'routed', 'closed'],
    acknowledged: ['routed', 'closed'],
    routed: ['closed'],
    closed: [],
  };
  const row = await db.prepare('SELECT * FROM support_intake_requests WHERE id = ?').bind(requestId).first();
  if (!row) return { ok: false, status: 404, error: 'request_not_found' };
  if (!validReceiptTimes(row)) return receiptUnavailable();
  if (now < row.updated_at) return { ok: false, status: 409, error: 'request_state_changed' };
  if (!(allowed[row.state] || []).includes(nextState)) {
    return { ok: false, status: 409, error: 'invalid_state_transition' };
  }
  const closedAt = nextState === 'closed' ? now : null;
  const eventId = crypto.randomUUID();
  // Reserve the one transition event only while the exact predecessor state
  // still exists. State mutation is gated on that event inside the same batch.
  // A competing transition cannot emit a false audit entry or advance state.
  const [event, upd, selected] = await db.batch([
    db.prepare(
      `INSERT INTO support_intake_events
       (id, request_id, actor_id, action, previous_state, next_state, note, recorded_at)
       SELECT ?, id, ?, ?, state, ?, ?, ?
       FROM support_intake_requests WHERE id = ? AND state = ? AND updated_at <= ?`
    ).bind(eventId, actorId, nextState, nextState, note, now, row.id, row.state, now),
    db.prepare(
      `UPDATE support_intake_requests
       SET state = ?, resolution_note = COALESCE(?, resolution_note), updated_at = ?, closed_at = COALESCE(?, closed_at)
       WHERE id = ? AND state = ?
         AND EXISTS (SELECT 1 FROM support_intake_events WHERE id = ? AND request_id = support_intake_requests.id)`
    ).bind(nextState, nextState === 'closed' ? note : null, now, closedAt, row.id, row.state, eventId),
    db.prepare('SELECT * FROM support_intake_requests WHERE id = ?').bind(row.id),
  ]);
  if (!event.success || !upd.success || !selected.success || event.meta?.changes !== upd.meta?.changes) {
    throw new Error('support_intake_transition_unavailable');
  }
  if (!upd.meta?.changes) return { ok: false, status: 409, error: 'request_state_changed' };
  if (!selected.results[0] || !validReceiptTimes(selected.results[0])) return receiptUnavailable();
  return { ok: true, status: 200, request: dto(selected.results[0]) };
}

