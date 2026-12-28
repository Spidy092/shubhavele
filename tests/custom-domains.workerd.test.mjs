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

function assertFallbackPanel(options,fallbackUrl,privateToken=''){
  const html=renderCustomDomainPanel({...options,fallbackUrl});
  assert.ok(html.includes('<a href="'+fallbackUrl+'">'+fallbackUrl+'</a>'));
  assert.match(html,/the platform address stays the same/);
  assert.match(html,/Current publication and guest access are not confirmed by this domain status\./);
  assert.doesNotMatch(html,/always active|fallback link remains active/i);
  if(privateToken)assert.ok(!html.includes(privateToken));
  return html;
}

test('D06 panel preserves the stable fallback address without claiming current guest availability',()=>{
  const fallbackUrl='https://shubhavele.life/i/fictional-public/';
  for(const eligible of [false,true]){
    const html=assertFallbackPanel({eligible},fallbackUrl);
    assert.match(html,eligible?/Request domain verification/:/Status: <strong>unavailable<\/strong>/);
  }
});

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

  // Actual stored lifecycle DTOs keep the identical fallback identity. The
  // local panel reports the recorded state, not unverified live guest access.
  for(const [state,binding] of [['pending_verification',created.binding],['verified',verified.binding],['suspended',suspended.binding],['removed',removed.binding]]){
    assert.equal(binding.state,state);
    assert.equal(binding.fallbackUrl,'https://shubhavele.life/i/pub-a/');
    const html=assertFallbackPanel({eligible:true,binding},binding.fallbackUrl,created.verification.recordValue);
    assert.ok(html.includes('<dt>Status</dt><dd><strong>'+state.replace(/_/g,' ')+'</strong></dd>'));
    if(state==='pending_verification')assert.match(html,/Add this DNS <code>TXT<\/code> record/);
    if(state==='removed')assert.doesNotMatch(html,/Remove custom domain/);
    else assert.match(html,/Remove custom domain/);
  }
});
