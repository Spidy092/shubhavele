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

async function setupDb(t, name) {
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

async function seedSite(DB, { now, ownerId, otherId, sessId, expiredSessId }) {
  const siteId = crypto.randomUUID();
  const publicId = crypto.randomUUID();
  const revId = crypto.randomUUID();
  const orderId = crypto.randomUUID();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(ownerId, 'Owner', `${ownerId}@example.invalid`, now, now).run();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(otherId, 'Other', `${otherId}@example.invalid`, now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind(sessId, `tok-${sessId}`, ownerId, now + 3_600_000, now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind(expiredSessId, `tok-${expiredSessId}`, ownerId, now - 10_000, now - 20_000, now - 20_000).run();
  await DB.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)')
    .bind(siteId, ownerId, publicId, 'naadu', '{}', now, now).run();
  await DB.prepare('INSERT INTO revisions VALUES(?,?,1,?,?)')
    .bind(revId, siteId, '{}', now).run();
  await DB.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)")
    .bind(orderId, siteId, revId, crypto.randomUUID(), now - 1000, now + 3_600_000).run();
  await DB.prepare('INSERT INTO entitlements(invitation_id,order_id,granted_at) VALUES(?,?,?)')
    .bind(siteId, orderId, now).run();
  await DB.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,'live',?,?)")
    .bind(siteId, publicId, revId, now + 3_600_000, now).run();
  await DB.prepare('INSERT INTO rsvp_site_scopes VALUES(?,1,?,?)').bind(siteId, revId, ownerId).run();
  await DB.prepare('INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json,recorded_ms) VALUES(?,1,?,?,?,?,?,?,?,?,?)')
    .bind(siteId, revId, 'ceremony', 1, 1, now + 86_400_000, 10, '{}', '[]', now).run();
  return { siteId, publicId, revId, orderId };
}

async function seedHousehold(DB, { siteId, revId, householdId, version, tokenDigest, label, now, reqId }) {
  await DB.prepare('INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,?,?,?,1,?)')
    .bind(siteId, revId, householdId, version, label, tokenDigest, now + 86_400_000).run();
  await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
    .bind(siteId, householdId, 'ceremony', JSON.stringify([{ id: 'g1', name: 'Secret Guest' }]), now).run();
  await DB.prepare('INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,1,1,1,?,?,?,?,?,?,1,?)')
    .bind(siteId, householdId, 'ceremony', reqId, 'e'.repeat(64), 'attending', JSON.stringify(['Secret Guest']), '[]', '{}', now).run();
}

test('PR #103 finding 1-3: auth BEFORE receipt, caller role ignored, server-injected privacy operator, strict replay binding', async (t) => {
  const DB = await setupDb(t, 'b5-auth');
  const now = 1_766_600_000_000;
  const { siteId, revId } = await seedSite(DB, { now, ownerId: 'owner-1', otherId: 'other-1', sessId: 'sess-1', expiredSessId: 'sess-exp' });
  await seedHousehold(DB, { siteId, revId, householdId: 'hh-1', version: 1, tokenDigest: '1'.repeat(64), label: 'Family One', now, reqId: 'r-1' });
  await seedHousehold(DB, { siteId, revId, householdId: 'hh-2', version: 1, tokenDigest: '2'.repeat(64), label: 'Family Two', now, reqId: 'r-2' });

  // Caller-supplied actorRole='privacy_operator' WITHOUT server-injected verifier MUST be denied
  const spoofed = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'spoof-op', actorRole: 'privacy_operator', idempotencyKey: 'er-spoof',
  }, now);
  assert.equal(spoofed.ok, false);
  assert.equal(spoofed.status, 403);

  // Valid owner erasure succeeds
  const erased = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'owner-1', sessionId: 'sess-1', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1',
  }, now);
  assert.equal(erased.ok, true);
  assert.equal(erased.deletedResponses, 1);
  assert.equal(erased.revokedHouseholds, 1);

  // Unauthorized/cross-account/expired callers replaying EXISTING idempotencyKey MUST get 403 (NO receipt leaked)
  const crossReplay = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'other-1', sessionId: 'sess-1', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1',
  }, now + 10);
  assert.equal(crossReplay.status, 403);
  assert.equal(crossReplay.tombstoneId, undefined);

  const expiredReplay = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'owner-1', sessionId: 'sess-exp', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1',
  }, now + 10);
  assert.equal(expiredReplay.status, 403);

  // Exact replay by authorized owner succeeds with replayed:true
  const okReplay = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'owner-1', sessionId: 'sess-1', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1',
  }, now + 10);
  assert.equal(okReplay.ok, true);
  assert.equal(okReplay.replayed, true);
  assert.equal(okReplay.tombstoneId, erased.tombstoneId);

  // Replay with SAME key but different household OR different reason => 409 conflict
  const wrongTarget = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-2', actorId: 'owner-1', sessionId: 'sess-1', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1',
  }, now + 10);
  assert.equal(wrongTarget.status, 409);
  assert.equal(wrongTarget.error, 'idempotency_key_conflict');

  const wrongReason = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-1', actorId: 'owner-1', sessionId: 'sess-1', reason: 'owner_request', idempotencyKey: 'er-bound-1',
  }, now + 10);
  assert.equal(wrongReason.status, 409);

  // Server-injected privacy operator verifier: wrong scope denied, exact scope allowed
  const badOp = await eraseRsvpHouseholdData(
    DB,
    { siteId, generation: 1, householdId: 'hh-2', actorId: 'op-99', reason: 'privacy_erasure', idempotencyKey: 'er-op-deny' },
    now,
    { authorizePrivacyOperator: async () => ({ authorized: true, actorId: 'op-99', scope: 'rsvp.erase', siteId, generation: 1, householdId: 'hh-OTHER', expiresMs: now + 60_000 }) },
  );
  assert.equal(badOp.status, 403);

  const expiredOp = await eraseRsvpHouseholdData(
    DB,
    { siteId, generation: 1, householdId: 'hh-2', actorId: 'op-99', reason: 'privacy_erasure', idempotencyKey: 'er-op-exp' },
    now,
    { authorizePrivacyOperator: async () => ({ authorized: true, actorId: 'op-99', scope: 'rsvp.erase', siteId, generation: 1, householdId: 'hh-2', expiresMs: now - 1 }) },
  );
  assert.equal(expiredOp.status, 403);

  const actorConflict = await eraseRsvpHouseholdData(
    DB,
    { siteId, generation: 1, householdId: 'hh-1', actorId: 'op-99', reason: 'consent_withdrawal', idempotencyKey: 'er-bound-1' },
    now,
    { authorizePrivacyOperator: async () => ({ authorized: true, actorId: 'op-99', scope: 'rsvp.erase', siteId, generation: 1, householdId: 'hh-1', expiresMs: now + 60_000 }) },
  );
  assert.equal(actorConflict.status, 409);

  const validOp = await eraseRsvpHouseholdData(
    DB,
    { siteId, generation: 1, householdId: 'hh-2', actorId: 'op-99', reason: 'privacy_erasure', idempotencyKey: 'er-op-ok' },
    now,
    { authorizePrivacyOperator: async () => ({ authorized: true, actorId: 'op-99', scope: 'rsvp.erase', siteId, generation: 1, householdId: 'hh-2', expiresMs: now + 60_000 }) },
  );
  assert.equal(validOp.ok, true);
  assert.equal(validOp.revokedHouseholds, 1);
});

test('PR #103 finding 4-8: max version 50 revocation, atomic trigger rollback, PII-free tombstone, restore fence', async (t) => {
  const DB = await setupDb(t, 'b5-v50');
  const now = 1_766_600_000_000;
  const { siteId, revId } = await seedSite(DB, { now, ownerId: 'owner-v50', otherId: 'other-v50', sessId: 'sess-v50', expiredSessId: 'sess-v50-exp' });
  const digest = 'a'.repeat(64);
  await seedHousehold(DB, { siteId, revId, householdId: 'hh-max', version: 50, tokenDigest: digest, label: 'Max Version Private Name', now, reqId: 'r-max' });

  // Direct unauthorized DELETE still blocked
  await assert.rejects(() => DB.prepare('DELETE FROM rsvp_responses').run(), /RSVP response immutable/);
  await assert.rejects(() => DB.prepare('DELETE FROM rsvp_grant_versions').run(), /RSVP grant immutable/);

  // Commit-time trigger rejects closing authorization while household remains active
  await DB.prepare(`INSERT INTO rsvp_erasure_tombstones(id,idempotency_key,site_id,generation,scope_kind,target_digest,reason,actor_id,actor_role,deleted_responses,deleted_grants,revoked_households,copy_classes_json,recorded_ms) VALUES('t-check','ik-check',?,1,'household',?,'owner_request','owner-v50','owner',0,0,0,'{}',?)`)
    .bind(siteId, 'b'.repeat(64), now).run();
  await DB.prepare(`INSERT INTO rsvp_erasure_authorizations(tombstone_id,site_id,generation,household_id) VALUES('t-check',?,1,'hh-max')`)
    .bind(siteId).run();
  await assert.rejects(
    () => DB.prepare(`DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id='t-check'`).run(),
    /RSVP erasure verification failed/,
  );
  // Clean up test authorization row by deleting only after verifying it is enforced (use separate fresh batch below)
  await DB.prepare(`DELETE FROM rsvp_responses WHERE household_id='hh-max'`).run();
  await DB.prepare(`DELETE FROM rsvp_grant_versions WHERE household_id='hh-max'`).run();
  await DB.prepare(`UPDATE rsvp_households SET active=0, token_digest=NULL, label='[erased]' WHERE household_id='hh-max'`).run();
  await DB.prepare(`DELETE FROM rsvp_erasure_authorizations WHERE tombstone_id='t-check'`).run();

  // Re-seed another version-50 household and erase cleanly via eraseRsvpHouseholdData
  const digest2 = 'f'.repeat(64);
  await seedHousehold(DB, { siteId, revId, householdId: 'hh-max-2', version: 50, tokenDigest: digest2, label: 'Second Max Family', now, reqId: 'r-max-2' });
  const erased = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-max-2', actorId: 'owner-v50', sessionId: 'sess-v50', reason: 'consent_withdrawal', idempotencyKey: 'er-max-2',
  }, now);
  assert.equal(erased.ok, true);
  assert.equal(erased.revokedHouseholds, 1);

  const hhAfter = await DB.prepare('SELECT active, token_digest, label, version FROM rsvp_households WHERE household_id = ?').bind('hh-max-2').first();
  assert.equal(hhAfter.active, 0);
  assert.equal(hhAfter.token_digest, null);
  assert.equal(hhAfter.label, '[erased]');
  assert.equal(hhAfter.version, 50);

  assert.equal((await DB.prepare('SELECT count(*) AS n FROM rsvp_erasure_authorizations').first()).n, 0);
  const tomb = await DB.prepare('SELECT * FROM rsvp_erasure_tombstones WHERE id = ?').bind(erased.tombstoneId).first();
  assert.ok(!JSON.stringify(tomb).includes('Second Max Family'));
  assert.ok(!JSON.stringify(tomb).includes('Secret Guest'));
  assert.ok(!JSON.stringify(tomb).includes(digest2));
  await assert.rejects(() => DB.prepare('DELETE FROM rsvp_erasure_tombstones').run(), /append-only/);
  await assert.rejects(() => DB.prepare("UPDATE rsvp_erasure_tombstones SET reason='owner_request'").run(), /append-only/);

  // Restore resurrection fence handles version=50 AND reports invalid tombstone records honestly
  await DB.prepare('UPDATE rsvp_households SET active=1, token_digest=?, label=? WHERE household_id=?')
    .bind(digest2, 'Resurrected', 'hh-max-2').run();
  const fencedBad = await reconcileRsvpRestoreAgainstTombstones(DB, [{ broken: true }, tomb], { now });
  assert.equal(fencedBad.ok, false);
  assert.equal(fencedBad.errors.length, 1);
  assert.equal(fencedBad.revokedHouseholds, 1);
  const hhPostFence = await DB.prepare('SELECT active, token_digest, label, version FROM rsvp_households WHERE household_id=?').bind('hh-max-2').first();
  assert.equal(hhPostFence.active, 0);
  assert.equal(hhPostFence.token_digest, null);
  assert.equal(hhPostFence.label, '[erased]');
  assert.equal(hhPostFence.version, 50);
});

test('PR #103 finding 9: hardened D06 resolver (real schema + entitlement join) and D22 overage replay binding', async (t) => {
  const DB = await setupDb(t, 'b5-d06-d22');
  const now = 1_766_600_000_000;
  const { siteId, publicId, orderId } = await seedSite(DB, { now, ownerId: 'owner-d', otherId: 'other-d', sessId: 'sess-d', expiredSessId: 'sess-d-exp' });

  // Insert into REAL merged custom_domain_bindings schema from PR #99
  await DB.prepare(
    `INSERT INTO custom_domain_bindings
     (id,site_id,public_id,owner_id,hostname,state,plan_code,entitlement_order_id,txt_record_name,txt_challenge_digest,verification_method,version,created_at,updated_at)
     VALUES('b-real',?,?,?,'wedding.couple-example.com','active','pro',?,'_shubhavele-verify.wedding.couple-example.com',?,'dns_txt',1,?,?)`
  ).bind(siteId, publicId, 'owner-d', orderId, 'c'.repeat(64), now, now).run();

  const envOn = { DB, CUSTOM_DOMAINS_ENABLED: 'true' };
  assert.equal((await resolveActiveCustomHostname({ DB }, { hostHeader: 'wedding.couple-example.com', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'a.com, b.com', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com:bad', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/api/auth/get-session', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/admin/', now })).mode, 'deny');
  const resolved = await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com:443', pathname: '/', now });
  assert.equal(resolved.mode, 'custom');
  assert.equal(resolved.publicId, publicId);
  assert.equal(resolved.fallbackUrl, `https://shubhavele.life/i/${publicId}/`);

  // Losing entitlement immediately denies custom-hostname resolution
  await DB.prepare('DELETE FROM entitlements WHERE invitation_id = ?').bind(siteId).run();
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/', now })).mode, 'deny');

  // D22 quota negative/NaN checks
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 100, usedMb: -10, additionalMb: 5 }).allowed, false);
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 100, usedMb: Number.NaN, additionalMb: 5 }).allowed, false);
  assert.equal(evaluateStorageQuota({ configuredLimitMb: null, usedMb: 10, additionalMb: 5 }).allowed, false);
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 100, usedMb: 90, additionalMb: 20 }).reason, 'quota_exceeded');

  // D22 explicit overage approval: exact replay ok, mismatched replay 409, append-only UPDATE+DELETE
  const autoDenied = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-auto', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, autoChargeRequested: true,
  }, now);
  assert.equal(autoDenied.status, 403);
  const okOv = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-1', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now);
  assert.equal(okOv.status, 201);
  const exactReplay = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-1', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now + 5);
  assert.equal(exactReplay.replayed, true);
  const mismatchAmount = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-1', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 9999, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now + 5);
  assert.equal(mismatchAmount.status, 409);
  const mismatchAccount = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-1', accountId: 'a2', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now + 5);
  assert.equal(mismatchAccount.status, 409);
  await assert.rejects(() => DB.prepare("UPDATE overage_charge_approvals SET amount_minor=1").run(), /append-only/);
  await assert.rejects(() => DB.prepare("DELETE FROM overage_charge_approvals").run(), /append-only/);
});
