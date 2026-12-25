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
  if (!SAFE_ID_RE.test(requesterId || '') || !SAFE_ID_RE.test(clientRequestId || '')) {
    return { ok: false, status: 400, error: 'invalid_requester_or_key' };
  }
  const routingQueue = ROUTE_BY_CATEGORY[category];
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

  // Idempotent replay check
  const existing = await db.prepare(
    'SELECT * FROM support_intake_requests WHERE requester_id = ? AND client_request_id = ?'
  ).bind(requesterId, clientRequestId).first();
  if (existing) {
    return { ok: true, status: 200, replayed: true, request: dto(existing) };
  }

  const id = crypto.randomUUID();
  const ack = 'SV-SUP-' + id.slice(0, 8).toUpperCase();
  await db.batch([
    db.prepare(
      `INSERT INTO support_intake_requests
       (id, requester_id, client_request_id, category, routing_queue, subject, message,
        related_site_id, related_studio_id, state, acknowledgement_code, authorizes_charge,
        guarantees_deadline, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, 0, 0, ?, ?)`
    ).bind(id, requesterId, clientRequestId, category, routingQueue, cleanSubject, cleanMessage, relatedSiteId, relatedStudioId, ack, now, now),
    db.prepare(
      `INSERT INTO support_intake_events
       (id, request_id, actor_id, action, previous_state, next_state, note, recorded_at)
       VALUES (?, ?, ?, 'submitted', NULL, 'submitted', ?, ?)`
    ).bind(crypto.randomUUID(), id, requesterId, `routed:${routingQueue}`, now),
  ]);
  const created = await db.prepare('SELECT * FROM support_intake_requests WHERE id = ?').bind(id).first();
  return { ok: true, status: 201, replayed: false, request: dto(created) };
}

export async function getOwnSupportRequest(db, { requesterId, requestId }) {
  const row = await db.prepare(
    'SELECT * FROM support_intake_requests WHERE id = ? AND requester_id = ?'
  ).bind(requestId, requesterId).first();
  if (!row) return { ok: false, status: 404, error: 'request_not_found' };
  return { ok: true, status: 200, request: dto(row) };
}

export async function transitionSupportRequest(db, {
  requestId,
  actorId,
  nextState,
  note = null,
}, now = Date.now()) {
  const allowed = {
    submitted: ['acknowledged', 'routed', 'closed'],
    acknowledged: ['routed', 'closed'],
    routed: ['closed'],
    closed: [],
  };
  const row = await db.prepare('SELECT * FROM support_intake_requests WHERE id = ?').bind(requestId).first();
  if (!row) return { ok: false, status: 404, error: 'request_not_found' };
  if (!(allowed[row.state] || []).includes(nextState)) {
    return { ok: false, status: 409, error: 'invalid_state_transition' };
  }
  const closedAt = nextState === 'closed' ? now : null;
  const [upd] = await db.batch([
    db.prepare(
      `UPDATE support_intake_requests
       SET state = ?, resolution_note = COALESCE(?, resolution_note), updated_at = ?, closed_at = COALESCE(?, closed_at)
       WHERE id = ? AND state = ?`
    ).bind(nextState, nextState === 'closed' ? note : null, now, closedAt, row.id, row.state),
    db.prepare(
      `INSERT INTO support_intake_events
       (id, request_id, actor_id, action, previous_state, next_state, note, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), row.id, actorId, nextState, row.state, nextState, note, now),
  ]);
  if (!upd.meta?.changes) return { ok: false, status: 409, error: 'request_state_changed' };
  const updated = await db.prepare('SELECT * FROM support_intake_requests WHERE id = ?').bind(row.id).first();
  return { ok: true, status: 200, request: dto(updated) };
}
