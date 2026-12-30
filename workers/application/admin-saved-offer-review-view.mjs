// Pure receipt presentation only. The caller supplies an already-confirmed
// private review selection's preformatted revision label; the caller decides
// when this view may be rendered. No state selection, receipt read, or action.
function escapeText(value) {
  const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
  return value.replace(/[&<>"']/g, character => entities[character]);
}

export function renderAdminSavedOfferReviewView(revisionLabel) {
  if (typeof revisionLabel !== 'string' || !revisionLabel.trim()) {
    throw new TypeError('Expected a nonempty revision display label.');
  }
  return '<section aria-label="Private offer revision review"><h2>Private offer revision review</h2>'
    + '<p>Recorded selection: ' + escapeText(revisionLabel) + '</p>'
    + '<p>This records a private review selection only. It does not confirm publication or availability to customers.</p></section>';
}
