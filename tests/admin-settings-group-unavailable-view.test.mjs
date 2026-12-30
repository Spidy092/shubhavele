import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderAdminSettingsGroupUnavailableView} from '../workers/application/admin-settings-group-unavailable-view.mjs';

const cases = [
  ['planning', 'Planning modules'],
  ['suggestions', 'Optional AI suggestions'],
  ['registration', 'Registration drafts'],
];
const guidance = '<p>These settings could not be loaded. No changes can be made in this section right now. If you have unsaved changes in other available sections, save them before reloading this page to retry.</p>';

for (const [key, label] of cases) {
  test(key + ' unavailable view uses only its fixed heading, region and retry guidance', () => {
    const html = renderAdminSettingsGroupUnavailableView(key);
    assert.equal(html, '<section aria-label="' + label + ' unavailable"><h2>' + label + '</h2>' + guidance + '</section>');
  });
}

test('all unavailable views are noninteractive, with no action, form, field or live announcement', () => {
  for (const [key] of cases) {
    const html = renderAdminSettingsGroupUnavailableView(key);
    assert.doesNotMatch(html, /<(?:a|button|form|input|select|option|textarea|iframe|script|link|label|details|summary)\b/i);
    assert.doesNotMatch(html, /\b(?:href|action|value|name|id|data-[\w-]+|tabindex|contenteditable|autofocus|aria-live|role|on\w+)\s*=/i);
  }
});

test('unknown or non-string presentation keys are rejected without rendering or echoing them', () => {
  for (const key of [undefined, null, '', 'unknown', 'Planning', '__proto__', '<script>unexpected</script>', 0, {}, [], Symbol('planning'), new String('planning')]) {
    assert.throws(() => renderAdminSettingsGroupUnavailableView(key), {name: 'TypeError', message: 'Unknown settings group presentation key.'});
  }
});
