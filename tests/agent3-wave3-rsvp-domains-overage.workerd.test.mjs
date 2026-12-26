// Unique Agent 3 Wave 3 test suite covering:
// - D07 RSVP workflow helper (default-off preservation, response classification, erasure-aware export)
// - D06 + REQ-124 three-domain boundaries (customer, Studio-client, Studio-dashboard)
// - D22 explicit overage approval expiry and append-only cancellation
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {
  buildInvitationRsvpView,
  classifyRsvpSubmission,
  buildOwnerRsvpSummaryWithErasureCheck,
} from '../workers/application/rsvp-workflow.mjs';
import {
  DOMAIN_SCOPES,
  registerDomainScopeBinding,
  resolveDomainScopeRequest,
  detachDomainScopeBinding,
} from '../workers/application/domain-scopes.mjs';
import {
  recordExplicitOverageApproval,
  cancelOverageApproval,
  checkOverageApprovalUsable,
} from '../workers/application/overage-approval.mjs';
import { eraseRsvpHouseholdData } from '../workers/application/rsvp-d10-erasure.mjs';

async function applySql(db, filePath) {
  let buf = '';
  let inTrigger = false;
  for (const line of (await fs.readFile(filePath, 'utf8')).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/^CREATE TRIGGER\b/i.test(trimmed)) inTrigger = true;
    if (trimmed.endsWith(';') && (!inTrigger || /\bEND;$/i.test(trimmed))) {
      await db.prepare(buf).run();
      buf = '';
      inTrigger = false;
    }
  }
  assert.equal(buf, '');
}

async function createDb(t, name) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name, modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', name);
  for (const p of ['0001_auth', '0002_invitations', '0003_payments', '0004_publication']) {
    await applySql(DB, `workers/application/migrations/${p}.sql`);
  }
  await applySql(DB, 'workers/application/optional-migrations/rsvp/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/rsvp-d10-erasure/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/domain-scopes/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/overage-approval/0001.sql');
  return DB;
}

test('Wave 3 D07: default-off invitation preservation, classification, and erasure-safe summary/CSV', async (t) => {
  const snap = {
    title: 'Ananya & Kiran',
    eventDate: '2027-02-14',
    venue: 'Hall A',
    ceremonies: [
      { id: 'muhurtha', enabled: true, title: 'Muhurtha', date: '2027-02-14', time: '09:30', timeZone: 'Asia/Kolkata', venue: 'Mandapa' },
      { id: 'hidden-ev', enabled: false, title: 'Secret', venue: 'Private' },
    ],
  };
  const offView = buildInvitationRsvpView(snap, []);
  assert.equal(offView.rsvpEnabled, false);
  assert.equal(offView.defaultOffPreserved, true);
  assert.equal(offView.paidRegistrationEnabled, false);
  assert.equal(offView.planningToolsEnabled, false);
  assert.equal(offView.automaticOutboundEnabled, false);
  assert.equal(offView.ceremonies.length, 1);
  assert.equal(offView.ceremonies[0].venue, 'Mandapa');
  assert.equal(offView.ceremonies[0].rsvpState, 'disabled');

  const now = 1_766_700_000_000;
  assert.equal(classifyRsvpSubmission({ eventEnabled: false }).code, 'rsvp_disabled');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: false, grantActive: true }).code, 'access_revoked');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: true, grantActive: true, deadlineMs: now, nowMs: now }).code, 'responses_closed');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: true, grantActive: true, deadlineMs: now + 1000, nowMs: now, incomingRequestId: 'q1', incomingDigest: 'd1', incomingStatus: 'attending' }).outcome, 'create');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: true, grantActive: true, deadlineMs: now + 1000, nowMs: now, existingResponse: { request_id: 'q1', request_digest: 'd1', version: 1 }, incomingRequestId: 'q1', incomingDigest: 'd1' }).outcome, 'replay');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: true, grantActive: true, deadlineMs: now + 1000, nowMs: now, existingResponse: { request_id: 'q1', request_digest: 'd1', version: 1 }, incomingRequestId: 'q1', incomingDigest: 'DIFF' }).outcome, 'conflict');
  assert.equal(classifyRsvpSubmission({ eventEnabled: true, householdActive: true, grantActive: true, deadlineMs: now + 1000, nowMs: now, existingResponse: { request_id: 'q1', request_digest: 'd1', version: 1 }, incomingRequestId: 'q2', incomingDigest: 'd2', incomingStatus: 'cancelled' }).outcome, 'cancel');

  const DB = await createDb(t, 'w3-d07');
  const siteId = crypto.randomUUID(), pubId = crypto.randomUUID(), revId = crypto.randomUUID();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind('ow3', 'Owner W3', 'ow3@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('sw3', 'tok-w3', 'ow3', now + 3_600_000, now, now).run();
  await DB.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)')
    .bind(siteId, 'ow3', pubId, 'naadu', '{}', now, now).run();
  await DB.prepare('INSERT INTO revisions VALUES(?,?,1,?,?)').bind(revId, siteId, '{}', now).run();
  await DB.prepare('INSERT INTO rsvp_site_scopes VALUES(?,1,?,?)').bind(siteId, revId, 'ow3').run();
  await DB.prepare('INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json,recorded_ms) VALUES(?,1,?,?,?,?,?,?,?,?,?)')
    .bind(siteId, revId, 'muhurtha', 1, 1, now + 86_400_000, 10, '{}', '[]', now).run();
  await DB.prepare('INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)')
    .bind(siteId, revId, 'hh-keep', 'Kept Family', '1'.repeat(64), now + 86_400_000).run();
  await DB.prepare('INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)')
    .bind(siteId, revId, 'hh-erase', 'Erased Family', '2'.repeat(64), now + 86_400_000).run();
  await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
    .bind(siteId, 'hh-keep', 'muhurtha', JSON.stringify([{ id: 'g1', name: 'Kept Guest' }]), now).run();
  await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
    .bind(siteId, 'hh-erase', 'muhurtha', JSON.stringify([{ id: 'g2', name: 'Erased Guest' }]), now).run();

  const er = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-erase', actorId: 'ow3', sessionId: 'sw3', reason: 'consent_withdrawal', idempotencyKey: 'w3-er-1',
  }, now);
  assert.equal(er.ok, true);

  const summary = await buildOwnerRsvpSummaryWithErasureCheck(DB, siteId, 1, { now, includeCsv: true });
  assert.equal(summary.activeHouseholdCount, 1);
  assert.equal(summary.erasedHouseholdCount, 1);
  assert.ok(summary.csv.includes('Kept Family'));
  assert.ok(!summary.csv.includes('[erased]'));
  assert.ok(!summary.csv.includes('Erased Family'));
});

test('Wave 3 D06 + REQ-124: three distinct domain scopes, isolation, fallback, revocation, and append-only audit', async (t) => {
  const DB = await createDb(t, 'w3-dom');
  const now = 1_766_700_000_000;
  assert.deepEqual(DOMAIN_SCOPES, ['customer_invitation_domain', 'studio_client_invitation_domain', 'studio_dashboard_domain']);

  // Disabled & missing offer fail closed
  assert.equal((await registerDomainScopeBinding(DB, { featureEnabled: false, hostname: 'a.example.com', scopeKind: 'customer_invitation_domain', tenantId: 't1', targetId: 's1', offerCode: 'off1', actorId: 'u1' }, now)).status, 403);
  assert.equal((await registerDomainScopeBinding(DB, { featureEnabled: true, hostname: 'a.example.com', scopeKind: 'customer_invitation_domain', tenantId: 't1', targetId: 's1', offerCode: '', actorId: 'u1' }, now)).status, 400);

  const c1 = await registerDomainScopeBinding(DB, { featureEnabled: true, hostname: 'my.couple-site.com', scopeKind: 'customer_invitation_domain', tenantId: 'cust-1', targetId: 'pub-1', offerCode: 'd06-opt', actorId: 'cust-1' }, now);
  const s1 = await registerDomainScopeBinding(DB, { featureEnabled: true, hostname: 'event.studio-alpha.com', scopeKind: 'studio_client_invitation_domain', tenantId: 'studio-a', targetId: 'pub-2', offerCode: 'req124-client', actorId: 'owner-a' }, now);
  const d1 = await registerDomainScopeBinding(DB, { featureEnabled: true, hostname: 'desk.studio-alpha.com', scopeKind: 'studio_dashboard_domain', tenantId: 'studio-a', targetId: 'studio-a', offerCode: 'req124-desk', actorId: 'owner-a' }, now);
  assert.equal(c1.status, 201);
  assert.equal(s1.status, 201);
  assert.equal(d1.status, 201);

  // Cross-scope/cross-tenant hostname hijacking denied
  const hijack = await registerDomainScopeBinding(DB, { featureEnabled: true, hostname: 'event.studio-alpha.com', scopeKind: 'customer_invitation_domain', tenantId: 'cust-evil', targetId: 'pub-x', offerCode: 'd06-opt', actorId: 'cust-evil' }, now);
  assert.equal(hijack.status, 409);

  // Activate all three (simulated verified provider step)
  await DB.prepare("UPDATE domain_scope_bindings SET state='active' WHERE id IN (?,?,?)").bind(c1.binding.id, s1.binding.id, d1.binding.id).run();

  // Route separation + legal identity + cross-domain session lock
  const rCust = await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'my.couple-site.com', pathname: '/' });
  assert.equal(rCust.mode, 'customer_invitation_domain');
  assert.equal(rCust.platformLegalIdentityPreserved, true);
  assert.equal(rCust.crossDomainSessionAllowed, false);
  assert.equal((await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'my.couple-site.com', pathname: '/desk/' })).mode, 'deny');

  const rStudioDash = await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'desk.studio-alpha.com', pathname: '/desk/' });
  assert.equal(rStudioDash.mode, 'studio_dashboard_domain');
  assert.equal(rStudioDash.fallbackUrl, 'https://shubhavele.life/desk/');
  assert.equal((await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'desk.studio-alpha.com', pathname: '/admin/' })).mode, 'deny');
  assert.equal((await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'desk.studio-alpha.com', pathname: '/i/pub-2/' })).mode, 'deny');

  // Entitlement revocation denies branded domain while preserving fallback URL
  const rev = await detachDomainScopeBinding(DB, { bindingId: s1.binding.id, tenantId: 'studio-a', actorId: 'ops-1', revokeEntitlement: true }, now + 10);
  assert.equal(rev.ok, true);
  assert.equal(rev.fallbackUrl, 'https://shubhavele.life/i/pub-2/');
  assert.equal((await resolveDomainScopeRequest(DB, { featureEnabled: true, hostHeader: 'event.studio-alpha.com', pathname: '/' })).mode, 'deny');

  // Wrong tenant cannot detach another tenant's binding
  assert.equal((await detachDomainScopeBinding(DB, { bindingId: d1.binding.id, tenantId: 'studio-b', actorId: 'evil' }, now + 20)).status, 404);
  await assert.rejects(() => DB.prepare('DELETE FROM domain_scope_events').run(), /append-only/);
});

test('Wave 3 D22: overage approval expiry, cross-account cancel denial, append-only cancellation, and replay', async (t) => {
  const DB = await createDb(t, 'w3-d22');
  const now = 1_766_700_000_000;

  // Reject invalid expiry <= now
  assert.equal((await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-bad-exp', accountId: 'acc-1', payerId: 'pay-1', scopeRef: 's1', planCode: 'pro',
    amountMinor: 2500, explicitlyApproved: true, approvalRef: 'ap-0', expiresAt: now,
  }, now)).status, 400);

  const apr = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-exp-1', accountId: 'acc-1', payerId: 'pay-1', scopeRef: 's1', planCode: 'pro',
    amountMinor: 2500, explicitlyApproved: true, approvalRef: 'ap-1', expiresAt: now + 60_000,
  }, now);
  assert.equal(apr.status, 201);
  assert.equal(apr.autoChargeEnabled, false);

  // Usable before expiry, rejected at expiry
  assert.equal((await checkOverageApprovalUsable(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', scopeRef: 's1', amountMinor: 2500 }, now + 1000)).usable, true);
  assert.equal((await checkOverageApprovalUsable(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', scopeRef: 's1', amountMinor: 2500 }, now + 60_000)).reason, 'approval_expired');

  // Cross-account cancel denied
  assert.equal((await cancelOverageApproval(DB, { approvalId: apr.id, accountId: 'acc-other', payerId: 'pay-1', idempotencyKey: 'c-bad' }, now + 2000)).status, 403);

  // Owner cancel succeeds, exact replay ok, conflicting replay 409, usability immediately revoked
  const cancel = await cancelOverageApproval(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', reason: 'changed_mind', idempotencyKey: 'c-1' }, now + 2000);
  assert.equal(cancel.status, 201);
  assert.equal((await cancelOverageApproval(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', reason: 'changed_mind', idempotencyKey: 'c-1' }, now + 2001)).replayed, true);
  assert.equal((await cancelOverageApproval(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', reason: 'other', idempotencyKey: 'c-1' }, now + 2001)).status, 409);
  assert.equal((await checkOverageApprovalUsable(DB, { approvalId: apr.id, accountId: 'acc-1', payerId: 'pay-1', scopeRef: 's1', amountMinor: 2500 }, now + 3000)).reason, 'approval_cancelled');

  // Both approval & cancellation ledgers are append-only
  await assert.rejects(() => DB.prepare('DELETE FROM overage_charge_approvals').run(), /append-only/);
  await assert.rejects(() => DB.prepare('DELETE FROM overage_approval_cancellations').run(), /append-only/);
  await assert.rejects(() => DB.prepare("UPDATE overage_approval_cancellations SET reason='x'").run(), /append-only/);
});
