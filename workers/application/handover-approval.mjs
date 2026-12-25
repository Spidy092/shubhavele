// D13: Studio creates, designated customer reviews and approves, Studio delivers.
// Approvals bind strictly to actor, workVersion, contentDigest, and timestamp.
// Revised work invalidates previous approval; support cannot silently override consent.

const SHA256_RE = /^[0-9a-f]{64}$/;

export async function submitDeliverableRevision(db, {
  deliverableId = null,
  studioId,
  projectId,
  designatedCustomerId,
  actorId,
  contentDigest,
  expectedVersion = null,
  expectedDigest = null,
  expectedState = null,
  note = null,
}, now = Date.now()) {
  if (!SHA256_RE.test(contentDigest || '')) {
    return { ok: false, status: 400, error: 'invalid_content_digest' };
  }
  if (!deliverableId) {
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare(
        `INSERT INTO handover_deliverables
         (id, studio_id, project_id, designated_customer_id, current_version, current_digest, state, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, 'draft_in_review', ?, ?)`
      ).bind(id, studioId, projectId, designatedCustomerId, contentDigest, now, now),
      db.prepare(
        `INSERT INTO handover_history
         (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
         VALUES (?, ?, ?, ?, 'studio', 'submitted_revision', 1, ?, ?, ?)`
      ).bind(crypto.randomUUID(), id, studioId, actorId, contentDigest, note, now),
    ]);
    return { ok: true, status: 201, id, version: 1, state: 'draft_in_review', digest: contentDigest };
  }

  const row = await db.prepare('SELECT * FROM handover_deliverables WHERE id = ? AND studio_id = ?')
    .bind(deliverableId, studioId).first();
  if (!row) return { ok: false, status: 404, error: 'deliverable_not_found' };
  if (row.project_id !== projectId || row.designated_customer_id !== designatedCustomerId) {
    return { ok: false, status: 409, error: 'deliverable_scope_conflict' };
  }
  // New connected review callers submit both displayed candidate pins. The existing
  // internal revision call without pins remains compatible; do not expose that
  // legacy form as a route or use it for a displayed Studio response.
  const pinned = expectedVersion !== null || expectedDigest !== null;
  if (pinned && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !SHA256_RE.test(expectedDigest || ''))) {
    return { ok: false, status: 400, error: 'invalid_revision_target' };
  }
  if (pinned && (row.current_version !== expectedVersion || row.current_digest !== expectedDigest)) {
    return { ok: false, status: 409, error: 'stale_work_version' };
  }
  if (expectedState !== null && expectedState !== 'changes_requested') {
    return { ok: false, status: 400, error: 'invalid_revision_target' };
  }
  if (expectedState !== null && row.state !== expectedState) {
    return { ok: false, status: 409, error: 'changes_response_unavailable' };
  }
  const nextVersion = row.current_version + 1;
  // Revision clears active approval so revised work MUST undergo fresh customer review.
  const [upd, recorded] = await db.batch([
    db.prepare(
      `UPDATE handover_deliverables
       SET current_version = ?, current_digest = ?, state = 'draft_in_review',
           approved_version = NULL, approved_digest = NULL, approved_by = NULL, approved_at = NULL,
           delivered_at = NULL, updated_at = ?
       WHERE id = ? AND studio_id = ? AND project_id = ? AND designated_customer_id = ?
         AND current_version = ? AND current_digest = ? AND (? IS NULL OR state = ?)`
    ).bind(nextVersion, contentDigest, now, row.id, studioId, projectId, designatedCustomerId, row.current_version, row.current_digest, expectedState, expectedState),
    db.prepare(
      `INSERT INTO handover_history
       (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
       SELECT ?, id, studio_id, ?, 'studio', 'submitted_revision', current_version, current_digest, ?, ?
       FROM handover_deliverables WHERE id = ? AND changes() = 1`
    ).bind(crypto.randomUUID(), actorId, note, now, row.id),
  ]);
  if (upd.meta?.changes !== 1) return { ok: false, status: 409, error: 'revision_conflict' };
  if (recorded.meta?.changes !== 1) throw new Error('handover_revision_history_missing');
  return { ok: true, status: 200, id: row.id, version: nextVersion, state: 'draft_in_review', digest: contentDigest };
}

// The connected Studio response is stricter than preparing a new independent
// revision: it responds to the exact outstanding client correction. A stale
// response must not turn itself into a new revision after the customer has
// made a different decision. General separately authorized revision remains.
export async function submitStudioReviewResponse(db, input, now = Date.now()) {
  if (!input?.deliverableId || !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 1 || !SHA256_RE.test(input.expectedDigest || '')) {
    return { ok: false, status: 400, error: 'invalid_revision_target' };
  }
  return submitDeliverableRevision(db, { ...input, expectedState: 'changes_requested' }, now);
}

// D13 / REQ-099: a designated customer may return the current in-review
// candidate for corrections. This internal contract assumes a server-resolved
// actor, like the existing approval path; no HTTP route or new role is granted.
export async function requestCustomerChanges(db, {
  deliverableId,
  actorId,
  expectedVersion,
  expectedDigest,
  note = null,
}, now = Date.now()) {
  if (!deliverableId || !actorId || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1
      || !SHA256_RE.test(expectedDigest || '') || (note !== null && (typeof note !== 'string' || !note.trim()))) {
    return { ok: false, status: 400, error: 'invalid_changes_request' };
  }
  const row = await db.prepare('SELECT * FROM handover_deliverables WHERE id = ?').bind(deliverableId).first();
  if (!row) return { ok: false, status: 404, error: 'deliverable_not_found' };
  if (actorId !== row.designated_customer_id) {
    return { ok: false, status: 403, error: 'designated_customer_required' };
  }
  if (row.current_version !== expectedVersion || row.current_digest !== expectedDigest) {
    return { ok: false, status: 409, error: 'stale_work_version' };
  }
  if (row.state === 'changes_requested') {
    return { ok: false, status: 409, error: 'already_changes_requested' };
  }
  // Once approved/delivered, additional work follows the existing revision or
  // support-request path; no policy is inferred to withdraw an existing approval.
  if (row.state !== 'draft_in_review') {
    return { ok: false, status: 409, error: 'changes_request_unavailable' };
  }

  const [updated, recorded] = await db.batch([
    db.prepare(
      `UPDATE handover_deliverables SET state = 'changes_requested', updated_at = ?
       WHERE id = ? AND designated_customer_id = ? AND current_version = ?
         AND current_digest = ? AND state = 'draft_in_review'`
    ).bind(now, deliverableId, actorId, expectedVersion, expectedDigest),
    // Both statements run in the same D1 batch. Only the winning conditional
    // update contributes history, including when two requests compete.
    db.prepare(
      `INSERT INTO handover_history
       (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
       SELECT ?, id, studio_id, ?, 'customer', 'changes_requested', current_version, current_digest, ?, ?
       FROM handover_deliverables WHERE id = ? AND changes() = 1`
    ).bind(crypto.randomUUID(), actorId, note, now, deliverableId),
  ]);
  if (updated.meta?.changes !== 1) return { ok: false, status: 409, error: 'changes_request_conflict' };
  if (recorded.meta?.changes !== 1) throw new Error('handover_changes_history_missing');
  return { ok: true, status: 200, id: deliverableId, state: 'changes_requested',
    version: expectedVersion, digest: expectedDigest, requestedAt: now };
}

export async function recordCustomerApproval(db, {
  deliverableId,
  actorId,
  actorRole = 'customer',
  expectedVersion,
  expectedDigest,
  note = null,
}, now = Date.now()) {
  const row = await db.prepare('SELECT * FROM handover_deliverables WHERE id = ?').bind(deliverableId).first();
  if (!row) return { ok: false, status: 404, error: 'deliverable_not_found' };

  // Support or unauthorized actors CANNOT silently approve or override consent.
  if (actorRole !== 'customer' || actorId !== row.designated_customer_id) {
    await db.prepare(
      `INSERT INTO handover_history
       (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
       VALUES (?, ?, ?, ?, ?, 'override_denied', ?, ?, 'unauthorized_approval_attempt', ?)`
    ).bind(crypto.randomUUID(), row.id, row.studio_id, actorId, actorRole === 'support' ? 'support' : 'studio', row.current_version, row.current_digest, now).run();
    return { ok: false, status: 403, error: 'designated_customer_required' };
  }

  if (row.current_version !== expectedVersion || row.current_digest !== expectedDigest) {
    return { ok: false, status: 409, error: 'stale_work_version' };
  }
  if (row.state === 'approved' && row.approved_version === expectedVersion) {
    return { ok: false, status: 409, error: 'already_approved' };
  }

  const [upd, recorded] = await db.batch([
    db.prepare(
      `UPDATE handover_deliverables
       SET state = 'approved', approved_version = ?, approved_digest = ?, approved_by = ?, approved_at = ?, updated_at = ?
       WHERE id = ? AND designated_customer_id = ? AND current_version = ? AND current_digest = ? AND state IN ('draft_in_review', 'changes_requested')`
    ).bind(expectedVersion, expectedDigest, actorId, now, now, row.id, actorId, expectedVersion, expectedDigest),
    db.prepare(
      `INSERT INTO handover_history
       (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
       SELECT ?, id, studio_id, ?, 'customer', 'approved', current_version, current_digest, ?, ?
       FROM handover_deliverables WHERE id = ? AND changes() = 1`
    ).bind(crypto.randomUUID(), actorId, note, now, row.id),
  ]);
  if (upd.meta?.changes !== 1) return { ok: false, status: 409, error: 'approval_conflict' };
  if (recorded.meta?.changes !== 1) throw new Error('handover_approval_history_missing');
  return { ok: true, status: 200, id: row.id, state: 'approved', approvedVersion: expectedVersion, approvedDigest: expectedDigest, approvedAt: now };
}

export async function deliverApprovedWork(db, {
  deliverableId,
  studioId,
  actorId,
  expectedVersion,
  expectedDigest,
}, now = Date.now()) {
  const row = await db.prepare('SELECT * FROM handover_deliverables WHERE id = ? AND studio_id = ?')
    .bind(deliverableId, studioId).first();
  if (!row) return { ok: false, status: 404, error: 'deliverable_not_found' };
  if (row.state !== 'approved' || row.approved_version !== row.current_version || row.approved_digest !== row.current_digest
      || row.approved_by !== row.designated_customer_id || row.approved_at === null) {
    return { ok: false, status: 409, error: 'fresh_customer_approval_required' };
  }
  if (row.approved_version !== expectedVersion || row.approved_digest !== expectedDigest) {
    return { ok: false, status: 409, error: 'stale_delivery_target' };
  }
  const [upd, recorded] = await db.batch([
    db.prepare(
      `UPDATE handover_deliverables
       SET state = 'delivered', delivered_at = ?, updated_at = ?
       WHERE id = ? AND studio_id = ? AND state = 'approved' AND approved_version = ? AND approved_digest = ?
         AND current_version = approved_version AND current_digest = approved_digest
         AND approved_by = designated_customer_id AND approved_at IS NOT NULL`
    ).bind(now, now, row.id, studioId, expectedVersion, expectedDigest),
    db.prepare(
      `INSERT INTO handover_history
       (id, deliverable_id, studio_id, actor_id, actor_role, action, work_version, content_digest, note, recorded_at)
       SELECT ?, id, studio_id, ?, 'studio', 'delivered', current_version, current_digest, 'handover_complete', ?
       FROM handover_deliverables WHERE id = ? AND changes() = 1`
    ).bind(crypto.randomUUID(), actorId, now, row.id),
  ]);
  if (upd.meta?.changes !== 1) return { ok: false, status: 409, error: 'delivery_conflict' };
  if (recorded.meta?.changes !== 1) throw new Error('handover_delivery_history_missing');
  return { ok: true, status: 200, id: row.id, state: 'delivered', version: expectedVersion, deliveredAt: now };
}
