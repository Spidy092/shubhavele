import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import {
  validateCustomHostname,
  checkCustomDomainEligibility,
  requestCustomDomain,
  verifyCustomDomainOwnership,
  suspendCustomDomain,
  removeCustomDomain,
  renderCustomDomainPanel,
} from '../workers/application/custom-domains.mjs';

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

test('D06 hostname validation and plan eligibility enforce strict boundaries', () => {
  assert.equal(validateCustomHostname('invites.couple-example.com').ok, true);
  assert.equal(validateCustomHostname('example.org').ok, true);

  for (const bad of [
    '',
    '  invites.example.com',
    'Invites.Example.com',
    'https://invites.example.com',
    'invites.example.com:443',
    'invites.example.com.',
    '*.example.com',
    '127.0.0.1',
    'localhost',
    'shubhavele.life',
    'custom.shubhavele.life',
    'foo.workers.dev',
    'xn--maana-pta.example.com',
    'singlelabel',
  ]) {
    assert.equal(validateCustomHostname(bad).ok, false, `should reject ${bad}`);
  }

  assert.equal(checkCustomDomainEligibility({ featureEnabled: false, hasActiveEntitlement: true, planCode: 'pro', allowedPlans: ['pro'] }).eligible, false);
  assert.equal(checkCustomDomainEligibility({ featureEnabled: true, hasActiveEntitlement: false, planCode: 'pro', allowedPlans: ['pro'] }).eligible, false);
  assert.equal(checkCustomDomainEligibility({ featureEnabled: true, hasActiveEntitlement: true, planCode: 'pro', allowedPlans: [] }).eligible, false);
  assert.equal(checkCustomDomainEligibility({ featureEnabled: true, hasActiveEntitlement: true, planCode: 'basic', allowedPlans: ['pro'] }).eligible, false);
  assert.equal(checkCustomDomainEligibility({ featureEnabled: true, hasActiveEntitlement: true, planCode: 'pro', allowedPlans: ['pro'] }).eligible, true);
});

test('D06 custom-domains lifecycle on native D1: collision prevention, TXT digest, suspension, removal, fallback', async (t) => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'domains', modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'domains');
  await applySql(DB, 'workers/application/optional-migrations/custom-domains/0001.sql');

  const disabledEnv = { DB, APP_ORIGIN: 'https://shubhavele.life' };
  const deniedDisabled = await requestCustomDomain(disabledEnv, {
    siteId: 'site-a', publicId: 'pub-a', ownerId: 'owner-a', hostname: 'invites.example.com',
    planCode: 'premium', hasActiveEntitlement: true, allowedPlans: ['premium'], superAdminEnabled: true,
  });
  assert.equal(deniedDisabled.ok, false);
  assert.equal(deniedDisabled.error, 'custom_domains_disabled');

  const env = { DB, APP_ORIGIN: 'https://shubhavele.life', CUSTOM_DOMAINS_ENABLED: 'true' };
  const t0 = 1_766_600_000_000;

  const created = await requestCustomDomain(env, {
    siteId: 'site-a', publicId: 'pub-a', ownerId: 'owner-a', hostname: 'invites.example.com',
    planCode: 'premium', entitlementOrderId: 'ord-1', hasActiveEntitlement: true,
    allowedPlans: ['premium'], superAdminEnabled: true,
  }, t0);
  assert.equal(created.ok, true);
  assert.equal(created.binding.state, 'pending_verification');
  assert.equal(created.binding.fallbackUrl, 'https://shubhavele.life/i/pub-a/');
  assert.ok(created.verification.recordValue.startsWith('sv-verify-'));

  // Cross-tenant collision rejected atomically
  const takeover = await requestCustomDomain(env, {
    siteId: 'site-b', publicId: 'pub-b', ownerId: 'owner-b', hostname: 'invites.example.com',
    planCode: 'premium', hasActiveEntitlement: true, allowedPlans: ['premium'], superAdminEnabled: true,
  }, t0 + 10);
  assert.equal(takeover.ok, false);
  assert.equal(takeover.status, 409);

  // Wrong TXT value fails safely
  const badVerify = await verifyCustomDomainOwnership(env, {
    bindingId: created.binding.id, ownerId: 'owner-a', observedTxtValues: ['wrong-token'],
  }, t0 + 20);
  assert.equal(badVerify.ok, false);
  assert.equal(badVerify.error, 'dns_txt_verification_failed');

  // Matching TXT value succeeds
  const verified = await verifyCustomDomainOwnership(env, {
    bindingId: created.binding.id, ownerId: 'owner-a', observedTxtValues: [created.verification.recordValue],
    evidenceRef: 'dns-probe-1',
  }, t0 + 30);
  assert.equal(verified.ok, true);
  assert.equal(verified.binding.state, 'verified');

  // Entitlement loss suspends custom domain while preserving fallback URL
  const suspended = await suspendCustomDomain(env, {
    bindingId: created.binding.id, actorId: 'system', actorRole: 'system', reason: 'entitlement_lost',
  }, t0 + 40);
  assert.equal(suspended.ok, true);
  assert.equal(suspended.binding.state, 'suspended');
  assert.equal(suspended.binding.fallbackActive, true);
  assert.equal(suspended.binding.fallbackUrl, 'https://shubhavele.life/i/pub-a/');

  // Wrong owner cannot remove another owner's binding
  const wrongRemove = await removeCustomDomain(env, {
    bindingId: created.binding.id, actorId: 'owner-b', actorRole: 'owner',
  }, t0 + 50);
  assert.equal(wrongRemove.ok, false);
  assert.equal(wrongRemove.status, 404);

  // Owner removal succeeds and leaves append-only history intact
  const removed = await removeCustomDomain(env, {
    bindingId: created.binding.id, actorId: 'owner-a', actorRole: 'owner',
  }, t0 + 60);
  assert.equal(removed.ok, true);
  assert.equal(removed.binding.state, 'removed');

  const events = await DB.prepare('SELECT action FROM custom_domain_events WHERE binding_id = ? ORDER BY recorded_at ASC')
    .bind(created.binding.id).all();
  assert.deepEqual(events.results.map((r) => r.action), ['requested', 'verification_failed', 'verified', 'entitlement_lost', 'removed']);

  // Append-only trigger blocks tampering
  await assert.rejects(() => DB.prepare("DELETE FROM custom_domain_events").run());

  // Accessible HTML panel renders fallback cleanly
  const html = renderCustomDomainPanel({ eligible: true, binding: suspended.binding, fallbackUrl: suspended.binding.fallbackUrl });
  assert.ok(html.includes('https://shubhavele.life/i/pub-a/'));
  assert.ok(html.includes('suspended'));
  assert.ok(!html.includes(created.verification.recordValue));
});
