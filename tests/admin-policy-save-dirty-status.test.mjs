import test from 'node:test';
import assert from 'node:assert/strict';
import { adminPolicyFeedbackAfterEdit } from '../public/admin-policy-dirty-status.mjs';

const IDLE_EDIT = Object.freeze({ edited: true, busy: false, recoveryLocked: false });

test('a confirmed saved message becomes unsaved only on an ordinary edit', () => {
  assert.equal(adminPolicyFeedbackAfterEdit('Saved revision 3.', IDLE_EDIT), 'Unsaved changes.');
  assert.equal(adminPolicyFeedbackAfterEdit('Saved revision 42.', IDLE_EDIT), 'Unsaved changes.');
  assert.equal(adminPolicyFeedbackAfterEdit('Saved revision 3.', { ...IDLE_EDIT, edited: false }), 'Saved revision 3.');
});

test('pending or locked status must not be overwritten', () => {
  for (const flags of [{ ...IDLE_EDIT, busy: true }, { ...IDLE_EDIT, recoveryLocked: true }, { ...IDLE_EDIT, busy: true, recoveryLocked: true }]) {
    assert.equal(adminPolicyFeedbackAfterEdit('Saved revision 3.', flags), 'Saved revision 3.');
  }
});

test('missing or unknown flags never infer an eligible edit', () => {
  for (const flags of [undefined, null, {}, { edited: 'true', busy: false, recoveryLocked: false }, { edited: true, busy: 0, recoveryLocked: false }, { edited: true, busy: false, recoveryLocked: null }, { edited: true, busy: false }, { edited: true, recoveryLocked: false }]) {
    assert.equal(adminPolicyFeedbackAfterEdit('Saved revision 3.', flags), 'Saved revision 3.');
  }
});

test('all other existing feedback text is preserved verbatim', () => {
  for (const message of ['Saving…', 'Conflict. Reload before retrying.', 'Outcome unconfirmed.', 'Denied.', 'Save failed.', 'Check the values and try again.', 'Currency: Choose an option.', 'Current revision 3.', 'Loaded revision 3', 'Unsaved changes.', 'Saved revision 3.\n', 'Saved revision 3.\r\n', 'Saved revision 3. ', 'Saved revision -3.', 'Saved revision three.', 'Saved revision 3', 'saved revision 3.', '', undefined, null, false, 0]) {
    assert.equal(adminPolicyFeedbackAfterEdit(message, IDLE_EDIT), message);
  }
});

test('feedback projection does not mutate the visible revision or input flags', () => {
  const state = Object.freeze({ currentRevision: 3, feedback: 'Saved revision 3.' });
  const next = adminPolicyFeedbackAfterEdit(state.feedback, IDLE_EDIT);
  assert.equal(next, 'Unsaved changes.');
  assert.deepEqual(state, { currentRevision: 3, feedback: 'Saved revision 3.' });
  assert.deepEqual(IDLE_EDIT, { edited: true, busy: false, recoveryLocked: false });
});

test('repeated edits keep the truthful unsaved message', () => {
  const dirty = adminPolicyFeedbackAfterEdit('Saved revision 3.', IDLE_EDIT);
  assert.equal(adminPolicyFeedbackAfterEdit(dirty, IDLE_EDIT), dirty);
});
