// D03/REQ-075 application chrome inventory, not translation or approval.
// English strings reference immutable source revisions; current UI anchors were
// refreshed independently from historical email template fragments.
// Keep ritual/host copy and customer values out of this resource.
export const INVENTORY_SOURCE = 'fbad1ae8f9d39c810159d0aec9f75a4334860bf4';
export const UI_INVENTORY_SOURCE = '10d50d593dd35134fd64229730fd9ce922141d88';
const row = (text, role, path, line, kind = 'ui') => Object.freeze({
  text, role, path, line, kind, locale: 'en',
  sourceRef: kind === 'ui' ? UI_INVENTORY_SOURCE : INVENTORY_SOURCE,
  reviewStatus: 'existing-english-source', translationApproval: 'not-translated',
});
const customerPage = 'src/pages/app/index.astro';
const customerScript = 'public/app/studio.js';
const guestScript = 'src/studio/guest-naadu.js';
const studioDesk = 'studio-source/service/desk.mjs';
const studioEvents = 'studio-source/service/event-owner-page.mjs';
const email = 'workers/application/auth-email.mjs';

export const APPLICATION_MESSAGE_INVENTORY = Object.freeze({
  'customer.draft.create': row('Create a draft', 'customer', customerPage, 210),
  'customer.draft.template': row('Invitation template', 'customer', customerPage, 209),
  'customer.draft.title': row('Invitation title', 'customer', customerPage, 253),
  'customer.draft.message': row('Your invitation message', 'customer', customerPage, 255),
  'customer.draft.date': row('Date', 'customer', customerPage, 257),
  'customer.draft.time': row('Time', 'customer', customerPage, 257),
  'customer.draft.venue': row('Venue', 'customer', customerPage, 260),
  'customer.draft.address': row('Address', 'customer', customerPage, 261),
  'customer.draft.save': row('Save changes', 'customer', customerPage, 273),
  'customer.draft.retry': row('Retry saving', 'customer', customerPage, 223),
  'customer.draft.saving': row('Saving…', 'customer', customerScript, 923),
  'customer.draft.saved': row('Saved', 'customer', customerScript, 946),
  'customer.draft.unsaved': row('Unsaved changes', 'customer', customerScript, 879),
  'customer.draft.not_saved': row('Not saved', 'customer', customerScript, 909),
  'customer.draft.conflict': row('Resolve conflict', 'customer', customerScript, 879),
  'customer.draft.save_failed': row('Changes couldn’t be saved. Try again.', 'customer', customerScript, 967),
  'customer.draft.map_invalid': row('Enter a valid HTTPS map link without a username or password. Paste the full link, or leave it blank.', 'customer', customerScript, 1004),
  'customer.ceremony.zone_required': row('Choose a time zone for this time, such as Asia/Kolkata or UTC.', 'customer', customerScript, 1175),
  'customer.ceremony.zone_invalid': row('Enter a named time zone, such as Asia/Kolkata or UTC.', 'customer', customerScript, 1178),
  'customer.catalogue.loading': row('Loading designs…', 'customer', customerScript, 669),
  'customer.catalogue.unavailable': row('Designs couldn’t be checked', 'customer', customerScript, 669),
  'customer.catalogue.empty': row('No designs available', 'customer', customerScript, 669),
  'customer.list.empty': row('No invitations yet.', 'customer', customerScript, 760),
  'customer.preview.open': row('Preview invitation', 'customer', customerPage, 111),
  'customer.draft.discard': row('Discard local draft', 'customer', customerPage, 111),
  'customer.guest.date_required': row('Add an event date before entering a time.', 'customer', guestScript, 276),
  'customer.guest.saved': row('Saved on this device', 'customer', guestScript, 253),
  'customer.guest.empty': row('Nothing saved yet.', 'customer', guestScript, 253),
  'customer.guest.changed_elsewhere': row('Draft changed in another tab', 'customer', guestScript, 368),
  'customer.guest.reload': row('Reload before editing or saving this draft.', 'customer', guestScript, 368),
  'customer.guest.save_failed': row('Couldn’t save these details to the browser.', 'customer', guestScript, 278),
  'customer.save_date.retry_list': row('Retry loading saved cards', 'customer', customerPage, 200),
  'studio.booking.search': row('Search bookings', 'studio', studioDesk, 803),
  'studio.booking.loading': row('Loading bookings…', 'studio', studioDesk, 996),
  'studio.booking.status': row('Booking status', 'studio', studioDesk, 802),
  'studio.proof.empty': row('No proof photos yet. Import your first photos above.', 'studio', studioDesk, 151),
  'studio.proof.loading': row('Loading proof…', 'studio', studioDesk, 156),
  'studio.workspace.loading': row('Loading selected studio…', 'studio', studioDesk, 415),
  'studio.event.new': row('New event', 'studio', studioEvents, 55),
  'studio.event.manage': row('Manage event', 'studio', studioEvents, 138),
  'studio.event.all': row('All events', 'studio', studioEvents, 201),
  'studio.event.refreshed': row('Event records refreshed.', 'studio', studioEvents, 201),
  'studio.event.gallery_required': row('Choose a gallery revision', 'studio', studioEvents, 114),
  'studio.event.list_invalid': row('Event list could not be verified.', 'studio', studioEvents, 155),
  'studio.event.access_expired': row('Event access expired. Refresh to see the retained event record.', 'studio', studioEvents, 183),
  'studio.event.create_unconfirmed': row('Could not confirm event creation. Refresh access and check existing events before creating another link.', 'studio', studioEvents, 365),
  'studio.event.create_readback': row('Event created. Refresh access to read it back; do not create another event.', 'studio', studioEvents, 364),
  // Existing email template fragments, for inventory/selection only. No link,
  // identity, recipient or send operation belongs in localization resources.
  'email.verify.action': row('Verify your email', 'account', email, 64, 'template-fragment'),
  'email.reset.action': row('Reset your password', 'account', email, 64, 'template-fragment'),
  'email.unrequested': row('If you did not request this, ignore this email.', 'account', email, 77, 'template-fragment'),
});
