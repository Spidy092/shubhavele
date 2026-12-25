// Standalone fictional REQ-076 presentation fixture. Not a route, collection
// form, moderation service, permission check or product data model.
const example = Object.freeze({
  pending: 'Wishing you joy & laughter!\nನಿಮ್ಮ ಹೊಸ ಜೀವನಕ್ಕೆ ಶುಭಾಶಯಗಳು.',
  approved: 'A wonderful celebration <and> many happy memories!',
  removed: 'A withdrawn example message.'
});
const escape = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const message = value => '<blockquote><p dir="auto">' +
  escape(value).replaceAll('\n', '<br>') + '</p></blockquote>';
const guest = body => '<section aria-labelledby="guestbook-example-heading">' +
  '<h2 id="guestbook-example-heading">Guestbook preview</h2>' +
  '<p>Fictional sample · messages only</p>' + body + '</section>';
const owner = body => '<section aria-labelledby="guestbook-owner-example-heading">' +
  '<h2 id="guestbook-owner-example-heading">Owner moderation preview</h2>' +
  '<p>Fictional sample · no messages are collected here.</p>' + body + '</section>';
const empty = '<p>No approved messages to show.</p>';

// Fixed example scenes, not dynamically accepted message objects or an
// authorization boundary. The two fragments are separate static mock-ups.
export function guestbookPreview(scene) {
  switch (scene) {
    case 'off':
      return { guest: '', owner: owner('<p>Guestbook off</p>') };
    case 'empty':
      return { guest: guest(empty), owner: owner('<p>No messages awaiting review.</p>') };
    case 'pending':
      return { guest: guest(empty), owner: owner(
        '<h3>Awaiting owner review</h3>' + message(example.pending) +
        '<p>Pending · not published</p>') };
    case 'approved':
      return { guest: guest(message(example.approved)), owner: owner(
        '<h3>Approved message</h3>' + message(example.approved) +
        '<p>Approved · visible in this guest preview</p>') };
    case 'removed':
      return { guest: guest(empty), owner: owner(
        '<h3>Removed message</h3><p>Removed · not shown in the guest preview</p>') };
    default:
      throw new RangeError('Unknown fictional guestbook scene');
  }
}
