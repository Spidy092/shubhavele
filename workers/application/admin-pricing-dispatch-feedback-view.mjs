// Pure display. Keys are human presentation categories, not dispatch codes.
// The caller alone selects an appropriate approved message. No result
// interpretation, action, retry, data access or change is performed here.
export function renderAdminPricingDispatchFeedbackView(key) {
  switch (key) {
    case 'failed-recheck':
      return '<section aria-label="Current offer could not be confirmed"><h2>Current offer could not be confirmed</h2><p>No successful change is confirmed.</p></section>';
    case 'outcome-unconfirmed':
      return '<section aria-label="Result could not be confirmed"><h2>Result could not be confirmed</h2><p>Check the current record before trying again.</p></section>';
    case 'historical-record':
      return '<section aria-label="Previous result recorded"><h2>Previous result recorded</h2><p>This does not confirm the current offer.</p></section>';
    default:
      throw new TypeError('Unknown pricing feedback presentation key.');
  }
}
