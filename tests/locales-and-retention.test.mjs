import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAUNCH_LOCALES,
  buildLocaleRegistry,
  getMessage,
  resolveLocale,
} from '../workers/shared/locales.mjs';
import {
  COPY_CLASSES,
  buildDeletionRecord,
  evaluateRetention,
  reconcileRestoreAgainstTombstones,
} from '../workers/application/retention.mjs';

test('D03 locale registry launches en/kn/hi, extends safely, falls back cleanly, and flags pending fluent review', () => {
  assert.deepEqual(LAUNCH_LOCALES, ['en', 'kn', 'hi']);
  const reg = buildLocaleRegistry([{ code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' }, 'te']);
  assert.deepEqual(reg.supported, ['en', 'kn', 'hi', 'ta', 'te']);
  assert.equal(resolveLocale('kn-IN', reg).locale, 'kn');
  assert.equal(resolveLocale('kn_IN', reg).locale, 'kn');
  assert.equal(resolveLocale('hi', reg).usedFallback, false);
  assert.equal(resolveLocale('fr', reg).locale, 'en');
  assert.equal(resolveLocale('fr', reg).usedFallback, true);
  assert.throws(() => buildLocaleRegistry(['INVALID_LOCALE!']));

  // Unapproved Kannada/Hindi strings fall back to approved English when requireApproved=true
  const knDraft = getMessage('auth.sign_in', 'kn', { registry: reg });
  assert.equal(knDraft.locale, 'kn');
  assert.equal(knDraft.approved, false);
  const knStrict = getMessage('auth.sign_in', 'kn', { requireApproved: true, registry: reg });
  assert.equal(knStrict.locale, 'en');
  assert.equal(knStrict.usedFallback, true);
  assert.equal(knStrict.approved, true);
});

test('D10 retention policy never guesses duration, tracks all 5 copy classes, and blocks restore resurrection and cross-tenant records', () => {
  const T0 = 1_800_000_000_000;
  const unset = evaluateRetention({ service: 'invitation', triggerAtMs: T0, retentionDays: null, nowMs: T0 + 1000 * 86_400_000 });
  assert.equal(unset.state, 'policy-unset');
  assert.equal(unset.eligibleForDeletion, false);
  assert.equal(unset.dryRunOnly, true);

  const retained = evaluateRetention({ service: 'studio_proof', triggerAtMs: T0, retentionDays: 30, nowMs: T0 + 30 * 86_400_000 - 1 });
  assert.equal(retained.state, 'retained');
  assert.equal(retained.eligibleForDeletion, false);

  const due = evaluateRetention({ service: 'studio_proof', triggerAtMs: T0, retentionDays: 30, nowMs: T0 + 30 * 86_400_000 });
  assert.equal(due.state, 'eligible-for-deletion-review');
  assert.equal(due.eligibleForDeletion, true);
  assert.equal(due.dryRunOnly, true);

  assert.deepEqual(COPY_CLASSES, ['original', 'derivative', 'cache', 'log', 'backup']);
  assert.throws(() =>
    buildDeletionRecord({
      recordId: 'rec-1',
      tenantId: 't-1',
      service: 'invitation',
      actor: 'owner-1',
      purpose: 'account-closure',
      consentVersion: 'v1',
      retentionTrigger: 'owner-request',
      accessRevokedAtMs: T0,
      recordedAtMs: T0,
      copyStates: { original: 'deleted' }, // missing other 4 classes
    }),
  );

  const rec = buildDeletionRecord({
    recordId: 'rec-1',
    tenantId: 't-1',
    service: 'invitation',
    actor: 'owner-1',
    purpose: 'account-closure',
    consentVersion: 'v1',
    retentionTrigger: 'owner-request',
    withdrawnAtMs: T0,
    noticeSentAtMs: T0,
    accessRevokedAtMs: T0,
    recordedAtMs: T0,
    copyStates: {
      original: 'deleted',
      derivative: 'deleted',
      cache: 'deleted',
      log: 'retained-by-law',
      backup: 'backup-tombstoned',
    },
  });
  assert.equal(rec.complete, true);

  const reconciled = reconcileRestoreAgainstTombstones({
    tenantId: 't-1',
    restoredRecords: [
      { tenantId: 't-1', service: 'invitation', recordId: 'rec-1' },
      { tenantId: 't-1', service: 'invitation', recordId: 'rec-2' },
      { tenantId: 't-2', service: 'invitation', recordId: 'rec-3' },
    ],
    tombstones: [
      { tenantId: 't-1', service: 'invitation', recordId: 'rec-1' },
      { tenantId: 't-2', service: 'invitation', recordId: 'rec-2' }, // other tenant must not suppress t-1 rec-2
    ],
  });
  assert.deepEqual(reconciled.kept, [{ tenantId: 't-1', service: 'invitation', recordId: 'rec-2' }]);
  assert.deepEqual(reconciled.suppressed.map((s) => s.reason), ['tombstoned-no-resurrection', 'cross-tenant-denied']);
});
