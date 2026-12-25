import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { submitSupportRequest, getOwnSupportRequest, transitionSupportRequest } from '../workers/application/support-intake.mjs';
import { submitDeliverableRevision, recordCustomerApproval, deliverApprovedWork } from '../workers/application/handover-approval.mjs';
import { setStudioBranding, publishPortfolioItem, withdrawPortfolioItem } from '../workers/application/studio-white-label.mjs';
import { submitStudioTrialRequest, activateApprovedTrial, checkStudioSeatAllocation, CUSTOMER_SHARED_PREVIEW_LIMIT } from '../workers/application/studio-trials.mjs';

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

test('Batch 4 (D09, D13, D15, D17/D19) positive and denial boundaries on native D1', async (t) => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'batch4', modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'batch4');
  for (const mod of ['support-intake', 'handover-approval', 'studio-white-label', 'studio-trials']) {
    await applySql(DB, `workers/application/optional-migrations/${mod}/0001.sql`);
  }
  const now = 1_766_600_000_000;

  // D09: support & custom build intake
  const sup = await submitSupportRequest(DB, {
    requesterId: 'cust-1', clientRequestId: 'req-001', category: 'custom_build_inquiry',
    subject: 'Custom wedding template inquiry', message: 'Looking for a bespoke Kannada and English layout.',
  }, now);
  assert.equal(sup.ok, true);
  assert.equal(sup.request.routingQueue, 'custom_builds');
  assert.equal(sup.request.authorizesCharge, false);
  assert.equal(sup.request.guaranteesDeadline, false);
  // Idempotent replay
  const replay = await submitSupportRequest(DB, {
    requesterId: 'cust-1', clientRequestId: 'req-001', category: 'custom_build_inquiry',
    subject: 'Custom wedding template inquiry', message: 'Looking for a bespoke Kannada and English layout.',
  }, now + 5);
  assert.equal(replay.replayed, true);
  assert.equal(replay.request.id, sup.request.id);
  // Cross-account denial
  assert.equal((await getOwnSupportRequest(DB, { requesterId: 'cust-2', requestId: sup.request.id })).status, 404);
  assert.equal((await transitionSupportRequest(DB, { requestId: sup.request.id, actorId: 'ops-1', nextState: 'acknowledged' }, now + 10)).ok, true);
  await assert.rejects(() => DB.prepare('DELETE FROM support_intake_events').run());

  // D13: handover approval & revision invalidation
  const d1 = '1'.repeat(64);
  const d2 = '2'.repeat(64);
  const sub = await submitDeliverableRevision(DB, {
    studioId: 'studio-a', projectId: 'proj-1', designatedCustomerId: 'cust-1', actorId: 'staff-1', contentDigest: d1,
  }, now);
  assert.equal(sub.ok, true);
  // Support cannot silently approve
  const overrideAttempt = await recordCustomerApproval(DB, {
    deliverableId: sub.id, actorId: 'ops-1', actorRole: 'support', expectedVersion: 1, expectedDigest: d1,
  }, now + 10);
  assert.equal(overrideAttempt.status, 403);
  // Delivery blocked without approval
  assert.equal((await deliverApprovedWork(DB, { deliverableId: sub.id, studioId: 'studio-a', actorId: 'staff-1', expectedVersion: 1, expectedDigest: d1 }, now + 15)).status, 409);
  // Customer approves v1
  assert.equal((await recordCustomerApproval(DB, { deliverableId: sub.id, actorId: 'cust-1', expectedVersion: 1, expectedDigest: d1 }, now + 20)).ok, true);
  // Duplicate approval rejected
  assert.equal((await recordCustomerApproval(DB, { deliverableId: sub.id, actorId: 'cust-1', expectedVersion: 1, expectedDigest: d1 }, now + 25)).status, 409);
  // Revision v2 clears prior approval — must re-review before delivery
  const rev2 = await submitDeliverableRevision(DB, {
    deliverableId: sub.id, studioId: 'studio-a', projectId: 'proj-1', designatedCustomerId: 'cust-1', actorId: 'staff-1', contentDigest: d2,
  }, now + 30);
  assert.equal(rev2.version, 2);
  assert.equal((await deliverApprovedWork(DB, { deliverableId: sub.id, studioId: 'studio-a', actorId: 'staff-1', expectedVersion: 2, expectedDigest: d2 }, now + 35)).status, 409);
  assert.equal((await recordCustomerApproval(DB, { deliverableId: sub.id, actorId: 'cust-1', expectedVersion: 2, expectedDigest: d2 }, now + 40)).ok, true);
  assert.equal((await deliverApprovedWork(DB, { deliverableId: sub.id, studioId: 'studio-a', actorId: 'staff-1', expectedVersion: 2, expectedDigest: d2 }, now + 45)).ok, true);
  await assert.rejects(() => DB.prepare('DELETE FROM handover_history').run());

  // D15: white-label branding & consent-gated portfolio
  assert.equal((await setStudioBranding(DB, { studioId: 'studio-a', actorId: 'owner-a', optInEnabled: true, logoUrl: 'javascript:alert(1)' })).ok, false);
  const br = await setStudioBranding(DB, { studioId: 'studio-a', actorId: 'owner-a', optInEnabled: true, displayName: 'Kaveri Studio', accentHex: '#7A2335', logoUrl: 'https://assets.example.com/logo.png' }, now);
  assert.equal(br.profile.storefrontCheckoutEnabled, false);
  assert.equal((await publishPortfolioItem(DB, { studioId: 'studio-a', projectId: 'proj-1', title: 'Sample Wedding', consentGranted: false, consentActorId: 'cust-1', consentVersion: 'v1' }, now)).status, 403);
  const item = await publishPortfolioItem(DB, { studioId: 'studio-a', projectId: 'proj-1', title: 'Sample Wedding', consentGranted: true, consentActorId: 'cust-1', consentVersion: 'v1' }, now);
  assert.equal(item.ok, true);
  assert.equal((await withdrawPortfolioItem(DB, { studioId: 'studio-b', itemId: item.id }, now + 10)).status, 404);
  assert.equal((await withdrawPortfolioItem(DB, { studioId: 'studio-a', itemId: item.id }, now + 10)).ok, true);

  // D17 & D19: Studio trials and independent seat limits
  assert.equal((await submitStudioTrialRequest(DB, { applicantId: 'u1', studioName: 'Test Studio', emailVerified: true, trialEnabled: false })).status, 403);
  assert.equal((await submitStudioTrialRequest(DB, { applicantId: 'u1', studioName: 'Test Studio', emailVerified: false, trialEnabled: true })).status, 403);
  const tr = await submitStudioTrialRequest(DB, { applicantId: 'u1', studioName: 'Test Studio', emailVerified: true, trialEnabled: true }, now);
  assert.equal(tr.autoPromoted, false);
  assert.equal(tr.limitsConfigured, false);
  // Activation fails closed without explicit limits
  assert.equal((await activateApprovedTrial(DB, { requestId: tr.id, reviewerId: 'ops-1', durationDays: null, storageLimitMb: null, seatLimit: null }, now)).status, 400);
  const act = await activateApprovedTrial(DB, { requestId: tr.id, reviewerId: 'ops-1', durationDays: 14, storageLimitMb: 2048, seatLimit: 3 }, now);
  assert.equal(act.productionAccessGranted, false);
  // D17 seat limit strictly separate from 3 shared previews
  assert.equal(CUSTOMER_SHARED_PREVIEW_LIMIT, 3);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: null, activeMemberCount: 0 }).allowed, false);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: 3, activeMemberCount: 3 }).allowed, false);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: 3, activeMemberCount: 2 }).allowed, true);
});
