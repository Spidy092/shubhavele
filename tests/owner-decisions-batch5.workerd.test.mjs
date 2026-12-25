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

test('Batch 5 (D07/D10 erasure + restore fence, D06 resolver, D22 overage approval) on native D1', async (t) => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'batch5', modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'batch5');

  for (const p of ['0001_auth', '0002_invitations', '0003_payments', '0004_publication']) {
    await applySql(DB, `workers/application/migrations/${p}.sql`);
  }
  await applySql(DB, 'workers/application/optional-migrations/rsvp/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/rsvp-d10-erasure/0001.sql');
  await applySql(DB, 'workers/application/optional-migrations/overage-approval/0001.sql');
  // Load custom-domains schema from inline minimal DDL? Wait: custom-domains PR #99 is separate — create its table only if absent here?
  // Test D06 resolver against real schema when present by creating matching fixture table.
  await DB.prepare(`CREATE TABLE custom_domain_bindings (
    id TEXT PRIMARY KEY, site_id TEXT NOT NULL, public_id TEXT NOT NULL, owner_id TEXT NOT NULL,
    hostname TEXT NOT NULL, state TEXT NOT NULL, removed_at INTEGER
  )`).run();

  const now = 1_766_600_000_000;
  const siteId = crypto.randomUUID();
  const publicId = crypto.randomUUID();
  const revId = crypto.randomUUID();
  const orderId = crypto.randomUUID();
  const ownerId = 'owner-b5';
  const otherId = 'other-b5';
  const sessId = 'sess-b5';

  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(ownerId, 'Owner', 'owner@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)')
    .bind(otherId, 'Other', 'other@example.invalid', now, now).run();
  await DB.prepare('INSERT INTO session(id,token,userId,expiresAt,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind(sessId, 'tok-b5', ownerId, now + 3_600_000, now, now).run();
  await DB.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)')
    .bind(siteId, ownerId, publicId, 'naadu', '{}', now, now).run();
  await DB.prepare('INSERT INTO revisions VALUES(?,?,1,?,?)')
    .bind(revId, siteId, '{}', now).run();
  await DB.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)")
    .bind(orderId, siteId, revId, crypto.randomUUID(), now - 1000, now + 3_600_000).run();
  await DB.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,'live',?,?)")
    .bind(siteId, publicId, revId, now + 3_600_000, now).run();
  await DB.prepare('INSERT INTO rsvp_site_scopes VALUES(?,1,?,?)').bind(siteId, revId, ownerId).run();

  // Seed household + grant + response
  await DB.prepare('INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,capacity,details_json,questions_json,recorded_ms) VALUES(?,1,?,?,?,?,?,?,?,?,?)')
    .bind(siteId, revId, 'ceremony', 1, 1, now + 86_400_000, 10, '{}', '[]', now).run();
  const hhTokenDigest = 'd'.repeat(64);
  await DB.prepare('INSERT INTO rsvp_households(site_id,generation,revision_id,household_id,version,label,token_digest,active,expires_ms) VALUES(?,1,?,?,1,?,?,1,?)')
    .bind(siteId, revId, 'hh-del', 'Private Household Name', hhTokenDigest, now + 86_400_000).run();
  await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
    .bind(siteId, 'hh-del', 'ceremony', JSON.stringify([{ id: 'g1', name: 'Secret Guest' }]), now).run();
  await DB.prepare('INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,1,1,1,?,?,?,?,?,?,1,?)')
    .bind(siteId, 'hh-del', 'ceremony', 'req-del', 'e'.repeat(64), 'attending', JSON.stringify(['Secret Guest']), '[]', '{}', now).run();

  // 1. Cross-account erasure denied
  const denied = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-del', actorId: otherId, sessionId: sessId, idempotencyKey: 'er-deny',
  }, now);
  assert.equal(denied.status, 403);

  // 1b. Direct unauthorized DELETE still blocked by immutable trigger
  await assert.rejects(() => DB.prepare('DELETE FROM rsvp_responses').run(), /RSVP response immutable/);

  // 2. Owner erasure succeeds & stores zero PII in tombstone
  const erased = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-del', actorId: ownerId, sessionId: sessId, reason: 'consent_withdrawal', idempotencyKey: 'er-1',
  }, now);
  assert.equal(erased.ok, true);
  assert.equal(erased.deletedResponses, 1);
  assert.equal(erased.deletedGrants, 1);
  assert.equal(erased.revokedHouseholds, 1);
  const residualAuth = await DB.prepare('SELECT count(*) AS n FROM rsvp_erasure_authorizations').first();
  assert.equal(residualAuth.n, 0, 'transient authorization table must be empty after atomic batch');
  const tombRow = await DB.prepare('SELECT * FROM rsvp_erasure_tombstones WHERE id = ?').bind(erased.tombstoneId).first();
  assert.ok(!JSON.stringify(tombRow).includes('Private Household Name'));
  assert.ok(!JSON.stringify(tombRow).includes('Secret Guest'));
  assert.ok(!JSON.stringify(tombRow).includes(hhTokenDigest));
  // Append-only trigger check
  await assert.rejects(() => DB.prepare('DELETE FROM rsvp_erasure_tombstones').run());
  // Idempotent replay
  const replay = await eraseRsvpHouseholdData(DB, {
    siteId, generation: 1, householdId: 'hh-del', actorId: ownerId, sessionId: sessId, idempotencyKey: 'er-1',
  }, now + 5);
  assert.equal(replay.replayed, true);
  // Restore resurrection fence: simulate old backup row re-inserted
  await DB.prepare('UPDATE rsvp_households SET active = 1, token_digest = ?, label = ? WHERE household_id = ?')
    .bind(hhTokenDigest, 'Resurrected', 'hh-del').run();
  await DB.prepare('INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit,recorded_ms) VALUES(?,1,?,?,1,1,?,0,?)')
    .bind(siteId, 'hh-del', 'ceremony', JSON.stringify([{ id: 'g1', name: 'Secret Guest' }]), now).run();
  await DB.prepare('INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount,recorded_ms) VALUES(?,1,?,?,1,1,1,?,?,?,?,?,?,1,?)')
    .bind(siteId, 'hh-del', 'ceremony', 'req-del', 'e'.repeat(64), 'attending', JSON.stringify(['Secret Guest']), '[]', '{}', now).run();
  const fenced = await reconcileRsvpRestoreAgainstTombstones(DB, [tombRow]);
  assert.equal(fenced.matchedTombstones, 1);
  assert.equal(fenced.purgedResponses, 1);
  assert.equal(fenced.revokedHouseholds, 1);
  const hhAfter = await DB.prepare('SELECT active, token_digest FROM rsvp_households WHERE household_id = ?').bind('hh-del').first();
  assert.equal(hhAfter.active, 0);
  assert.equal(hhAfter.token_digest, null);

  // 3. D06 custom-hostname resolver enforces active binding, live publication, and apex-only routes
  await DB.prepare('INSERT INTO custom_domain_bindings VALUES(?,?,?,?,?,?,NULL)')
    .bind('b-1', siteId, publicId, ownerId, 'wedding.couple-example.com', 'active').run();
  const envOff = { DB };
  assert.equal((await resolveActiveCustomHostname(envOff, { hostHeader: 'wedding.couple-example.com', now })).mode, 'deny');
  const envOn = { DB, CUSTOM_DOMAINS_ENABLED: 'true' };
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'shubhavele.life', pathname: '/app/', now })).mode, 'apex');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/api/auth/get-session', now })).mode, 'deny');
  assert.equal((await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/admin/', now })).mode, 'deny');
  const okHost = await resolveActiveCustomHostname(envOn, { hostHeader: 'wedding.couple-example.com', pathname: '/', now });
  assert.equal(okHost.mode, 'custom');
  assert.equal(okHost.publicId, publicId);
  assert.equal(okHost.generation, 1);
  assert.equal(okHost.fallbackUrl, `https://shubhavele.life/i/${publicId}/`);

  // 4. D22 quota boundary & explicit overage approval (zero automatic billing)
  assert.equal(evaluateStorageQuota({ configuredLimitMb: null, usedMb: 10 }).allowed, false);
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 100, usedMb: 90, additionalMb: 20 }).reason, 'quota_exceeded');
  assert.equal(evaluateStorageQuota({ configuredLimitMb: 100, usedMb: 50, additionalMb: 20 }).allowed, true);
  assert.equal((await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-auto', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, autoChargeRequested: true,
  }, now)).status, 403);
  const deniedOv = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-deny', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: false,
  }, now);
  assert.equal(deniedOv.ok, false);
  assert.equal(deniedOv.autoChargeEnabled, false);
  const okOv = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-ok', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now);
  assert.equal(okOv.ok, true);
  const replayOv = await recordExplicitOverageApproval(DB, {
    idempotencyKey: 'ov-ok', accountId: 'a1', payerId: 'p1', scopeRef: 's1', planCode: 'pro', amountMinor: 5000, explicitlyApproved: true, approvalRef: 'apr-1',
  }, now + 5);
  assert.equal(replayOv.replayed, true);
  await assert.rejects(() => DB.prepare('DELETE FROM overage_charge_approvals').run());
});
