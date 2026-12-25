// Unique Agent 3 final verification suite for PR #109 concurrency, statement-time
// revocation, count accuracy, conflicting restore tombstones, D06 paid-entitlement
// check, and D22 safe-integer/duplicate usage boundaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { eraseRsvpHouseholdData, reconcileRsvpRestoreAgainstTombstones } from '../workers/application/rsvp-d10-erasure.mjs';
import { resolveActiveCustomHostname } from '../workers/application/custom-domain-resolver.mjs';
import { evaluateStorageQuota, recordExplicitOverageApproval } from '../workers/application/overage-approval.mjs';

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
  await applySql(DB, 'workers/application/optional-migrations/custom-domains/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/rsvp-d10-erasure/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/overage-approval/0001.sql');
  return DB;
}

async function seedFixture(DB, now) {
  const siteId = crypto.randomUUID();
  const publicId = crypto.randomUUID();
  const revId = crypto.randomUUID();
  const orderId = crypto.randomUUID();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind('owner-fv', 'Owner FV', 'owner-fv@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('sess-fv', 'tok-fv', 'owner-fv', now + 3_600_000, now, now).run();
  await DB.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)')
    .bind(siteId, 'owner-fv', publicId, 'naadu', '{}', now, now).run();
  await DB.prepare('INSERT INTO revisions VALUES(?,?,1,?,?)')
    .bind(revId, siteId, '{}', now).run();
  await DB.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)")
    .bind(orderId, siteId, revId, crypto.randomUUID(), now - 1000, now + 3_600_000).run();
  await DB.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES(?,?,?)')
    .bind(siteId, orderId, now).run();
  await DB.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,'live',?,?)")
    .bind(siteId, publicId, revId, now + 3_600_000, now).run();
  await DB.prepare('INSERT INTO rsvp_site_scopes VALUES(?,1,?,?)').bind(siteId, revId, 'owner-fv').run();
  await DB.prepare('INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json,recorded_ms) VALUES(?,1,?,?,?,?,?,?,?,?,?)')
    .bind(siteId, revId, 'ceremony', 1, 1, now + 86_400_000, 10, '{}', '[]', now).run();
  return { siteId, publicId, revId, orderId };
}

test('PR #109 final verification: concurrent write count accuracy, mid-flight session revoke, concurrent idempotent race', async (t) => {
  const DB = await createDb(t, 'fv-conc');
  const now = 1_766_600_000_000;
  const { siteId, revId } = await seedFixture(DB, now);

  const seedHh = async (hhId, tok, reqId) => {
    await DB.prepare('INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)')
      .bind(siteId, revId, hhId, `Label ${hhId}`, tok, now + 86_400_000).run();
    await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
      .bind(siteId, hhId, 'ceremony', JSON.stringify([{ id: 'g1', name: 'Guest' }]), now).run();
    await DB.prepare('INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,1,1,1,?,?,?,?,?,?,1,?)')
      .bind(siteId, hhId, 'ceremony', reqId, 'e'.repeat(64), 'attending', JSON.stringify(['Guest']), '[]', '{}', now).run();
  };

  // 1. Concurrent response inserted RIGHT BEFORE db.batch() must match stored tombstone & replay counts identically
  await seedHh('hh-race-cnt', '1'.repeat(64), 'rc-1');
  let injected = false;
  const raceCountDb = {
    prepare: DB.prepare.bind(DB),
    async batch(stmts) {
      if (!injected) {
        injected = true;
        await DB.prepare('INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,2,1,1,?,?,?,?,?,?,1,?)')
          .bind(siteId, 'hh-race-cnt', 'ceremony', 'rc-2', 'f'.repeat(64), 'attending', JSON.stringify(['Guest']), '[]', '{}', now + 1).run();
      }
      return DB.batch(stmts);
    },
  };
  const first = await eraseRsvpHouseholdData(raceCountDb, {
    siteId, generation: 1, householdId: 'hh-race-cnt', actorId: 'owner-fv', sessionId: 'sess-fv', reason: 'consent_withdrawal', idempotencyKey: 'fv-cnt-1',
  }, now);
  assert.equal(first.ok, true);
  assert.equal(first.deletedResponses, 2, 'must reflect concurrent 2nd response inside atomic batch');
  const stored = await DB.prepare('SELECT deleted_responses, deleted_grants, revoked_households FROM rsvp_erasure_tombstones WHERE id = ?').bind(first.tombstoneId).first();
  assert.equal(stored.deleted_responses, 2);
  const replay = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-race-cnt', actorId: 'owner-fv', sessionId: 'sess-fv', reason: 'consent_withdrawal', idempotencyKey: 'fv-cnt-1',
  }, now + 5);
  assert.equal(replay.replayed, true);
  assert.equal(replay.deletedResponses, first.deletedResponses);

  // 2. Concurrent identical idempotent erasure calls produce ONE tombstone & identical receipts
  await seedHh('hh-par', '2'.repeat(64), 'rp-1');
  const [p1, p2] = await Promise.all([
    eraseRsvpHouseholdData(DB, { siteId, generation: 1, householdId: 'hh-par', actorId: 'owner-fv', sessionId: 'sess-fv', reason: 'owner_request', idempotencyKey: 'fv-par-1' }, now),
    eraseRsvpHouseholdData(DB, { siteId, generation: 1, householdId: 'hh-par', actorId: 'owner-fv', sessionId: 'sess-fv', reason: 'owner_request', idempotencyKey: 'fv-par-1' }, now),
  ]);
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  assert.equal(p1.tombstoneId, p2.tombstoneId);
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM rsvp_erasure_tombstones WHERE idempotency_key=?').bind('fv-par-1').first()).n, 1);

  // 3. Statement-time owner session revocation mid-flight aborts ALL mutations with 403
  await seedHh('hh-mid-rev', '3'.repeat(64), 'rm-1');
  let revoked = false;
  const midRevokeDb = {
    prepare: DB.prepare.bind(DB),
    async batch(stmts) {
      if (!revoked) {
        revoked = true;
        await DB.prepare('DELETE FROM session WHERE id = ?').bind('sess-fv').run();
      }
      return DB.batch(stmts);
    },
  };
  const deniedMid = await eraseRsvpHouseholdData(midRevokeDb, {
    siteId, generation: 1, householdId: 'hh-mid-rev', actorId: 'owner-fv', sessionId: 'sess-fv', reason: 'consent_withdrawal', idempotencyKey: 'fv-mid-1',
  }, now);
  assert.equal(deniedMid.status, 403);
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM rsvp_erasure_tombstones WHERE idempotency_key=?').bind('fv-mid-1').first()).n, 0);
  assert.equal((await DB.prepare('SELECT count(*) AS n FROM rsvp_responses WHERE household_id=?').bind('hh-mid-rev').first()).n, 1);
  assert.equal((await DB.prepare('SELECT active FROM rsvp_households WHERE household_id=?').bind('hh-mid-rev').first()).active, 1);

  // 4. Restore reconciliation rejects conflicting existing tombstone (same id/key with altered target/reason)
  const conflictByReason = { ...(await DB.prepare('SELECT * FROM rsvp_erasure_tombstones WHERE id = ?').bind(first.tombstoneId).first()), reason: 'privacy_erasure' };
  const conflictRes = await reconcileRsvpRestoreAgainstTombstones(DB, [conflictByReason], { now });
  assert.equal(conflictRes.ok, false);
  assert.equal(conflictRes.errors[0].error, 'conflicting_tombstone_record');
});

test('PR #109 final verification: D06 paid-order entitlement fence, IPv6/edge-dot rejection, D22 safe-integer guard', async (t) => {
  const DB = await createDb(t, 'fv-d06-d22');
  const now = 1_766_600_000_000;
  const { siteId, publicId, orderId } = await seedFixture(DB, now);
  await DB.prepare(
    `INSERT INTO custom_domain_bindings
     (id,site_id,public_id,owner_id,hostname,state,plan_code,entitlement_order_id,txt_record_name,txt_challenge_digest,verification_method,version,created_at,updated_at)
     VALUES('b-fv',?,?,?,'invite.couple-fv.com','active','pro',?,'_shubhavele-verify.invite.couple-fv.com',?,'dns_txt',1,?,?)`
  ).bind(siteId, publicId, 'owner-fv', orderId, 'c'.repeat(64), now, now).run();

  const envOn = { DB, CUSTOM_DOMAINS_ENABLED: 'true' };
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: '[::1]', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: '.invite.couple-fv.com', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'invite.couple-fv.com', now })).mode, 'custom');

  // Marking payment order expired/non-paid immediately denies custom-hostname resolution
  await DB.prepare("UPDATE payment_orders SET state='expired' WHERE id=?").bind(orderId).run();
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'invite.couple-fv.com', now })).mode, 'deny');

  // Restore paid order but mismatch entitlement_order_id => denied
  await DB.prepare("UPDATE payment_orders SET state='paid' WHERE id=?").bind(orderId).run();
  await DB.prepare("UPDATE custom_domain_bindings SET entitlement_order_id='other-order' WHERE id='b-fv'").run();
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'invite.couple-fv.com', now })).mode, 'deny');

  // D22 safe-integer & negative/NaN guards
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 500, usedMb: 100, additionalMb: -5 }).allowed, false);
  const unsafeAmt = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-unsafe', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro',
    amountMinor: Number.MAX_SAFE_INTEGER + 10, explicitlyApproved: true, approvalRef: 'apr-x',
  }, now);
  assert.equal(unsafeAmt.status, 400);
});
