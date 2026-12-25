import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GRACE_DAYS,
  MS_PER_DAY,
  computeRenewalExpiry,
  evaluateHostingState,
  planHostingReminders,
} from '../workers/application/hosting-lifecycle.mjs';

const T0 = 1_800_000_000_000;

test('D05 hosting state transitions cleanly at expiry and exact 15-day grace boundary without inferring deletion', () => {
  assert.equal(DEFAULT_GRACE_DAYS, 15);
  const exp = T0 + 30 * MS_PER_DAY;

  const active = evaluateHostingState({ expiresAtMs: exp, nowMs: exp - 1 });
  assert.equal(active.state, 'active');
  assert.equal(active.guestAccessible, true);
  assert.equal(active.neverDeleteFromExpiry, true);

  const graceStart = evaluateHostingState({ expiresAtMs: exp, nowMs: exp });
  assert.equal(graceStart.state, 'grace');
  assert.equal(graceStart.guestAccessible, true);
  assert.equal(graceStart.graceDaysRemaining, 15);
  assert.equal(graceStart.neverDeleteFromExpiry, true);

  const graceLastMs = evaluateHostingState({ expiresAtMs: exp, nowMs: exp + 15 * MS_PER_DAY - 1 });
  assert.equal(graceLastMs.state, 'grace');
  assert.equal(graceLastMs.guestAccessible, true);
  assert.equal(graceLastMs.graceDaysRemaining, 1);

  const expired = evaluateHostingState({ expiresAtMs: exp, nowMs: exp + 15 * MS_PER_DAY });
  assert.equal(expired.state, 'expired');
  assert.equal(expired.guestAccessible, false);
  assert.equal(expired.graceDaysRemaining, 0);
  assert.equal(expired.neverDeleteFromExpiry, true);
});

test('D05 reminder planner deduplicates cron ticks and resets cleanly after renewal', () => {
  const exp = T0 + 30 * MS_PER_DAY;
  const offsets = [7, 1];
  const sent = new Set();

  // Day 20: no reminder due
  assert.deepEqual(
    planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: T0 + 20 * MS_PER_DAY, sentKeys: sent }),
    [],
  );

  // Day 23 (7d before expiry): pre-expiry-7d fires once
  const first = planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: T0 + 23 * MS_PER_DAY, sentKeys: sent });
  assert.equal(first.length, 1);
  assert.equal(first[0].kind, 'pre-expiry-7d');
  first.forEach((r) => sent.add(r.idempotencyKey));

  // Duplicate tick suppresses already-sent reminder
  assert.deepEqual(
    planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: T0 + 23 * MS_PER_DAY + 60_000, sentKeys: sent }),
    [],
  );

  // Grace entry fires once; duplicate suppressed
  const grace = planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: exp + 1000, sentKeys: sent });
  assert.deepEqual(grace.map((r) => r.kind), ['grace-entered']);
  grace.forEach((r) => sent.add(r.idempotencyKey));
  assert.deepEqual(
    planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: exp + MS_PER_DAY, sentKeys: sent }),
    [],
  );

  // Grace expired fires once
  const after = planHostingReminders({ invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: offsets, nowMs: exp + 15 * MS_PER_DAY, sentKeys: sent });
  assert.deepEqual(after.map((r) => r.kind), ['grace-expired']);

  // Empty reminderOffsetsDays never invents unconfigured pre-expiry reminders
  const noOffsets = planHostingReminders({ invitationId: 'inv-2', expiresAtMs: exp, nowMs: T0 + 29 * MS_PER_DAY });
  assert.deepEqual(noOffsets, []);
});

test('D05 renewal preserves remaining paid time on early renewal and requires explicit durationDays', () => {
  const exp = T0 + 30 * MS_PER_DAY;
  assert.equal(computeRenewalExpiry({ currentExpiresAtMs: exp, durationDays: 90, nowMs: T0 + 10 * MS_PER_DAY }), exp + 90 * MS_PER_DAY);
  assert.equal(computeRenewalExpiry({ currentExpiresAtMs: exp, durationDays: 90, nowMs: exp + 20 * MS_PER_DAY }), exp + 110 * MS_PER_DAY);
  assert.throws(() => computeRenewalExpiry({ currentExpiresAtMs: exp, durationDays: 0, nowMs: T0 }));
  assert.throws(() => computeRenewalExpiry({ currentExpiresAtMs: exp, durationDays: null, nowMs: T0 }));
});


test('D05 duplicate configured offsets emit once without mutating caller history', () => {
  const exp = T0 + 30 * MS_PER_DAY;
  const sent = new Set();
  const options = { invitationId: 'inv-1', expiresAtMs: exp, reminderOffsetsDays: [7, 7, 1, 1], nowMs: exp - MS_PER_DAY, sentKeys: sent };
  assert.deepEqual(planHostingReminders(options).map(r => r.kind), ['pre-expiry-7d', 'pre-expiry-1d']);
  assert.equal(sent.size, 0, 'planning alone does not certify a notice as sent');
});

test('D05 computed UTC timestamp bounds fail closed rather than lose precision', () => {
  assert.throws(() => evaluateHostingState({ expiresAtMs: Number.MAX_SAFE_INTEGER, nowMs: T0 }), RangeError);
  assert.throws(() => computeRenewalExpiry({ currentExpiresAtMs: Number.MAX_SAFE_INTEGER, durationDays: 1, nowMs: T0 }), RangeError);
});
