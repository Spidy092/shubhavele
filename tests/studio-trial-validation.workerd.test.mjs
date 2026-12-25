import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import * as trialModule from '../workers/application/studio-trials.mjs';
import {
  submitStudioTrialRequest, activateApprovedTrial, checkStudioSeatAllocation,
  CUSTOMER_SHARED_PREVIEW_LIMIT,
} from '../workers/application/studio-trials.mjs';

const NOW = 1_766_600_000_000;
const DAY = 86_400_000;
const input = overrides => ({
  applicantId: 'fixture-applicant',
  studioName: 'Fictional Studio',
  emailVerified: true,
  trialEnabled: true,
  ...overrides,
});
const review = (id, overrides = {}) => ({
  requestId: id, reviewerId: 'fixture-reviewer',
  durationDays: 2, storageLimitMb: 20, seatLimit: 4,
  ...overrides,
});
async function fixture(t) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'studio-trial-validation', modules: true, compatibilityDate: '2026-12-10',
      script: 'export default { fetch() { return new Response(); } }', d1Databases: ['DB'] }],
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB', 'studio-trial-validation');
  const sql = await fs.readFile(new URL(
    '../workers/application/optional-migrations/studio-trials/0001.sql', import.meta.url,
  ), 'utf8');
  for (const statement of sql.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
  return db;
}
const total = async db => (await db.prepare('SELECT COUNT(*) AS n FROM studio_trial_requests').first()).n;
const find = (db, id) => db.prepare('SELECT * FROM studio_trial_requests WHERE id = ?').bind(id).first();

test('trial requests require literal trusted verification and enablement flags', async t => {
  const db = await fixture(t);
  for (const override of [
    { trialEnabled: 'false' }, { trialEnabled: 1 }, { trialEnabled: false },
    { emailVerified: 'false' }, { emailVerified: 1 }, { emailVerified: false },
    { emailVerified: {} },
  ]) {
    assert.equal((await submitStudioTrialRequest(db, input(override), NOW)).status, 403);
  }
  assert.equal(await total(db), 0);
});

test('malformed identity, timestamps and configured limits are denied before persistence', async t => {
  const db = await fixture(t);
  for (const override of [
    { configuredLimits: { durationDays: 1.5, storageLimitMb: 5, seatLimit: 2 } },
    { configuredLimits: { durationDays: '2', storageLimitMb: 5, seatLimit: 2 } },
    { configuredLimits: { storageLimitMb: -1 } },
    { configuredLimits: { seatLimit: true } },
    { configuredLimits: { storageLimitMb: Number.MAX_SAFE_INTEGER + 1 } },
    { configuredLimits: { durationDays: Number.MAX_SAFE_INTEGER } },
    { configuredLimits: [] },
    { configuredLimits: false },
    { applicantId: 42 }, { applicantId: '' }, { applicantId: 'unknown applicant' },
  ]) {
    const result = await submitStudioTrialRequest(db, input(override), NOW);
    assert.equal(result.status, 400, JSON.stringify(override));
  }
  assert.equal((await submitStudioTrialRequest(db, null, NOW)).status, 400);
  assert.equal((await submitStudioTrialRequest(db, input(), -1)).status, 400);
  assert.equal((await submitStudioTrialRequest(db, input(), NaN)).status, 400);
  assert.equal(await total(db), 0);

  const partial = await submitStudioTrialRequest(db, input({
    configuredLimits: { durationDays: 2, storageLimitMb: null },
  }), NOW);
  assert.equal(partial.status, 201);
  assert.equal(partial.limitsConfigured, false);
  const row = await find(db, partial.id);
  assert.equal(row.trial_duration_days, 2);
  assert.equal(row.trial_storage_limit_mb, null);
  assert.equal(row.trial_seat_limit, null);
  const unset = await submitStudioTrialRequest(db, input({ configuredLimits: null }), NOW);
  assert.equal(unset.status, 201);
  assert.equal(unset.limitsConfigured, false);
  assert.equal((await find(db, unset.id)).trial_duration_days, null);
});

test('invalid or absent reviewer attribution cannot activate a pending trial', async t => {
  const db = await fixture(t);
  const pending = await submitStudioTrialRequest(db, input(), NOW);
  for (const reviewerId of ['', null, undefined, 123, 'unscoped reviewer']) {
    const result = await activateApprovedTrial(db, review(pending.id, { reviewerId }), NOW + 1);
    assert.deepEqual(result, { ok: false, status: 400, error: 'invalid_trial_review' });
    const row = await find(db, pending.id);
    assert.equal(row.state, 'pending_review');
    assert.equal(row.reviewed_by, null);
    assert.equal(row.trial_started_at, null);
  }
  assert.equal((await activateApprovedTrial(db, null, NOW + 1)).status, 400);
});

test('malformed trial activation limit or expiry fails without mutating pending request', async t => {
  const db = await fixture(t);
  const pending = await submitStudioTrialRequest(db, input(), NOW);
  for (const override of [
    { durationDays: Number.MAX_SAFE_INTEGER }, { durationDays: Number.MAX_SAFE_INTEGER + 1 },
    { durationDays: 0 }, { durationDays: 1.5 }, { durationDays: '2' },
    { storageLimitMb: -1 }, { storageLimitMb: null }, { storageLimitMb: Number.MAX_SAFE_INTEGER + 1 },
    { seatLimit: 0 }, { seatLimit: NaN }, { seatLimit: Infinity },
  ]) {
    const result = await activateApprovedTrial(db, review(pending.id, override), NOW + 1);
    assert.equal(result.status, 400, JSON.stringify(override));
    assert.equal((await find(db, pending.id)).state, 'pending_review');
  }
  assert.equal((await activateApprovedTrial(db, review(pending.id), 8_640_000_000_000_000)).status, 400);
  assert.equal((await activateApprovedTrial(db, review(pending.id), -1)).status, 400);
  const row = await find(db, pending.id);
  assert.equal(row.reviewed_by, null);
  assert.equal(row.trial_expires_at, null);
  assert.equal(row.auto_promoted, 0);
});

test('valid synthetic trial stays pending until one review wins; no production access', async t => {
  const db = await fixture(t);
  const pending = await submitStudioTrialRequest(db, input({
    configuredLimits: { durationDays: 2, storageLimitMb: 20, seatLimit: 4 },
  }), NOW);
  assert.equal(pending.status, 201);
  assert.equal(pending.state, 'pending_review');
  assert.equal(pending.autoPromoted, false);
  assert.equal(pending.limitsConfigured, true);
  const initial = await find(db, pending.id);
  assert.equal(initial.email_verified_at_request, 1);
  assert.equal(initial.trial_started_at, null);
  assert.equal(initial.trial_expires_at, null);
  assert.equal(initial.reviewed_by, null);
  const candidates = [review(pending.id, { reviewerId: 'fixture-reviewer-a' }),
    review(pending.id, { reviewerId: 'fixture-reviewer-b', durationDays: 3, seatLimit: 6 })];
  const pair = await Promise.all(candidates.map(item => activateApprovedTrial(db, item, NOW + 2)));
  assert.deepEqual(pair.map(x => x.status).sort(), [200, 409]);
  const winning = candidates[pair.findIndex(x => x.ok)];
  const result = pair.find(x => x.ok);
  assert.equal(result.productionAccessGranted, false);
  assert.equal(result.state, 'trial_active');
  assert.equal(result.trialExpiresAt, NOW + 2 + winning.durationDays * DAY);
  const row = await find(db, pending.id);
  assert.equal(row.reviewed_by, winning.reviewerId);
  assert.equal(row.trial_seat_limit, winning.seatLimit);
  assert.equal(row.trial_duration_days, winning.durationDays);
  assert.equal(row.trial_started_at, NOW + 2);
  assert.equal(row.trial_expires_at, result.trialExpiresAt);
  assert.equal(row.auto_promoted, 0);
  assert.equal((await activateApprovedTrial(db, review(pending.id), NOW + 3)).status, 409);
  assert.deepEqual(await find(db, pending.id), row);
});

test('seat capacity requires measured nonnegative integer usage and a positive integer request', () => {
  const count = override => checkStudioSeatAllocation({ configuredSeatLimit: 4, activeMemberCount: 4, ...override });
  for (const activeMemberCount of [undefined, null, NaN, -100, 0.5, '0', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(count({ activeMemberCount }).allowed, false, String(activeMemberCount));
  }
  for (const requestedSeats of [null, NaN, -4, 0, 0.5, '1', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(count({ requestedSeats }).allowed, false, String(requestedSeats));
  }
  assert.equal(checkStudioSeatAllocation(null).allowed, false);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: 4 }).allowed, false);
  assert.equal(checkStudioSeatAllocation({
    configuredSeatLimit: Number.MAX_SAFE_INTEGER + 1, activeMemberCount: 0,
  }).allowed, false);
  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: max, activeMemberCount: max - 1 }).remainingSeats, 0);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: max, activeMemberCount: max - 1, requestedSeats: 2 }).allowed, false);
  assert.equal(checkStudioSeatAllocation({ configuredSeatLimit: 4, activeMemberCount: 4 }).allowed, false);
  const allowed = checkStudioSeatAllocation({ configuredSeatLimit: 4, activeMemberCount: 2, requestedSeats: 1 });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.remainingSeats, 1);
  assert.equal(allowed.customerPreviewLimitUnchanged, CUSTOMER_SHARED_PREVIEW_LIMIT);
  assert.equal(CUSTOMER_SHARED_PREVIEW_LIMIT, 3);
});

test('applicant status uses exact persisted expiry without mutating custody or revealing reviewer details', async t => {
  const db = await fixture(t);
  const pending = await submitStudioTrialRequest(db, input(), NOW);
  assert.equal(typeof trialModule.getOwnStudioTrialRequest, 'function', 'source-owned trial status projection is required');
  const status = (applicantId = 'fixture-applicant', now = NOW) =>
    trialModule.getOwnStudioTrialRequest(db, { applicantId, requestId: pending.id }, now);
  const own = await status();
  assert.equal(own.status, 200);
  assert.equal(own.request.state, 'pending_review');
  assert.equal(own.request.durationDays, null);
  assert.equal(own.request.trialStartedAt, null);
  assert.equal(own.request.trialExpiresAt, null);
  assert.equal(own.request.productionAccessGranted, false);
  assert.deepEqual(await status('unrelated-applicant'), {
    ok: false, status: 404, error: 'trial_request_not_found',
  });
  assert.equal((await status('', NOW)).status, 400);
  assert.equal((await status('fixture-applicant', NaN)).status, 400);

  const active = await activateApprovedTrial(db, review(pending.id), NOW+2);
  assert.equal(active.status, 200);
  const cutoff = active.trialExpiresAt;
  const activeStatus = await status('fixture-applicant', cutoff-1);
  assert.equal(activeStatus.request.state, 'trial_active');
  assert.equal(activeStatus.request.trialExpiresAt, cutoff);
  assert.equal(activeStatus.request.productionAccessGranted, false);
  assert.equal(activeStatus.request.autoPromoted, false);
  assert.doesNotMatch(JSON.stringify(activeStatus.request), /fixture-reviewer|fixture-applicant|review_note|reviewed_by/);
  assert.deepEqual(Object.keys(activeStatus.request).sort(), [
    'autoPromoted','createdAt','durationDays','id','productionAccessGranted','seatLimit',
    'state','storageLimitMb','studioName','trialExpiresAt','trialStartedAt',
  ].sort());
  const original = await find(db,pending.id);
  for (const at of [cutoff,cutoff+DAY]) {
    const expired = await status('fixture-applicant',at);
    assert.equal(expired.status,200);
    assert.equal(expired.request.state,'trial_expired');
    assert.equal(expired.request.productionAccessGranted,false);
    assert.deepEqual(await find(db,pending.id),original);
  }
  assert.equal((await status('unrelated-applicant',cutoff)).status,404);

  // A separately persisted expiry is never converted back to active by a read.
  await db.prepare("UPDATE studio_trial_requests SET state='trial_expired' WHERE id=?").bind(pending.id).run();
  assert.equal((await status('fixture-applicant',cutoff-1)).request.state,'trial_expired');
  // Corrupted active records must fail closed rather than look eligible.
  await db.prepare("UPDATE studio_trial_requests SET state='trial_active',trial_expires_at=NULL WHERE id=?").bind(pending.id).run();
  assert.deepEqual(await status('fixture-applicant',NOW+3),{
    ok:false,status:503,error:'trial_status_unavailable',
  });
  await db.prepare("UPDATE studio_trial_requests SET trial_expires_at=? WHERE id=?").bind(cutoff+1,pending.id).run();
  assert.equal((await status('fixture-applicant',NOW+3)).status,503);
  // The synthetic corruption above is not repaired by the read.
  assert.equal((await find(db,pending.id)).trial_expires_at,cutoff+1);
});

test('activation cannot precede the pending trial creation timestamp', async t => {
  const db = await fixture(t);
  const pending = await submitStudioTrialRequest(db, input(), NOW);
  assert.equal(pending.status,201);
  const before = await find(db,pending.id);
  const predates = await activateApprovedTrial(db,review(pending.id),NOW-1);
  assert.equal(predates.status,409);
  assert.deepEqual(await find(db,pending.id),before);
  const pendingStatus = await trialModule.getOwnStudioTrialRequest(db,{
    applicantId:'fixture-applicant',requestId:pending.id,
  },NOW);
  assert.equal(pendingStatus.request.state,'pending_review');
  const equal = await activateApprovedTrial(db,review(pending.id),NOW);
  assert.equal(equal.status,200);
  assert.equal(equal.trialExpiresAt,NOW+2*DAY);
  const row = await find(db,pending.id);
  assert.equal(row.trial_started_at,NOW);
  assert.equal(row.reviewed_at,NOW);
  assert.equal(row.auto_promoted,0);
  assert.equal(equal.productionAccessGranted,false);
});
