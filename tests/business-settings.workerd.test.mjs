import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { handleBusinessSettings } from '../workers/operator-access/settings/index.mjs';

const OWNER = 'owner-subject-01';
const OTHER = 'customer-02';
const opId = () => crypto.randomUUID();

async function execSqlFile(db, filePath) {
  const sql = await fs.readFile(filePath, 'utf8');
  const statements = [];
  let buf = '';
  let inTrigger = false;
  for (const line of sql.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/\bBEGIN\b/i.test(trimmed)) inTrigger = true;
    if (inTrigger && /\bEND\s*;$/i.test(trimmed)) {
      statements.push(buf.trim());
      buf = '';
      inTrigger = false;
    } else if (!inTrigger && trimmed.endsWith(';')) {
      statements.push(buf.trim());
      buf = '';
    }
  }
  if (buf.trim()) statements.push(buf.trim());
  for (const stmt of statements) await db.prepare(stmt).run();
}

async function setup(t) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'business-settings-test',
          modules: true,
          compatibilityDate: '2026-12-01',
          script: 'export default { fetch() { return new Response(); } }',
          d1Databases: ['DB'],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'business-settings-test');
  for (const name of (await fs.readdir('workers/operator-access/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await execSqlFile(DB, 'workers/operator-access/migrations/' + name);
  }
  const now = Date.now();
  await DB.prepare("INSERT INTO operator_subjects (subject, role, active, mfa_enrolled_at, enrolled_by, created_at) VALUES (?, 'super_admin', 1, ?, 'cli', ?)")
    .bind(OWNER, now - 60_000, now - 60_000).run();
  await DB.prepare("INSERT INTO operator_settings_scopes (subject, action, granted_by, granted_at) VALUES (?, 'settings.read', 'cli', ?), (?, 'settings.edit', 'cli', ?)")
    .bind(OWNER, now - 60_000, OWNER, now - 60_000).run();

  const env = {
    DB,
    OPERATOR_BUSINESS_SETTINGS_ENABLED: 'true',
    OPERATOR_NATIVE_OWNER_ID: OWNER,
  };
  const proof = (subject = OWNER) => ({ subject, issuedAt: Date.now() - 5_000, expiresAt: Date.now() + 60_000 });
  const call = (body, envOverride = {}, url = 'https://operator.internal/business-settings') =>
    handleBusinessSettings(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      { ...env, ...envOverride },
    );
  return { DB, env, proof, call };
}

test('business settings ledger enforces owner decisions, hard locks, scopes, immutability, replay, and atomic audit rollback', async (t) => {
  const { DB, proof, call } = await setup(t);

  // Disabled by default, wrong host, wrong owner, stale proof
  assert.equal((await call({ ...proof(), action: 'list' }, { OPERATOR_BUSINESS_SETTINGS_ENABLED: 'false' })).status, 403);
  assert.equal((await call({ ...proof(), action: 'list' }, {}, 'https://evil.example/business-settings')).status, 404);
  assert.equal((await call({ ...proof(OTHER), action: 'list' })).status, 403);
  assert.equal((await call({ subject: OWNER, issuedAt: Date.now() - 400_000, expiresAt: Date.now() - 1, action: 'list' })).status, 403);

  // Exact seeded 25 Dec 2026 baselines (unapproved numeric limits remain null!)
  const listResp = await call({ ...proof(), action: 'list' });
  assert.equal(listResp.status, 200);
  const { settings } = await listResp.json();
  const byKey = Object.fromEntries(settings.map((s) => [s.key, s]));
  assert.equal(settings.length, 21);
  assert.deepEqual(Object.keys(byKey).sort(), [
    'billing.auto_overage_enabled',
    'biometrics.enabled',
    'domains.custom_enabled',
    'hosting.default_duration_days',
    'hosting.grace_days',
    'hosting.reminder_offsets_days',
    'languages.additional',
    'languages.launch',
    'previews.shared_limit',
    'retention.invitation_days',
    'retention.live_event_days',
    'retention.studio_proof_days',
    'retention.support_case_days',
    'rsvp.default_enabled',
    'studio.default_seat_limit',
    'studio.trial_duration_days',
    'studio.trial_enabled',
    'studio.trial_photo_limit',
    'studio.trial_project_limit',
    'studio.trial_seat_limit',
    'studio.trial_storage_bytes',
  ]);
  assert.deepEqual(byKey['languages.launch'].value, ['en', 'kn', 'hi']);
  assert.deepEqual(byKey['languages.additional'].value, []);
  assert.equal(byKey['hosting.grace_days'].value, 15);
  assert.equal(byKey['hosting.default_duration_days'].value, null);
  assert.deepEqual(byKey['hosting.reminder_offsets_days'].value, []);
  assert.equal(byKey['domains.custom_enabled'].value, false);
  assert.equal(byKey['rsvp.default_enabled'].value, false);
  assert.equal(byKey['previews.shared_limit'].value, 3);
  assert.equal(byKey['studio.default_seat_limit'].value, null);
  assert.equal(byKey['studio.trial_enabled'].value, false);
  assert.equal(byKey['studio.trial_duration_days'].value, null);
  assert.equal(byKey['studio.trial_storage_bytes'].value, null);
  assert.equal(byKey['studio.trial_seat_limit'].value, null);
  assert.equal(byKey['studio.trial_project_limit'].value, null);
  assert.equal(byKey['studio.trial_photo_limit'].value, null);
  assert.equal(byKey['retention.invitation_days'].value, null);
  assert.equal(byKey['retention.studio_proof_days'].value, null);
  assert.equal(byKey['retention.live_event_days'].value, null);
  assert.equal(byKey['retention.support_case_days'].value, null);
  assert.equal(byKey['biometrics.enabled'].value, false);
  assert.equal(byKey['billing.auto_overage_enabled'].value, false);

  // Additional configured locale tags must not duplicate case-insensitively.
  const localeDup = await call({ ...proof(), action: 'update', key: 'languages.additional', expectedRevision: 1,
    operation: opId(), reason: 'correction', value: ['pt-BR', 'pt-br'] });
  assert.equal(localeDup.status, 400);
  assert.deepEqual(await localeDup.json(), { error: 'invalid_setting_value' });
  const localeHist = await (await call({ ...proof(), action: 'history', key: 'languages.additional' })).json();
  assert.equal(localeHist.settings.length, 1);
  const localeValid = await call({ ...proof(), action: 'update', key: 'languages.additional', expectedRevision: 1,
    operation: opId(), reason: 'correction', value: ['pt-BR', 'ta'] });
  assert.equal(localeValid.status, 201);
  assert.deepEqual((await localeValid.json()).setting.value, ['pt-BR', 'ta']);

  // Hard locks: D21 biometrics, D22 auto-overage, D07 default RSVP, D17 preview count
  for (const [key, badValue] of [
    ['biometrics.enabled', true],
    ['billing.auto_overage_enabled', true],
    ['rsvp.default_enabled', true],
    ['previews.shared_limit', 5],
  ]) {
    const r = await call({ ...proof(), action: 'update', key, expectedRevision: 1, operation: opId(), reason: 'owner-decision', value: badValue });
    assert.equal(r.status, 403, `expected 403 lock for ${key}`);
  }
  // Even direct SQL inserts into locked keys are aborted by SQL trigger
  await assert.rejects(() =>
    DB.prepare("INSERT INTO operator_business_settings_versions VALUES ('biometrics.enabled', 2, 'true', ?, 'bypass', ?, ?)")
      .bind(OWNER, opId(), Date.now()).run(),
  );

  // Valid update + exact idempotent replay + concurrent race
  const op1 = opId();
  const u1 = await call({ ...proof(), action: 'update', key: 'domains.custom_enabled', expectedRevision: 1, operation: op1, reason: 'owner-decision', value: true });
  assert.equal(u1.status, 201);
  const u1Body = await u1.json();
  assert.equal(u1Body.setting.revision, 2);
  assert.equal(u1Body.setting.value, true);
  assert.equal(u1Body.replayed, false);

  const replay = await call({ ...proof(), action: 'update', key: 'domains.custom_enabled', expectedRevision: 1, operation: op1, reason: 'owner-decision', value: true });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);

  // Parallel competing edits at revision 2 -> exactly one wins (201), one conflicts (409)
  const [rA, rB] = await Promise.all([
    call({ ...proof(), action: 'update', key: 'retention.invitation_days', expectedRevision: 1, operation: opId(), reason: 'policy-update', value: 180 }),
    call({ ...proof(), action: 'update', key: 'retention.invitation_days', expectedRevision: 1, operation: opId(), reason: 'policy-update', value: 365 }),
  ]);
  assert.deepEqual([rA.status, rB.status].sort(), [201, 409]);

  // Immutable versions: UPDATE and DELETE blocked
  await assert.rejects(() => DB.prepare("UPDATE operator_business_settings_versions SET value_json = 'false' WHERE setting_key = 'domains.custom_enabled' AND revision = 2").run());
  await assert.rejects(() => DB.prepare("DELETE FROM operator_business_settings_versions WHERE setting_key = 'domains.custom_enabled' AND revision = 2").run());

  // Audit failure rolls back write and blocks reads
  await DB.prepare("CREATE TRIGGER fixture_settings_audit_fail BEFORE INSERT ON operator_audit_log WHEN NEW.reason LIKE 'business_settings_%' BEGIN SELECT RAISE(ABORT, 'synthetic-audit-outage'); END;").run();
  assert.equal((await call({ ...proof(), action: 'list' })).status, 503);
  assert.equal((await call({ ...proof(), action: 'update', key: 'hosting.default_duration_days', expectedRevision: 1, operation: opId(), reason: 'owner-decision', value: 365 })).status, 503);
  await DB.prepare('DROP TRIGGER fixture_settings_audit_fail').run();
  const durHist = await (await call({ ...proof(), action: 'history', key: 'hosting.default_duration_days' })).json();
  assert.equal(durHist.settings.length, 1);

  // Revoking settings.edit leaves settings.read intact; deactivating subject cascades to both
  await DB.prepare("UPDATE operator_settings_scopes SET revoked_at = ? WHERE subject = ? AND action = 'settings.edit'").bind(Date.now(), OWNER).run();
  assert.equal((await call({ ...proof(), action: 'list' })).status, 200);
  assert.equal((await call({ ...proof(), action: 'update', key: 'hosting.default_duration_days', expectedRevision: 1, operation: opId(), reason: 'owner-decision', value: 365 })).status, 403);
  await DB.prepare('UPDATE operator_subjects SET active = 0, revoked_at = ? WHERE subject = ?').bind(Date.now(), OWNER).run();
  assert.equal((await call({ ...proof(), action: 'list' })).status, 403);
});

test('Customer publication acknowledges the inserted revision despite the D1 audit trigger', async t => {
  const { DB, env, proof } = await setup(t);
  await execSqlFile(DB, 'workers/operator-access/optional-migrations/customer-publication/0001.sql');
  const { default: admin } = await import('../workers/operator-access/settings/customer-admin.mjs');
  const { default: service } = await import('../workers/operator-access/settings/customer-service.mjs');
  const local = { ...env, APP_ENV: 'development', CUSTOMER_POLICY_PUBLICATION: 'enabled' };
  const group = 'suggestions', operation = opId();
  const value = { 'ai.wording_enabled': true, 'ai.translation_enabled': false, 'ai.design_enabled': false };
  const publish = (expectedRevision, id = operation) => admin.fetch(
    new Request('https://operator.internal/business-settings', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...proof(), action: 'publishCustomerPolicy', group, expectedRevision, operation: id, value })
    }), local);
  const ack = await publish(0);
  assert.equal(ack.status, 201);
  assert.deepEqual(await ack.json(), { group, revision: 1 });
  assert.equal((await publish(0)).status, 409);
  assert.equal((await publish(1)).status, 409);
  const rows = await DB.prepare('SELECT kind,revision FROM customer_policy_publications').all();
  assert.deepEqual(rows.results, [{ kind: group, revision: 1 }]);
  const audit = await DB.prepare("SELECT count(*) n FROM operator_audit_log WHERE reason='customer_policy:suggestions:1'").first();
  assert.equal(audit.n, 1);
  const published = await service.fetch(new Request('https://publication.internal/suggestions'), local);
  assert.equal(published.status, 200);
  assert.equal((await published.json()).rows.find(row=>row.key==='ai.wording_enabled').value, true);
  await DB.prepare("CREATE TRIGGER reject_publication_audit BEFORE INSERT ON operator_audit_log WHEN NEW.reason LIKE 'customer_policy:%' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await publish(1, opId())).status, 503);
  assert.equal((await DB.prepare('SELECT MAX(revision) AS n FROM customer_policy_publications').first()).n, 1);
});
