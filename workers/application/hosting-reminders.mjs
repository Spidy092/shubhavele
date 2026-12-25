// Optional D05 / REQ-057 local reminder planning. Not mounted on a Worker route,
// cron or provider. No caller-input recipient or send API exists.
import { planHostingReminders } from './hosting-lifecycle.mjs';

const termEligibility =
  't.observed_at<=? AND t.granted_at<=? AND t.paid_at<=? AND t.capture_verified_at<=?';
const exactScope =
  't.invitation_id=? AND t.public_id=? AND t.owner_id=? AND t.generation=? AND t.order_id=? AND t.expires_at=?';
const clockArgs = nowMs => [nowMs, nowMs, nowMs, nowMs];
const scopeArgs = t => [
  t.invitation_id, t.public_id, t.owner_id, t.generation, t.order_id, t.expires_at,
];

function settings({ invitationId, nowMs, reminderOffsetsDays, boundaryNotices = [] }) {
  if (typeof invitationId !== 'string' || !invitationId.trim() || invitationId.length > 128) {
    throw new RangeError('Invalid invitationId');
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw new RangeError('Invalid nowMs');
  if (!Array.isArray(reminderOffsetsDays) || reminderOffsetsDays.length > 366 ||
      reminderOffsetsDays.some(d => !Number.isSafeInteger(d) || d < 0 || d > 365)) {
    throw new RangeError('An explicit reminder schedule is required');
  }
  if (!Array.isArray(boundaryNotices) || boundaryNotices.length > 2 ||
      boundaryNotices.some(k => !['grace-entered', 'grace-expired'].includes(k))) {
    throw new RangeError('Invalid boundaryNotices');
  }
  return { invitationId, nowMs, reminderOffsetsDays: [...new Set(reminderOffsetsDays)],
    boundaryNotices: new Set(boundaryNotices) };
}

async function currentTerm(db, config) {
  return db.prepare(`SELECT * FROM hosting_reminder_current_terms t
    WHERE t.invitation_id=? AND ${termEligibility}`)
    .bind(config.invitationId, ...clockArgs(config.nowMs)).first();
}

function dueKinds(term, config) {
  return planHostingReminders({
    invitationId: term.invitation_id, expiresAtMs: term.expires_at,
    nowMs: config.nowMs, reminderOffsetsDays: config.reminderOffsetsDays,
  }).map(intent => intent.kind)
    .filter(kind => kind.startsWith('pre-expiry-') || config.boundaryNotices.has(kind));
}

/**
 * Private, single-site scheduler contract. Explicit opt-in plus caller-supplied
 * policy is required, even for grace boundary notices. A D1 unique key makes
 * concurrent/retried ticks idempotent. The INSERT rechecks fresh authoritative
 * scope so a transfer, renewal, newer publication job or withdrawal between
 * the read and write cannot enqueue a stale term.
 */
export async function queueHostingReminderIntents(env, input = {}) {
  if (input.enabled !== true) return { enabled: false, planned: 0, inserted: 0 };
  const config = settings(input);
  const db = env.DB;
  const term = await currentTerm(db, config);
  const kinds = term ? dueKinds(term, config) : [];
  if (!kinds.length) return { enabled: true, planned: 0, inserted: 0 };
  const result = await db.prepare(`
    INSERT INTO hosting_reminder_intents
      (invitation_id,order_id,expires_at,kind,owner_id_at_plan,generation_at_plan,planned_at)
    SELECT t.invitation_id,t.order_id,t.expires_at,k.value,t.owner_id,t.generation,?
    FROM hosting_reminder_current_terms t CROSS JOIN json_each(?) k
    WHERE ${exactScope} AND ${termEligibility}
      ON CONFLICT(invitation_id,order_id,expires_at,kind) DO NOTHING`)
    .bind(config.nowMs, JSON.stringify(kinds), ...scopeArgs(term), ...clockArgs(config.nowMs)).run();
  return { enabled: true, planned: kinds.length, inserted: result.meta.changes };
}

/**
 * Internal evidence / future integration seam, NOT a delivery receipt or an
 * authorization API. Returns still-due intents for the same site, owner,
 * order, term and explicitly configured notice kind only. Existing same-term
 * notices survive ordinary exact-cutoff republication; rows with a different
 * current owner or unproved renewal cutoff are hidden. A round-trip transfer
 * may restore owner equality, so this is not a custody-history fence.
 * Caller must still establish trusted immutable payer/recipient authority and custody,
 * fresh host availability, consent/retention and delivery policy before send.
 */
export async function readCurrentHostingReminderIntents(env, input = {}) {
  if (input.enabled !== true) return [];
  const config = settings(input);
  const db = env.DB;
  const term = await currentTerm(db, config);
  const kinds = term ? dueKinds(term, config) : [];
  if (!kinds.length) return [];
  const { results } = await db.prepare(`
    SELECT q.invitation_id AS invitationId,q.order_id AS orderId,
      q.expires_at AS expiresAtMs,q.kind,q.owner_id_at_plan AS ownerIdAtPlan,
      q.generation_at_plan AS generationAtPlan,q.planned_at AS plannedAtMs
    FROM hosting_reminder_current_terms t
    JOIN hosting_reminder_intents q ON q.invitation_id=t.invitation_id AND q.order_id=t.order_id
      AND q.expires_at=t.expires_at AND q.owner_id_at_plan=t.owner_id
    WHERE ${exactScope}
      AND ${termEligibility}
      AND q.planned_at<=? AND q.kind IN (SELECT value FROM json_each(?)) ORDER BY q.kind`)
    .bind(...scopeArgs(term), ...clockArgs(config.nowMs), config.nowMs, JSON.stringify(kinds)).all();
  return results;
}
