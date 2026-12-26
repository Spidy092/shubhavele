import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInvitation } from '../workers/shared/invitations.mjs';

const hidden = id => ({ id, type: 'text', enabled: false, title: 'Sample heading ' + id, text: 'Sample copy ' + id });
const draft = sections => ({ templateId: 'classic-ivory', title: 'Fictional invitation', sections });

test('hidden section instances retain values and count toward the current common limit', () => {
  const sections = Array.from({ length: 32 }, (_, i) => hidden('section-' + i));
  const input = draft(sections);
  const before = JSON.parse(JSON.stringify(input));
  const got = normalizeInvitation(input).sections.map(({ id, type, enabled, title, text }) => ({ id, type, enabled, title, text }));
  assert.deepEqual(got, sections);
  assert.deepEqual(input, before);
  assert.throws(() => normalizeInvitation(draft([...sections, hidden('excess')])), /Too many invitation sections/);
});

test('visibility does not change the existing common section type and ID validation', () => {
  for (const enabled of [true, false]) {
    const section = { ...hidden('same'), enabled };
    assert.throws(() => normalizeInvitation(draft([{ ...section, type: 'unsupported' }])), /Unknown invitation section type/);
    assert.throws(() => normalizeInvitation(draft([section, { ...section, enabled: !enabled }])), /distinct valid ID/);
  }
});
