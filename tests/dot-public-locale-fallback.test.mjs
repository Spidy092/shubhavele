import test from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_LOCALES, buildLocaleRegistry, getMessage } from '../workers/shared/locales.mjs';

const rows = [
  ['nav.skip', 'Skip to main content'],
  ['invite.open', 'Open invitation'],
  ['invite.event_details', 'Event details'],
];
const registry = buildLocaleRegistry(['ta']);

test('public guest labels expose only approved English with truthful strict fallback', () => {
  for (const [key, text] of rows) {
    for (const locale of [...LAUNCH_LOCALES, 'ta']) {
      assert.deepEqual(getMessage(key, locale, { registry, requireApproved: true }), {
        key, locale: 'en', text, approved: true, usedFallback: locale !== 'en',
      });
    }
  }
});

test('pending Kannada and Hindi label drafts remain unapproved; unknown public labels stay absent', () => {
  for (const [key] of rows) {
    for (const locale of ['kn', 'hi']) {
      const found = getMessage(key, locale, { registry });
      assert.equal(found.locale, locale);
      assert.equal(found.approved, false);
      assert.equal(found.usedFallback, false);
    }
  }
  assert.equal(getMessage('not.a.real.label', 'kn', { registry, requireApproved: true }), null);
});
