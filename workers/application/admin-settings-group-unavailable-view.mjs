// Pure presentation for an already-designated unavailable settings group.
// The caller decides whether this view is appropriate. It does not select
// availability state, read or alter settings, perform a retry, or grant actions.
// The only accepted argument is a fixed presentation key, not a data value.
const guidance = '<p>These settings could not be loaded. No changes can be made in this section right now. If you have unsaved changes in other available sections, save them before reloading this page to retry.</p>';

export function renderAdminSettingsGroupUnavailableView(group) {
  switch (group) {
    case 'planning':
      return '<section aria-label="Planning modules unavailable"><h2>Planning modules</h2>' + guidance + '</section>';
    case 'suggestions':
      return '<section aria-label="Optional AI suggestions unavailable"><h2>Optional AI suggestions</h2>' + guidance + '</section>';
    case 'registration':
      return '<section aria-label="Registration drafts unavailable"><h2>Registration drafts</h2>' + guidance + '</section>';
    default:
      throw new TypeError('Unknown settings group presentation key.');
  }
}
